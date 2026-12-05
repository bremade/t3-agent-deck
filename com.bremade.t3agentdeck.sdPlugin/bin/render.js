// 144x144 SVG key faces (shown at 72 px). Stream Deck renders SVG with Qt: no filters, blur, shadows or masks.
const INK = { primary: '#f6f6f8', secondary: '#c3c5cc', muted: '#9a9da6' };
// the background says which agent it is, the saturated colors say what it is doing
const STATE_COLOR = { working: '#6db3ff', needs: '#ffb224', done: '#52d399', failed: '#ff6b70', idle: '#a2a6b0' };

// keyed by T3 driver. Only Claude's clay is a real brand color, the others just have to be told apart
const AGENTS = {
  claudeAgent: { name: 'Claude', accent: '#e8957a', top: '#55301f', bottom: '#1d1513' },
  codex: { name: 'Codex', accent: '#a8b1ff', top: '#2b2f57', bottom: '#14151f' },
  cursor: { name: 'Cursor', accent: '#bccbe0', top: '#333c4b', bottom: '#15171c' },
  grok: { name: 'Grok', accent: '#d4d4da', top: '#393940', bottom: '#161618' },
  opencode: { name: 'OpenCode', accent: '#6fd8c4', top: '#183f39', bottom: '#111a19' },
  kiro: { name: 'Kiro', accent: '#c4a5ff', top: '#3c2a58', bottom: '#18131f' },
  muse: { name: 'Muse', accent: '#f29ac9', top: '#522740', bottom: '#1d131a' },
  pi: { name: 'Pi', accent: '#74d3ea', top: '#173e4a', bottom: '#11191d' },
  fx: { name: 'fx', accent: '#bddc7a', top: '#35421a', bottom: '#161a10' },
};
const NEUTRAL = { accent: '#b8bbc4', top: '#2e3037', bottom: '#151619' };

const agentOf = (id = 'claudeAgent', name) => (AGENTS[id] ? { id, ...AGENTS[id] } : { id, name: name || id, ...NEUTRAL });

const STATES = {
  working: { label: 'Working', color: STATE_COLOR.working },
  queued: { label: 'Queued', color: STATE_COLOR.idle },
  done: { label: 'Finished', color: STATE_COLOR.done },
  failed: { label: 'Failed', color: STATE_COLOR.failed },
  stopped: { label: 'Stopped', color: STATE_COLOR.idle },
};

// line icons drawn around 0,0 in a 14 unit box, one stroke for all
const CIRCLE = 'M-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0';
const ICONS = {
  working: 'M0-7a7 7 0 1 1-7 7',
  queued: `${CIRCLE}M0-4v4h3`,
  done: 'M-7 0l5 5 9-10',
  failed: 'M-5-5l10 10M5-5l-10 10',
  stopped: 'M-5-5h10v10h-10z',
  settled: 'M-7-6h14v4h-14zM-5-2v8h10v-8M-2 1h4',
  snoozed: 'M-1-7a7 7 0 1 0 8 9a6 6 0 0 1-8-9z',
  needs: 'M0-7l8 13h-16zM0-2v3M0 3.5v0.5',
  more: 'M-6 0h12M0-6v12',
  answer: 'M-7-6h14v10h-8l-4 4v-4h-2zM-3-1h0.5M0-1h0.5M3-1h0.5',
  approve: 'M0-7l6 2v5c0 4-3 6-6 7c-3-1-6-3-6-7v-5zM-3 0l2 2 4-4',
  reset: 'M-6-2a6.5 6.5 0 1 1 0 5M-6-7v5h5',
};
const icon = (name, x, y, color, scale = 1) =>
  `<path transform="translate(${x} ${y}) scale(${scale})" d="${ICONS[name]}" fill="none" stroke="${color}" stroke-width="${scale > 1 ? 2 : 2.6}" stroke-linecap="round" stroke-linejoin="round"/>`;

