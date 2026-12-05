// Runs inside Stream Deck. Draws keys from the JSON lines bridge.js prints, here or inside WSL.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { sessionKey, overviewKey, usageKey, newKey, blankKey } = require('./render.js');
const { assignSlots, urgent } = require('./slots.js');
const { bridgeCommand, opener, MAC_NEW_CHAT } = require('./platform.js');

const STATUS = 'com.bremade.t3agentdeck.status';
const OVERVIEW = 'com.bremade.t3agentdeck.overview';
const NEW_THREAD = 'com.bremade.t3agentdeck.new';

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
let config = {};
try {
  config = require(path.join(__dirname, '..', 'config.json'));
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
}

let snapshot = { online: false, threads: [], usage: {} };
const keys = new Map(); // context -> { action, device, row, column, settings, image, session }
const remembered = new Map(); // context -> session id, kept while the key is on another page
let pending;

const ws = new WebSocket(`ws://127.0.0.1:${arg('-port')}`);
const send = (msg) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(msg));

function draw() {
  const sessions = snapshot.threads;
  // status keys in reading order: device, then row, then column
  const status = [...keys]
    .filter(([, k]) => k.action === STATUS)
    .sort(([, a], [, b]) => a.device.localeCompare(b.device) || a.row - b.row || a.column - b.column);
  const slots = assignSlots(status.map(([c]) => remembered.get(c)), sessions);
  status.forEach(([context, key], i) => {
    key.session = sessions.find((s) => s.id === slots[i]);
    // a bridge restart empties the list for a moment; keep the places for when it returns
    if (slots[i]) remembered.set(context, slots[i]);
  });
  const hiddenFromDeck = status.length ? sessions.filter((s) => !s.hidden && !slots.includes(s.id)).length : 0;

  for (const [context, key] of keys) {
    let svg;
    if (key.action === STATUS) {
      svg = key.session ? sessionKey(key.session) : blankKey();
    } else if (key.action === NEW_THREAD) {
      svg = newKey();
    } else if (key.action === OVERVIEW) {
      svg = overviewKey({ online: snapshot.online, sessions, hiddenFromDeck });
    } else {
      const provider = key.settings.provider || 'claudeAgent';
      svg = usageKey(provider, snapshot.usage[provider], { window: key.settings.window });
    }
    if (svg === key.image) continue;
    key.image = svg;
    send({ event: 'setImage', context, payload: { image: `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}` } });
  }
}

// keys appear one by one when a page opens; draw once they are all there so sessions keep their places
function drawSoon() {
  clearTimeout(pending);
  pending = setTimeout(draw, 100);
}

// one long-lived PowerShell, so a key press does not wait for it to start
let focuser;
// Stream Deck keeps nothing a plugin prints, so focus results go to their own file
const logFocus = (line) => fs.appendFile(path.join(__dirname, '..', 'focus.log'), `${new Date().toISOString()} ${line}\n`, () => {});
function startFocuser() {
  focuser = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus.ps1')], { windowsHide: true });
  readline.createInterface({ input: focuser.stdout }).on('line', logFocus);
  focuser.stderr.on('data', (d) => logFocus(String(d).trim()));
  focuser.stdin.on('error', () => {});
  focuser.on('error', (err) => logFocus(err.message));
  focuser.on('close', () => (focuser = undefined));
}

function openInT3(context, session) {
  if (!session || session.source === 'terminal' || !snapshot.environmentId) {
    send({ event: 'showAlert', context });
    return;
  }
  const url = `t3code://threads/${encodeURIComponent(snapshot.environmentId)}/${encodeURIComponent(session.id)}`;
  spawn(opener(process.platform), [url]).on('error', (err) => console.error(`open: ${err.message}`));
  // the link switches the thread but Windows leaves T3 behind other windows
  if (process.platform === 'win32') tellFocuser('focus');
}

function newThread(context) {
  if (process.platform === 'win32') return tellFocuser('new');
  // no way to press T3's shortcut on Linux
  if (process.platform !== 'darwin') return send({ event: 'showAlert', context });
  const script = spawn('osascript', ['-e', MAC_NEW_CHAT]);
  script.stderr.on('data', (d) => logFocus(String(d).trim()));
  script.on('error', (err) => logFocus(err.message));
  script.on('close', (code) => code && send({ event: 'showAlert', context }));
}

// 'focus' brings T3 to the front; 'new' also presses its New chat shortcut, since T3 has no link for an empty thread
function tellFocuser(command) {
  if (!focuser) startFocuser();
  focuser.stdin.write(`${command}\n`);
}

function sendProviders(context) {
  const providers = Object.entries(snapshot.usage).map(([id, u]) => ({ id, name: u.name }));
  send({ event: 'sendToPropertyInspector', action: keys.get(context)?.action, context, payload: { providers } });
}

function startBridge() {
  const child = spawn(...bridgeCommand(config), { windowsHide: true });
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      snapshot = JSON.parse(line);
      if (snapshot.error) console.error(`bridge: ${snapshot.error}`);
      draw();
    } catch {
      console.error(`bridge: unreadable line ${line.slice(0, 200)}`);
    }
  });
  child.stderr.on('data', (d) => console.error(String(d).trim()));
  child.on('error', (err) => console.error(`bridge: ${err.message}`));
  child.on('close', () => {
    snapshot = { online: false, threads: [], usage: {} };
    setTimeout(startBridge, 5000);
  });
}

ws.addEventListener('open', () => {
  send({ event: arg('-registerEvent'), uuid: arg('-pluginUUID') });
  startBridge();
  if (process.platform === 'win32') startFocuser();
  setInterval(draw, 1000);
});
ws.addEventListener('message', ({ data }) => {
  const { event, action, context, device, payload } = JSON.parse(data);
  if (event === 'willAppear') {
    const { row = 0, column = 0 } = payload.coordinates ?? {};
    keys.set(context, { action, device, row, column, settings: payload.settings ?? {} });
    drawSoon();
  } else if (event === 'willDisappear') {
    keys.delete(context);
    drawSoon();
  } else if (event === 'keyDown' && action === STATUS) {
    // the session this key is showing right now, not whatever sorts first by the time of the press
    const session = keys.get(context)?.session;
    if (session) openInT3(context, session);
  } else if (event === 'keyDown' && action === NEW_THREAD) {
    newThread(context);
  } else if (event === 'keyDown' && action === OVERVIEW) {
    openInT3(context, urgent(snapshot.threads));
  } else if (event === 'didReceiveSettings' && keys.has(context)) {
    keys.get(context).settings = payload.settings ?? {};
    draw();
  } else if (event === 'propertyInspectorDidAppear' || event === 'sendToPlugin') {
    sendProviders(context);
  }
});
ws.addEventListener('close', () => process.exit(0));
