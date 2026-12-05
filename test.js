const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { deriveThreads, modelLabel, modelName, parseClaudeUsage, terminalClock, terminalSessions } = require('./com.bremade.t3agentdeck.sdPlugin/bin/bridge.js');
const { sessionKey, overviewKey, usageKey, newKey, duration } = require('./com.bremade.t3agentdeck.sdPlugin/bin/render.js');
const { assignSlots, urgent } = require('./com.bremade.t3agentdeck.sdPlugin/bin/slots.js');
const { bridgeCommand, opener } = require('./com.bremade.t3agentdeck.sdPlugin/bin/platform.js');

const at = (time) => `2026-01-01T${time}Z`;
const thread = (id, payload = {}) => ({ thread_id: id, project_id: 'p', title: id, payload_json: JSON.stringify(payload) });
const run = (thread_id, status, ordinal = 1, extra = {}) =>
  ({ thread_id, status, ordinal, provider: 'claudeAgent', model: 'claude-sonnet-5-5', requested_at: at('00:00:00'), completed_at: null, ...extra });
const ask = (thread_id, kind, from, to) =>
  ({ thread_id, kind, status: to ? 'resolved' : 'pending', created_at: at(from), resolved_at: to ? at(to) : null });
const derive = (threads, runs, requests = [], now = at('01:00:00')) =>
  deriveThreads({ threads, runs, requests, projects: [{ project_id: 'p', title: 'proj' }] }, Date.parse(now));

test('thread states, subagent roll-up and urgency order', () => {
  const sub = { lineage: { relationshipToParent: 'subagent', rootThreadId: 'asks' } };
  const out = derive(
    ['done', 'busy', 'broke', 'halted', 'asks'].map((id) => thread(id)).concat(thread('kid', sub), thread('old', { settledOverride: 'settled' })),
    [run('done', 'failed', 1), run('done', 'completed', 2), run('busy', 'running'), run('broke', 'failed'), run('halted', 'interrupted'), run('asks', 'completed'), run('kid', 'failed'), run('old', 'running')],
    [ask('kid', 'command', '00:10:00'), ask('busy', 'auth_refresh', '00:10:00')],
  );
  assert.deepStrictEqual(out.map((t) => [t.id, t.state]), [['asks', 'needs'], ['broke', 'failed'], ['busy', 'working'], ['done', 'done'], ['halted', 'stopped'], ['old', 'working']]);
  assert.strictEqual(out[0].need, 'approve');
  assert.strictEqual(out[0].model, 'claude-sonnet-5-5');
  assert.strictEqual(out.at(-1).hidden, 'settled');
});

test('the clock runs only while working', () => {
  const finished = run('a', 'completed', 1, { started_at: at('20:37:58'), completed_at: at('20:58:08') });
  const waits = [ask('a', 'user_input', '20:38:29', '20:38:38'), ask('a', 'user_input', '20:46:37', '20:54:55')];
  assert.strictEqual(duration(derive([thread('a')], [finished], waits)[0].elapsed), '11:43');

  const blocked = derive([thread('a')], [run('a', 'running', 1, { started_at: at('00:00:00') })], [ask('a', 'user_input', '00:05:00')])[0];
  assert.deepStrictEqual([blocked.elapsed, blocked.since, blocked.need], [300_000, undefined, 'answer']);

  const working = (now) => derive([thread('a')], [run('a', 'running', 1, { started_at: at('00:00:00') })], [ask('a', 'user_input', '00:01:00', '00:03:00')], now)[0];
  assert.strictEqual(working(at('00:10:00')).since, Date.parse(at('00:02:00')));
  assert.strictEqual(working(at('00:20:00')).since, Date.parse(at('00:02:00')));
});

