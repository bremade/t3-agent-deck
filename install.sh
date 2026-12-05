#!/usr/bin/env bash
# Run inside the WSL distro that hosts T3 Code. Copies the plugin into the Windows Stream Deck folder.
set -euo pipefail
cd "$(dirname "$0")"
name=com.bremade.agentdeck.sdPlugin
log() { echo "[install] $*"; }
fail() { echo "[install] ERROR: $*" >&2; exit 1; }
trap 'echo "[install] ERROR: line $LINENO failed: $BASH_COMMAND" >&2' ERR

# Git Bash mangles "cmd.exe /c" into an interactive prompt that hangs silently, so stop before that.
[ -n "${WSL_DISTRO_NAME:-}" ] || fail "run this inside WSL, not Git Bash or PowerShell. Open your T3 Code distro with 'wsl -d <distro>', then run ./install.sh there."
log "Running in WSL distro $WSL_DISTRO_NAME"
command -v node >/dev/null || fail "node not found in this shell"
log "Using Node $(node -v) ($(node -p process.execPath))"

log "Locating the Windows Stream Deck plugin folder..."
appdata=$(wslpath "$(cmd.exe /c 'echo %APPDATA%' </dev/null 2>/dev/null | tr -d '\r')")
plugins="$appdata/Elgato/StreamDeck/Plugins"
[ -d "$plugins" ] || fail "Stream Deck plugin folder not found: $plugins"

# Stream Deck only learns about new actions on restart, so a profile using them cannot be imported before that
restart_first=
grep -qs "com.bremade.agentdeck.new" "$plugins/$name/manifest.json" || restart_first=1

log "Copying plugin files to $plugins/$name"
mkdir -p "$plugins/$name"
cp -r "$name/." "$plugins/$name/"

log "Writing config.json"
node -e '
const [file, distro, bridge] = process.argv.slice(1);
require("fs").writeFileSync(file, JSON.stringify({ distro, node: process.execPath, bridge }, null, 2));
' "$plugins/$name/config.json" "$WSL_DISTRO_NAME" "$plugins/$name/bin/bridge.js"

# the import adds a new profile every time, so only offer it while none exists
existing=$(grep -ls '"Name":"Agent Deck"' "$appdata"/Elgato/StreamDeck/ProfilesV3/*/manifest.json | head -1 || true)
if [ -n "$existing" ] && grep -qrs "com.bremade.agentdeck.overview" "$(dirname "$existing")/Profiles"; then
  log "Profile \"Agent Deck\" is up to date"
  grep -qrs "com.bremade.agentdeck.new" "$(dirname "$existing")/Profiles" ||
    log "Optional: drag \"New Thread\" from the Agent Deck actions onto a key (it appears after the restart)"
elif [ -n "$existing" ]; then
  log "Your \"Agent Deck\" profile has the old layout: delete it in Stream Deck, restart Stream Deck, then run ./install.sh again"
elif [ -n "$restart_first" ]; then
  log "Restart Stream Deck, then run ./install.sh again to import the \"Agent Deck\" profile"
else
  log "Opening the pre-filled \"Agent Deck\" profile (15-key MK.2) for import, confirm it in Stream Deck"
  tmp=$(wslpath "$(cmd.exe /c 'echo %TEMP%' </dev/null 2>/dev/null | tr -d '\r')")
  cp profile/agent-deck.streamDeckProfile "$tmp/"
  # explorer.exe exits 1 even when it worked
  explorer.exe "$(wslpath -w "$tmp/agent-deck.streamDeckProfile")" || true
fi

log "Done. Quit Stream Deck from the tray icon and start it again."
