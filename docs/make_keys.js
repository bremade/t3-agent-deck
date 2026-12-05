// Draws every key face with made-up data into keys.svg, the README's picture: node docs/make_keys.js
const fs = require('node:fs');
const path = require('node:path');
const { sessionKey, overviewKey, usageKey, newKey, blankKey } = require('../com.bremade.t3agentdeck.sdPlugin/bin/render.js');

const now = Date.parse('2026-01-01T12:00:00Z');
const inMin = (min) => new Date(now + min * 60_000).toISOString();
const agent = (state, extra) =>
  sessionKey({ state, project: 'web-app', driver: 'claudeAgent', model: 'Opus 5.5', elapsed: 704_000, context: 0.35, ...extra }, { now });
const overview = (states, online = true, hiddenFromDeck = 0) =>
  overviewKey({ online, sessions: states.map((state) => ({ state })), hiddenFromDeck });
const usage = (window, usedPercent, { age = 0, resetCredit } = {}) =>
  usageKey('claudeAgent', {
    name: 'Claude',
    checkedAt: now - age,
    resetCredit,
    windows: [{
      id: window,
      usedPercent,
      resetsAt: inMin(window === 'five_hour' ? 150 : 4000),
      durationMins: window === 'five_hour' ? 300 : 10_080,
    }],
  }, { window, now });

const groups = [
  ['Agent states', [
    ['Working', agent('working')],
    ['Queued', agent('queued', { elapsed: undefined })],
    ['Finished', agent('done')],
    ['Failed', agent('failed')],
    ['Stopped', agent('stopped')],
    ['Settled', agent('done', { hidden: 'settled' })],
    ['Snoozed', agent('done', { hidden: 'snoozed' })],
  ]],
  ['Blocked', [
    ['Waiting for an answer', agent('needs', { need: 'answer' })],
    ['Waiting for approval', agent('needs', { need: 'approve' })],
    ['Question with a title', agent('needs', { need: 'answer', question: 'Deploy' })],
    ['Blocked in a terminal', agent('needs', { need: 'approve', source: 'terminal' })],
  ]],
  ['Details', [
    ['Terminal session', agent('working', { source: 'terminal', context: undefined })],
    ['Context 70% or more', agent('working', { context: 0.76 })],
    ['Context 90% or more', agent('working', { context: 0.94 })],
    ['Another agent', agent('working', { driver: 'codex', model: 'GPT-5 Codex' })],
    ['No session', blankKey()],
  ]],
  ['Overview and New Thread', [
    ['Working', overview(['working', 'working', 'done'])],
    ['Blocked', overview(['needs', 'working', 'done'])],
    ['Failed', overview(['failed', 'done'])],
    ['More than fit', overview(['working', 'done', 'done'], true, 2)],
    ['T3 offline', overview(['working'], false)],
    ['Offline, no sessions', overview([], false)],
    ['New Thread', newKey()],
  ]],
  ['AI usage', [
    ['Session', usage('five_hour', 32)],
    ['Weekly', usage('seven_day', 41)],
    ['70% or more', usage('five_hour', 78)],
    ['90% or more', usage('seven_day', 94)],
    ['Unused limit reset', usage('seven_day', 63, { resetCredit: { count: 1, expiresAt: inMin(7300) } })],
    ['Old data', usage('five_hour', 32, { age: 3_600_000 })],
    ['No data', usageKey('codex', undefined, { now })],
  ]],
];

const COLUMNS = 7;
let y = 0;
let n = 0;
let body = '';
const label = (x, yy, size, fill, s, anchor = 'start') =>
  `<text x="${x}" y="${yy}" text-anchor="${anchor}" font-family="sans-serif" font-size="${size}" fill="${fill}">${s}</text>`;
for (const [title, faces] of groups) {
  body += label(16, y + 32, 18, '#f6f6f8', title);
  y += 46;
  faces.forEach(([caption, face], i) => {
    const x = 16 + (i % COLUMNS) * 168;
    const top = y + Math.floor(i / COLUMNS) * 180;
    const id = `g${n++}`;
    // every face names its gradient "g", and viewers outside Stream Deck need font fallbacks
    const drawn = face
      .replace('id="g"', `id="${id}"`)
      .replace('url(#g)', `url(#${id})`)
      .replace(/font-family="[^"]*"/g, 'font-family="Segoe UI, Helvetica, Arial, sans-serif"');
    // rounded like the physical keys; the plugin itself draws full squares
    body += `<g transform="translate(${x} ${top})" clip-path="url(#round)">${drawn}</g>`;
    body += label(x + 72, top + 164, 13, '#9a9da6', caption, 'middle');
  });
  y += Math.ceil(faces.length / COLUMNS) * 180;
}
const width = COLUMNS * 168 + 8;
fs.writeFileSync(
  path.join(__dirname, 'keys.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y + 8}" viewBox="0 0 ${width} ${y + 8}"><clipPath id="round"><rect width="144" height="144" rx="22"/></clipPath><rect width="100%" height="100%" rx="12" fill="#0c0c0e"/>${body}</svg>\n`,
);