const STALE_MS = 15 * 60_000;
// macOS has no Segoe UI
const FONT = process.platform === 'darwin' ? 'Helvetica Neue' : 'Segoe UI';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Qt SVG takes the whole attribute as one family name: a fallback list silently ends up in a wider default font
function text(x, y, size, fill, body, { weight = 500, anchor = 'start' } = {}) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(body)}</text>`;
}

// a spark for Claude, the initial in a rounded square for everyone else
function mark(agent, x, y, color) {
  if (agent.id === 'claudeAgent') {
    return `<path d="M${x} ${y - 8}v16M${x - 8} ${y}h16M${x - 5.7} ${y - 5.7}l11.4 11.4M${x + 5.7} ${y - 5.7}l-11.4 11.4" stroke="${color}" stroke-width="2.6" stroke-linecap="round" fill="none"/>`;
  }
  return (
    `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="5" fill="none" stroke="${color}" stroke-width="2"/>` +
    text(x, y + 4.5, 12, color, agent.name.charAt(0).toUpperCase(), { weight: 700, anchor: 'middle' })
  );
}

const key = (body, { top, bottom } = NEUTRAL) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">' +
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
  `<rect width="144" height="144" fill="url(#g)"/>${body}</svg>`;

// empty slots are switched off, nothing is drawn for sessions that do not exist
const blankKey = () => key('', { top: '#000000', bottom: '#000000' });

function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

function until(ms) {
  const min = Math.ceil(ms / 60_000);
  if (min >= 1440) return `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h`;
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
}

const warnColor = (pct) => (pct >= 90 ? STATE_COLOR.failed : pct >= 70 ? STATE_COLOR.needs : null);

// how full the context window is, along the bottom edge; inset because the key glass rounds off the corners
function contextBar(fraction, color) {
  if (fraction === undefined) return '';
  const bar = (width, fill, opacity) => `<rect x="22" y="134" width="${width}" height="6" rx="3" fill="${fill}" fill-opacity="${opacity}"/>`;
  return bar(100, '#ffffff', 0.14) + bar(Math.max(6, Math.round(100 * fraction)), warnColor(Math.round(100 * fraction)) ?? color, 1);
}

function sessionKey(session, { now = Date.now() } = {}) {
  const agent = agentOf(session.driver ?? session.provider, session.agentName);
  const elapsed = session.since !== undefined ? now - session.since : session.elapsed;
  const time = elapsed === undefined ? '' : duration(elapsed);
  const terminal = session.source === 'terminal';
  // terminal sessions share the top line with their tag, so the name gets less room
  const project =
    text(12, 30, 21, INK.primary, clip(session.project, terminal ? 8 : 11), { weight: 600 }) +
    (terminal ? text(133, 29, 14, INK.muted, 'CLI', { anchor: 'end' }) : '');

  if (session.state === 'needs') {
    // the whole key lights up: this is the one thing that must be seen across the room
    const ink = '#241700';
    // the question's short title says more than "Answer"; longer ones get smaller type
    // shortcut: sized by character count, so a title in all wide capitals gets cut at the edge; measure widths if one ever does
    const ask = clip(session.question ?? (session.need === 'approve' ? 'Approve?' : 'Answer'), 12);
    const size = ask.length <= 6 ? 30 : ask.length <= 8 ? 27 : ask.length <= 10 ? 22 : 19;
    return key(
      text(12, 30, 21, ink, clip(session.project, 11), { weight: 600 }) +
        text(12, 72, size, ink, ask, { weight: 700 }) +
        text(12, 104, 26, ink, time, { weight: 600 }) +
        icon(session.need === 'approve' ? 'approve' : 'answer', 119, 95, ink, 1.8) +
        mark(agent, 20, 127, ink) +
        text(34, 133, 17, ink, session.source === 'terminal' ? 'In terminal' : 'Tap to open', { weight: 600 }),
      { top: '#ffc652', bottom: '#f59f0a' },
    );
  }

  const state = STATES[session.state] ?? STATES.stopped;
  const color = session.hidden ? STATE_COLOR.idle : state.color;
  const glyph = session.hidden ?? (STATES[session.state] ? session.state : 'stopped');
  const label = session.hidden ? session.hidden.replace(/^./, (c) => c.toUpperCase()) : state.label;
  return key(
    project +
      `<rect x="10" y="41" width="124" height="30" rx="15" fill="${color}" fill-opacity="0.18"/>` +
      icon(glyph, 25, 56, color) +
      text(38, 62, 18, color, label, { weight: 600 }) +
      // a bright clock is running, a dim one is paused
      text(11, 104, time.length > 6 ? 31 : 37, session.state === 'working' ? INK.primary : INK.muted, time, { weight: 600 }) +
      mark(agent, 20, 119, agent.accent) +
      text(34, 125, 17, agent.accent, clip(session.model ?? agent.name, 12)) +
      contextBar(session.context, agent.accent),
    agent,
  );
}

function overviewKey({ online, sessions, hiddenFromDeck = 0 }) {
  const open = sessions.filter((s) => !s.hidden);
  const count = (state) => open.filter((s) => s.state === state).length;
  const [working, needs, failed] = [count('working'), count('needs'), count('failed')];
  if (!online && !open.length) {
    return key(text(12, 30, 19, INK.secondary, 'Agents') + text(12, 100, 28, INK.muted, 'Offline', { weight: 600 }));
  }
  const line = (y, name, color, body) => icon(name, 20, y - 6, color) + text(34, y, 18, color, body, { weight: 600 });
  let second = '';
  if (needs) second = line(134, 'needs', STATE_COLOR.needs, `${needs} blocked`);
  else if (failed) second = line(134, 'failed', STATE_COLOR.failed, `${failed} failed`);
  else if (hiddenFromDeck) second = line(134, 'more', STATE_COLOR.idle, `${hiddenFromDeck} more`);
  return key(
    text(12, 28, 19, INK.secondary, online ? 'Agents' : 'T3 offline') +
      text(10, 80, 52, INK.primary, String(open.length), { weight: 700 }) +
      line(108, 'working', working ? STATE_COLOR.working : STATE_COLOR.idle, `${working} working`) +
      second,
  );
}

const newKey = () =>
  key(
    `<path d="M72 36v44M50 58h44" fill="none" stroke="${INK.primary}" stroke-width="7" stroke-linecap="round"/>` +
      text(72, 120, 21, INK.secondary, 'New thread', { weight: 600, anchor: 'middle' }),
  );

// 270 degree gauge, open at the bottom; angles run clockwise from 12 o'clock
function arc(fraction, color, opacity = 1) {
  const point = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return `${(72 + 52 * Math.sin(rad)).toFixed(2)} ${(85 - 52 * Math.cos(rad)).toFixed(2)}`;
  };
  const sweep = 270 * fraction;
  return `<path d="M${point(-135)} A52 52 0 ${sweep > 180 ? 1 : 0} 1 ${point(-135 + sweep)}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="9" stroke-linecap="round"/>`;
}

