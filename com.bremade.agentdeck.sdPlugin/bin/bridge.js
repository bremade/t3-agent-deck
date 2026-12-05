// Runs where T3 Code keeps its data (this machine, or inside WSL) and prints one JSON line per change.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T3 = process.env.T3CODE_HOME || path.join(os.homedir(), '.t3');
const ACTIVE = ['preparing', 'queued', 'starting', 'running', 'waiting'];
const NOT_FOR_USER = ['dynamic_tool_call', 'auth_refresh'];
const APPROVALS = ['command', 'file-read', 'file-change', 'permission'];
const URGENCY = { needs: 0, failed: 1, working: 2, queued: 2, done: 3, stopped: 4 };
const USAGE_EVERY_MS = 5 * 60_000;
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const CLI_STATES = { busy: 'working', waiting: 'needs', idle: 'done' };

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// settled and snoozed threads go after everything else, whatever their state
const sortSessions = (list) =>
  list.sort((a, b) => Boolean(a.hidden) - Boolean(b.hidden) || URGENCY[a.state] - URGENCY[b.state] || b.at - a.at);

const modelName = (slug) =>
  slug
    ?.replace(/\[.*\]$/, '')
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-(\d+)-(\d+)$/, ' $1.$2')
    .replace(/-(\d+)$/, ' $1')
    .replace(/^./, (c) => c.toUpperCase());

// T3's own model name without the agent prefix, which the key's mark already says
function modelLabel(slug, agent) {
  const name = agent?.models?.[slug?.replace(/\[.*\]$/, '')];
  if (!name) return modelName(slug);
  return name.startsWith(`${agent.name} `) ? name.slice(agent.name.length + 1) : name;
}

// time between start and end that was not spent waiting for an answer; overlapping waits count once
function workedMs(start, end, waits) {
  let idle = 0;
  let covered = start;
  for (const [from, to] of [...waits].sort((a, b) => a[0] - b[0])) {
    const a = Math.max(from, covered);
    const b = Math.min(to, end);
    if (b > a) {
      idle += b - a;
      covered = b;
    }
  }
  return Math.max(0, end - start - idle);
}

/**
 * One entry per top-level thread, most urgent first. Subagent threads count towards their root.
 * The clock only runs while working: `since` means running (elapsed = now - since), `elapsed` means frozen.
 */
function deriveThreads({ threads, runs, requests, projects, contexts = [], questions = [] }, now = Date.now()) {
  const groups = new Map();
  const rootOf = new Map();
  for (const t of threads) {
    const p = JSON.parse(t.payload_json);
    const sub = p.lineage?.relationshipToParent === 'subagent';
    rootOf.set(t.thread_id, sub ? p.lineage.rootThreadId : t.thread_id);
    if (sub) continue;
    const hidden = p.settledOverride === 'settled' ? 'settled' : Date.parse(p.snoozedUntil) > now ? 'snoozed' : undefined;
    groups.set(t.thread_id, { thread: t, hidden, providerThread: p.activeProviderThreadId, runs: [], requests: [] });
  }
  for (const r of runs) {
    const g = groups.get(rootOf.get(r.thread_id));
    // a subagent's finished or failed run says nothing about its root
    if (g && (r.thread_id === g.thread.thread_id || ACTIVE.includes(r.status))) g.runs.push(r);
  }
  for (const q of requests) {
    if (!NOT_FOR_USER.includes(q.kind)) groups.get(rootOf.get(q.thread_id))?.requests.push(q);
  }

  const titles = new Map(projects.map((p) => [p.project_id, p.title]));
  // share of the model's context window that is filled; not every agent reports it
  const filled = new Map(contexts.filter((c) => c.used != null && c.max > 0).map((c) => [c.id, Math.min(1, c.used / c.max)]));
  const headers = new Map(questions.map((q) => [q.request_id, q.header]));
  const out = [];
  for (const { thread, hidden, providerThread, runs: rs, requests: qs } of groups.values()) {
    if (!rs.length) continue;
    const own = rs.filter((r) => r.thread_id === thread.thread_id).sort((a, b) => b.ordinal - a.ordinal);
    const active = rs.filter((r) => ACTIVE.includes(r.status)).sort((a, b) => a.requested_at.localeCompare(b.requested_at));
    const run = active[0] ?? own[0] ?? rs[0];
    const pending = qs.filter((q) => q.status === 'pending').sort((a, b) => a.created_at.localeCompare(b.created_at));
    let state;
    if (pending.length) state = 'needs';
    else if (active.length) state = active.every((r) => r.status === 'queued') ? 'queued' : 'working';
    else state = run.status === 'completed' ? 'done' : run.status === 'failed' ? 'failed' : 'stopped';

    const start = Date.parse(run.started_at ?? (state === 'queued' ? undefined : run.requested_at));
    const waits = qs.filter((q) => q.resolved_at).map((q) => [Date.parse(q.created_at), Date.parse(q.resolved_at)]);
    const end = state === 'needs' ? Date.parse(pending[0].created_at) : Date.parse(run.completed_at) || now;
    const need = pending.length ? (pending.some((q) => APPROVALS.includes(q.kind)) ? 'approve' : 'answer') : undefined;
    const clock = {};
    // while working `since` is shifted past the waits, so it stays the same from tick to tick
    if (state === 'working') clock.since = now - workedMs(start, now, waits);
    else if (start) clock.elapsed = workedMs(start, end, waits);

    out.push({
      id: thread.thread_id,
      provider: run.provider,
      project: titles.get(thread.project_id) ?? thread.title,
      model: run.model,
      context: filled.get(providerThread),
      state,
      need,
      // an approval wins over a question, so its title must not appear under "Approve?"
      question: need === 'answer' ? pending.map((q) => headers.get(q.id)).find(Boolean) : undefined,
      ...clock,
      at: state === 'needs' ? end : Date.parse(run.completed_at ?? run.requested_at),
      hidden,
    });
  }
  return sortSessions(out);
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// the same value Claude Code records: field 22 of /proc/<pid>/stat on Linux, ps's start time on macOS
function processStart(pid) {
  try {
    if (process.platform === 'darwin') {
      if (!isRunning(pid)) return undefined;
      return execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { env: { LC_ALL: 'C', TZ: 'UTC' }, encoding: 'utf8' }).trim();
    }
    // the command name before field 22 may contain spaces
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
  } catch {
    return undefined;
  }
}

