// What differs between the machines the plugin runs on.
const path = require('node:path');

/** config.json exists only when T3's backend runs in WSL; without it the bridge reads this machine. */
function bridgeCommand(config) {
  return config.distro
    ? ['wsl.exe', ['-d', config.distro, '--exec', config.node, config.bridge]]
    : [process.execPath, [path.join(__dirname, 'bridge.js')]];
}

const opener = (platform) => ({ win32: 'explorer.exe', darwin: 'open' })[platform] ?? 'xdg-open';

// keys go to whatever is in front, so only send them once that is certainly T3
const MAC_NEW_CHAT = `tell application "System Events"
  set frontmost of (first process whose name starts with "T3 Code") to true
  delay 0.3
  if name of (first process whose frontmost is true) does not start with "T3 Code" then error "T3 Code is not in front"
  keystroke "o" using {command down, shift down}
end tell`;

module.exports = { bridgeCommand, opener, MAC_NEW_CHAT };