test('context use comes from the active provider thread and draws as a bar', () => {
  const out = deriveThreads({
    threads: [thread('a', { activeProviderThreadId: 'p2' }), thread('b', { activeProviderThreadId: 'p3' })],
    runs: [run('a', 'completed'), run('b', 'completed')],
    requests: [],
    projects: [],
    contexts: [{ id: 'p1', used: 1, max: 10 }, { id: 'p2', used: 250, max: 1000 }, { id: 'p3', used: null, max: null }],
  });
  assert.deepStrictEqual(out.map((t) => t.context).sort(), [0.25, undefined]);
  const face = (context) => sessionKey({ state: 'done', project: 'p', provider: 'claudeAgent', context });
  assert.match(face(0.25), /y="134" width="30"/);
  assert.match(face(0.95), /width="114" height="6" rx="3" fill="#ff6b70"/);
  assert.doesNotMatch(face(undefined), /y="134"/);
});

test('the amber key shows the pending question, but not under an approval', () => {
  const input = (requests) => deriveThreads({
    threads: [thread('a')],
    runs: [run('a', 'running')],
    requests,
    projects: [],
    questions: [{ request_id: 'q1', header: 'Deploy' }],
  })[0];
  const question = { ...ask('a', 'user_input', '00:01:00'), id: 'q1' };
  assert.strictEqual(input([question]).question, 'Deploy');
  assert.strictEqual(input([question, ask('a', 'command', '00:02:00')]).question, undefined);
  assert.match(sessionKey({ state: 'needs', need: 'answer', project: 'p', question: 'Deploy' }), />Deploy</);
  assert.match(sessionKey({ state: 'needs', need: 'answer', project: 'p' }), />Answer</);
});

test('terminal clock pauses while blocked and stops when idle', () => {
  assert.deepStrictEqual(terminalClock('t', 'done', 50), { elapsed: undefined });
  assert.deepStrictEqual(terminalClock('t', 'working', 100), { since: 100 });
  assert.deepStrictEqual(terminalClock('t', 'needs', 160), { elapsed: 60 });
  assert.deepStrictEqual(terminalClock('t', 'working', 500), { since: 440 });
  assert.deepStrictEqual(terminalClock('t', 'done', 520), { elapsed: 80 });
  assert.deepStrictEqual(terminalClock('t', 'working', 900), { since: 900 });
});

test('terminal sessions: only live interactive CLI ones, with the model from the transcript', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 't3agentdeck-'));
  const dir = path.join(root, 'sessions');
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(root, 'projects', '-home-x-web-app'), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', '-home-x-web-app', 'live.jsonl'), '{"model":"claude-opus-5-5"}\n');
  const base = { kind: 'interactive', entrypoint: 'cli', cwd: '/home/x/web-app', status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: 5 };
  const sessions = { live: {}, reused: { procStart: 'old' }, t3: { entrypoint: 't3-code' } };
  for (const [id, extra] of Object.entries(sessions)) {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ ...base, sessionId: id, pid: 1, procStart: '42', ...extra }));
  }
  fs.writeFileSync(path.join(dir, 'half.json'), '{"pid":');
  const out = terminalSessions(dir, () => '42');
  fs.rmSync(root, { recursive: true });
  assert.deepStrictEqual(out.map((s) => [s.id, s.state, s.need, s.project, s.model]), [['live', 'needs', 'approve', 'web-app', 'claude-opus-5-5']]);
});

test('sessions keep their key; a full deck drops what matters least', () => {
  const s = (id, state, extra) => ({ id, state, ...extra });
  const list = [s('new', 'working'), s('a', 'done'), s('b', 'working')];
  assert.deepStrictEqual(assignSlots(['a', 'b', undefined], list), ['a', 'b', 'new']);
  assert.deepStrictEqual(assignSlots(['a', 'b'], list), ['new', 'b']);
  assert.deepStrictEqual(assignSlots(['gone', 'a'], [s('a', 'done')]), [undefined, 'a']);
  assert.deepStrictEqual(assignSlots(['b'], [s('c', 'working'), s('b', 'working')]), ['b']);
  assert.deepStrictEqual(assignSlots(['old'], [s('c', 'done'), s('old', 'working', { hidden: 'settled' })]), ['c']);
});