// Claude Code only records when the current status began, so frozen time is remembered here (lost on restart)
const clocks = new Map();
function terminalClock(id, state, at) {
  let c = clocks.get(id);
  if (state === 'working') {
    if (c?.state !== 'working') c = { state, since: c?.state === 'needs' && c.elapsed !== undefined ? at - c.elapsed : at };
  } else {
    c = { state, elapsed: c?.state === 'working' ? at - c.since : c?.elapsed };
  }
  clocks.set(id, c);
  return state === 'working' ? { since: c.since } : { elapsed: c.elapsed };
}

const models = new Map(); // transcript file -> { mtime, model }
function transcriptModel(file) {
  try {
    const { mtimeMs, size } = fs.statSync(file);
    if (models.get(file)?.mtime !== mtimeMs) {
      const tail = Buffer.alloc(Math.min(size, 64 * 1024));
      const fd = fs.openSync(file, 'r');
      try {
        fs.readSync(fd, tail, 0, tail.length, size - tail.length);
      } finally {
        fs.closeSync(fd);
      }
      const last = [...tail.toString().matchAll(/"model":"(claude-[^"]+)"/g)].pop()?.[1];
      models.set(file, { mtime: mtimeMs, model: last ?? models.get(file)?.model });
    }
    return models.get(file).model;
  } catch {
    return undefined; // no transcript yet
  }
}