// a mark across the ring where the usage would be if it were spread evenly until the reset
function paceTick(fraction) {
  const rad = ((-135 + 270 * fraction) * Math.PI) / 180;
  const point = (r) => `${(72 + r * Math.sin(rad)).toFixed(2)} ${(85 - r * Math.cos(rad)).toFixed(2)}`;
  return `<path d="M${point(45)} L${point(59)}" fill="none" stroke="${INK.primary}" stroke-width="3.5" stroke-linecap="round"/>`;
}

// an unused limit reset and how long it lasts, inside the ring under the percentage
function resetReminder(credit, now) {
  const left = credit && Date.parse(credit.expiresAt) - now;
  // an unknown expiry is still worth showing, a past one is not
  if (!credit || left <= 0) return '';
  const label = Number.isNaN(left) ? `${credit.count}×` : until(left).split(' ')[0];
  return icon('reset', 58, 114, STATE_COLOR.done, 0.9) + text(69, 120, 17, STATE_COLOR.done, label, { weight: 600 });
}

// key setting -> title, short title and T3's agent-independent window kind
const WINDOWS = { five_hour: ['Session', '5h', 'session'], seven_day: ['Weekly', 'week', 'weekly'] };

function usageKey(provider, usage, { window = 'five_hour', now = Date.now() } = {}) {
  const agent = agentOf(usage?.driver ?? provider, usage?.name);
  const [claudeTitle, short, kind] = WINDOWS[window] ?? [window, window];
  const title = agent.id === 'claudeAgent' ? claudeTitle : clip(`${agent.name} ${short}`, 11);
  const w = usage?.windows.find((x) => x.id === window) ?? usage?.windows.find((x) => kind && x.kind === kind);
  const pct = w ? Math.round(w.usedPercent) : null;
  const warn = warnColor(pct);
  const left = Date.parse(w?.resetsAt) - now;
  const age = w ? now - usage.checkedAt : 0;
  const length = w?.durationMins * 60_000;
  // share of the window already gone; left out when the data is too old to compare with it
  const pace = left > 0 && length > 0 && age <= STALE_MS ? Math.max(0, 1 - left / length) : undefined;
  let footer = left > 0 ? text(72, 140, 17, INK.secondary, `in ${until(left)}`, { anchor: 'middle' }) : '';
  // old data matters more than the reset time, so it takes that line
  if (age > STALE_MS) footer = text(72, 140, 17, STATE_COLOR.needs, `${until(age)} old`, { anchor: 'middle' });
  if (!w) footer = text(72, 140, 17, INK.muted, 'No data', { anchor: 'middle' });
  return key(
    mark(agent, 20, 17, agent.accent) +
      text(34, 23, 19, agent.accent, title, { weight: 600 }) +
      arc(1, '#ffffff', 0.14) +
      (pct > 0 ? arc(Math.min(100, pct) / 100, warn ?? agent.accent) : '') +
      (pace === undefined ? '' : paceTick(pace)) +
      // the number changes color with the ring, so a warning does not rest on the ring alone
      text(72, 95, 28, warn ?? INK.primary, w ? `${pct}%` : '–', { weight: 700, anchor: 'middle' }) +
      (kind === 'weekly' ? resetReminder(usage?.resetCredit, now) : '') +
      footer,
    agent,
  );
}

module.exports = { sessionKey, overviewKey, usageKey, newKey, blankKey, duration };