test('the overview key picks the longest-blocked thread, then a failed one', () => {
  const s = (id, state, at, extra) => ({ id, state, at, ...extra });
  const list = [s('cli', 'needs', 1, { source: 'terminal' }), s('late', 'needs', 9), s('early', 'needs', 5), s('bad', 'failed', 3)];
  assert.strictEqual(urgent(list).id, 'early');
  assert.strictEqual(urgent([list[0], list[3]]).id, 'bad');
  assert.strictEqual(urgent([s('old', 'failed', 1, { hidden: 'settled' }), s('busy', 'working', 2)]), undefined);
});

test('the pace mark sits where even use would be', () => {
  const now = Date.parse(at('00:00:00'));
  const face = (extra, checkedAt = now) =>
    usageKey('claudeAgent', { name: 'Claude', checkedAt, windows: [{ id: 'five_hour', usedPercent: 10, resetsAt: at('02:30:00'), durationMins: 300, ...extra }] }, { now });
  // half the window gone: straight up from the centre of the gauge
  assert.match(face(), /M72\.00 40\.00 L72\.00 26\.00/);
  for (const svg of [face({ resetsAt: undefined }), face({ durationMins: undefined }), face({}, now - 3_600_000)]) {
    assert.doesNotMatch(svg, /stroke-width="3\.5"/);
  }
  assert.deepStrictEqual(parseClaudeUsage({ five_hour: { utilization: 1 }, seven_day: { utilization: 2 } }).map((w) => w.durationMins), [300, 10080]);
});