/** Claude Code sessions started in a terminal. T3's own sessions have entrypoint "t3-code" and are skipped. */
function terminalSessions(dir = path.join(CLAUDE_DIR, 'sessions'), startOf = processStart, platform = process.platform) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return files.flatMap((file) => {
    try {
      const s = readJson(path.join(dir, file));
      if (s.entrypoint !== 'cli' || s.kind !== 'interactive') return [];
      // files outlive their process and pids get reused, so the start time has to match too
      // shortcut: Windows only checks the pid exists, so a reused one can show an ended session; compare creation times if it does
      if (platform === 'win32' ? !isRunning(s.pid) : startOf(s.pid) !== s.procStart) return [];
      const state = CLI_STATES[s.status] ?? 'done';
      const at = s.statusUpdatedAt ?? s.startedAt;
      const transcript = path.join(dir, '..', 'projects', s.cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${s.sessionId}.jsonl`);
      return [{
        id: s.sessionId,
        provider: 'claudeAgent',
        project: path.basename(s.cwd),
        model: transcriptModel(transcript),
        state,
        need: state === 'needs' ? (/permission|approv/i.test(s.waitingFor) ? 'approve' : 'answer') : undefined,
        ...terminalClock(s.sessionId, state, at),
        at,
        source: 'terminal',
      }];
    } catch {
      return []; // mid-write; the next tick reads it again
    }
  });
}

function serverAlive() {
  try {
    return isRunning(readJson(path.join(T3, 'userdata/server-runtime.json')).pid);
  } catch {
    return false;
  }
}

let db;
function readThreads() {
  const { DatabaseSync } = require('node:sqlite');
  db ??= new DatabaseSync(path.join(T3, 'userdata/statev2.sqlite'), { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  return deriveThreads({
    threads: all('SELECT thread_id, project_id, title, payload_json FROM orchestration_v2_projection_threads WHERE deleted_at IS NULL AND archived_at IS NULL'),
    runs: all(`SELECT thread_id, COALESCE(provider_instance_id, provider) AS provider, status, ordinal, requested_at, completed_at,
      json_extract(payload_json, '$.startedAt') AS started_at,
      json_extract(payload_json, '$.modelSelection.model') AS model
      FROM orchestration_v2_projection_runs`),
    requests: all('SELECT runtime_request_id AS id, thread_id, kind, status, created_at, resolved_at FROM orchestration_v2_projection_runtime_requests'),
    projects: all('SELECT project_id, title FROM projection_projects'),
    questions: all(`SELECT json_extract(payload_json, '$.requestId') AS request_id, json_extract(payload_json, '$.questions[0].header') AS header
      FROM orchestration_v2_projection_turn_items WHERE type = 'user_input_request' AND json_extract(payload_json, '$.requestId')
      IN (SELECT runtime_request_id FROM orchestration_v2_projection_runtime_requests WHERE status = 'pending')`),
    contexts: all(`SELECT provider_thread_id AS id, json_extract(payload_json, '$.contextUsage.usedTokens') AS used,
      json_extract(payload_json, '$.contextUsage.maxTokens') AS max FROM orchestration_v2_projection_provider_threads`),
  });
}

/** Every provider T3 has enabled, with the usage windows T3 last cached. */
function cachedUsage() {
  const out = {};
  const dir = path.join(T3, 'caches');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    try {
      const c = readJson(path.join(dir, file));
      if (!c.enabled || !c.instanceId) continue;
      const credits = c.usageLimits?.resetCredits;
      out[c.instanceId] = {
        // T3 only has these now and then, so no credits here does not mean there are none
        resetCredit: credits?.availableCount > 0 ? { count: credits.availableCount, expiresAt: credits.nextExpiresAt } : undefined,
        name: c.displayName,
        driver: c.driver,
        models: Object.fromEntries((c.models ?? []).map((m) => [m.slug, m.name])),
        checkedAt: Date.parse(c.usageLimits?.checkedAt) || 0,
        windows: (c.usageLimits?.windows ?? []).map((w) => ({
          id: w.id,
          kind: w.kind,
          usedPercent: w.usedPercent,
          resetsAt: w.resetsAt,
          durationMins: w.windowDurationMins,
        })),
      };
    } catch {
      // T3 may be rewriting the file; the next tick reads it again
    }
  }
  return out;
}

function parseClaudeUsage(body) {
  return [['five_hour', 'session', 300], ['seven_day', 'weekly', 10_080]]
    .filter(([id]) => typeof body?.[id]?.utilization === 'number')
    .map(([id, kind, durationMins]) => ({ id, kind, durationMins, usedPercent: body[id].utilization, resetsAt: body[id].resets_at ?? undefined }));
}

// T3 refreshes its cache rarely, so ask Anthropic directly with Claude Code's own token (read only, never refreshed here).
let live;
let retryAt = 0;
async function fetchClaudeUsage() {
  // T3 asks the same endpoint, so back off when told to instead of keeping both rate limited
  if (Date.now() < retryAt) return;
  try {
    const token = readJson(path.join(CLAUDE_DIR, '.credentials.json')).claudeAiOauth.accessToken;
    const res = await fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: { authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429) retryAt = Date.now() + (Number(res.headers.get('retry-after')) * 1000 || 15 * 60_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const windows = parseClaudeUsage(await res.json());
    if (windows.length) live = { checkedAt: Date.now(), windows };
  } catch (err) {
    // keep the last value; the key marks it as stale once it ages
    console.error(`claude usage: ${err.message}`);
  }
}

function main() {
  let last = '';
  const tick = () => {
    const snapshot = { threads: [], usage: {} };
    try {
      snapshot.usage = cachedUsage();
      if (snapshot.usage.claudeAgent && live && live.checkedAt > snapshot.usage.claudeAgent.checkedAt) Object.assign(snapshot.usage.claudeAgent, live);
      snapshot.online = serverAlive();
      if (snapshot.online) {
        snapshot.environmentId = fs.readFileSync(path.join(T3, 'userdata/environment-id'), 'utf8').trim();
        snapshot.threads = readThreads();
      }
    } catch (err) {
      snapshot.error = err.message;
      db = undefined;
    }
    // T3 can run several instances of one agent; the driver says which agent it is
    snapshot.threads = sortSessions([...snapshot.threads, ...terminalSessions()])
      .map((s) => {
        const agent = snapshot.usage[s.provider];
        return { ...s, model: modelLabel(s.model, agent), driver: agent?.driver, agentName: agent?.name };
      });
    // only needed for the names above, too long to send along
    for (const agent of Object.values(snapshot.usage)) delete agent.models;
    const line = JSON.stringify(snapshot);
    if (line !== last) process.stdout.write(`${(last = line)}\n`);
  };
  // exit with the plugin: wsl.exe closing our stdin is the only signal we get
  process.stdin.on('end', () => process.exit(0)).resume();
  process.stdout.on('error', () => process.exit(0));
  fetchClaudeUsage();
  setInterval(fetchClaudeUsage, USAGE_EVERY_MS);
  tick();
  setInterval(tick, 1000);
}

module.exports = { deriveThreads, modelLabel, modelName, parseClaudeUsage, terminalClock, terminalSessions };
if (require.main === module) main();