test('a reset credit shows on the weekly gauge until it expires', () => {
  const now = Date.parse(at('00:00:00'));
  const face = (resetCredit, window = 'seven_day') => usageKey('claudeAgent', { name: 'Claude', checkedAt: now, windows: [], resetCredit }, { now, window });
  assert.match(face({ count: 1, expiresAt: '2026-01-06T00:00:00Z' }), />5d</);
  assert.match(face({ count: 2 }), />2×</);
  assert.doesNotMatch(face({ count: 1, expiresAt: '2025-12-31T00:00:00Z' }), /#52d399/);
  assert.doesNotMatch(face({ count: 1 }, 'five_hour'), /#52d399/);
  assert.doesNotMatch(face(undefined), /#52d399/);
});

test('names, usage parsing and key faces', () => {
  assert.deepStrictEqual(['claude-haiku-5-5-20260101', 'claude-fable-5', 'claude-opus-5-5[1m]'].map(modelName), ['Haiku 5.5', 'Fable 5', 'Opus 5.5']);
  const claude = { name: 'Claude', models: { 'claude-opus-5-5': 'Claude Opus 5.5' } };
  const codexAgent = { name: 'Codex', models: { 'gpt-5-codex': 'GPT-5 Codex' } };
  assert.strictEqual(modelLabel('claude-opus-5-5[1m]', claude), 'Opus 5.5');
  assert.strictEqual(modelLabel('gpt-5-codex', codexAgent), 'GPT-5 Codex');
  assert.strictEqual(modelLabel('claude-fable-5', undefined), 'Fable 5');
  const windows = parseClaudeUsage({ five_hour: { utilization: 12, resets_at: null }, seven_day: { utilization: 95 } });
  assert.deepStrictEqual(windows.map((w) => w.usedPercent), [12, 95]);
  assert.deepStrictEqual(parseClaudeUsage({ five_hour: null }), []);
  assert.strictEqual(duration(664_000), '11:04');
  assert.strictEqual(duration(3_723_000), '1:02:03');

  const session = { state: 'working', project: '<a&b>', model: 'Opus 5.5', since: 0 };
  assert.match(sessionKey(session, { now: 664_000 }), /&#60;a&#38;b&#62;[\s\S]*>Working<[\s\S]*>11:04<[\s\S]*>Opus 5.5</);
  assert.match(sessionKey({ ...session, state: 'needs', need: 'answer' }), />Answer<[\s\S]*>Tap to open</);
  assert.doesNotMatch(sessionKey({ ...session, state: 'needs', source: 'terminal' }), /Tap to open/);
  assert.match(overviewKey({ online: true, sessions: [session, { state: 'needs' }, { state: 'done', hidden: 'settled' }] }), />2<[\s\S]*>1 working<[\s\S]*>1 blocked</);
  assert.match(overviewKey({ online: false, sessions: [] }), />Offline</);

  const usage = { name: 'Claude', checkedAt: Date.now(), windows };
  assert.match(usageKey('claudeAgent', usage), />Session<[\s\S]*>12%</);
  assert.match(usageKey('claudeAgent', usage, { window: 'seven_day' }), />Weekly<[\s\S]*>95%</);
  assert.match(usageKey('claudeAgent', { ...usage, checkedAt: Date.now() - 3_600_000 }), />1h 0m old</);
  assert.match(usageKey('codex', undefined), /No data/);
  assert.deepStrictEqual(windows.map((w) => w.kind), ['session', 'weekly']);
  const codex = { name: 'Codex', checkedAt: Date.now(), windows: [{ id: 'primary', kind: 'weekly', usedPercent: 33 }] };
  assert.match(usageKey('codex', codex, { window: 'seven_day' }), />33%</);
});

test('each agent gets its own tint and mark; unknown ones stay neutral', () => {
  const base = { state: 'done', project: 'p', elapsed: 0 };
  assert.match(sessionKey({ ...base, provider: 'claude_work', driver: 'claudeAgent' }), /#55301f/);
  const other = sessionKey({ ...base, provider: 'newthing', agentName: 'Zed' });
  assert.match(other, /#2e3037[\s\S]*>Z<[\s\S]*>Zed</);
  assert.match(sessionKey({ ...base, state: 'needs', provider: 'codex' }), />C<[\s\S]*>Tap to open</);
  assert.match(usageKey('claudeAgent', undefined), /#55301f/);
  // every state and hidden kind has an icon
  const faces = ['working', 'queued', 'done', 'failed', 'stopped', 'unheard-of'].map((state) => sessionKey({ ...base, state }));
  faces.push(...['settled', 'snoozed'].map((hidden) => sessionKey({ ...base, hidden })));
  faces.push(overviewKey({ online: true, sessions: [base], hiddenFromDeck: 2 }));
  faces.push(...['answer', 'approve'].map((need) => sessionKey({ ...base, state: 'needs', need })));
  faces.push(newKey());
  for (const svg of faces) assert.doesNotMatch(svg, /undefined|<circle/);
  // Qt cannot read a font list
  for (const svg of faces) assert.doesNotMatch(svg, /font-family="[^"]*,/);
});

test('without config.json the bridge runs on this machine; Windows checks terminal pids only', () => {
  assert.strictEqual(bridgeCommand({ distro: 'Ubuntu', node: '/n', bridge: '/b' })[0], 'wsl.exe');
  assert.deepStrictEqual(bridgeCommand({})[0], process.execPath);
  assert.deepStrictEqual(['win32', 'darwin', 'linux'].map(opener), ['explorer.exe', 'open', 'xdg-open']);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3agentdeck-'));
  const session = { kind: 'interactive', entrypoint: 'cli', cwd: '/x/app', status: 'idle', startedAt: 1, procStart: '134402774568980098' };
  fs.writeFileSync(path.join(dir, 'live.json'), JSON.stringify({ ...session, sessionId: 'live', pid: process.pid }));
  fs.writeFileSync(path.join(dir, 'gone.json'), JSON.stringify({ ...session, sessionId: 'gone', pid: 2 ** 30 }));
  const out = terminalSessions(dir, () => undefined, 'win32');
  fs.rmSync(dir, { recursive: true });
  assert.deepStrictEqual(out.map((s) => s.id), ['live']);
});
