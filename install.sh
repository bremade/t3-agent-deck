#!/usr/bin/env bash
# Copies the plugin into Stream Deck. Run it where T3 Code's backend runs: inside its WSL distro,
# or in a terminal on macOS, Windows (Git Bash) or Linux (OpenDeck).
set -euo pipefail
cd "$(dirname "$0")"
name=com.bremade.t3agentdeck.sdPlugin
log() { echo "[install] $*"; }
fail() { echo "[install] ERROR: $*" >&2; exit 1; }
trap 'echo "[install] ERROR: line $LINENO failed: $BASH_COMMAND" >&2' ERR
windows_dir() { wslpath "$(cmd.exe /c "echo %$1%" </dev/null 2>/dev/null | tr -d '\r')"; }

system=$(uname -s)
mode=native
if [ -n "${WSL_DISTRO_NAME:-}" ]; then
  mode=wsl
  command -v node >/dev/null || fail "node not found in this shell"
  log "Running in WSL distro $WSL_DISTRO_NAME with Node $(node -v) ($(node -p process.execPath))"
  deck="$(windows_dir APPDATA)/Elgato/StreamDeck"
else
  case "$system" in
    Darwin) deck="$HOME/Library/Application Support/com.elgato.StreamDeck" ;;
    MINGW* | MSYS*) deck="$(cygpath "${APPDATA:?}")/Elgato/StreamDeck" ;;
    Linux)
      mode=opendeck
      deck="${XDG_CONFIG_HOME:-$HOME/.config}/opendeck"
      ;;
    *) fail "unsupported system: $system" ;;
  esac
fi

plugins="$deck/Plugins"
[ "$mode" = opendeck ] && plugins="$deck/plugins"
[ -d "$plugins" ] || fail "Stream Deck plugin folder not found: $plugins (install and start Stream Deck or OpenDeck once)"
target="${plugins:?}/${name:?}"

# a WSL install run again from Git Bash would otherwise silently stop reading the distro
case "$system" in
  MINGW* | MSYS*)
    [ ! -f "$target/config.json" ] ||
      fail "installed for WSL: run this inside that distro, or delete $target/config.json to switch to a native Windows T3"
    ;;
esac

# Stream Deck only learns about new actions on restart, so a profile using them cannot be imported before that
restart_first=
grep -qs "com.bremade.t3agentdeck.new" "$target/manifest.json" || restart_first=1

log "Copying plugin files to $target"
mkdir -p "$target"
cp -r "$name/." "$target/"

if [ "$mode" = wsl ]; then
  log "Writing config.json"
  node -e '
  const [file, distro, bridge] = process.argv.slice(1);
  require("fs").writeFileSync(file, JSON.stringify({ distro, node: process.execPath, bridge }, null, 2));
  ' "$target/config.json" "$WSL_DISTRO_NAME" "$target/bin/bridge.js"
else
  # only a WSL install has one
  rm -f "${plugins:?}/${name:?}/config.json"
  [ -d "${T3CODE_HOME:-$HOME/.t3}" ] || log "Warning: no T3 Code data in ${T3CODE_HOME:-$HOME/.t3}. If T3 runs in WSL, run this inside WSL instead."
fi

if [ "$mode" = opendeck ]; then
  log "Done. Restart OpenDeck and drag the T3 Agent Deck actions onto keys."
  exit
fi

# the import adds a new profile every time, so only offer it while none exists
existing=$(grep -ls '"Name":"T3 Agent Deck"' "$deck"/ProfilesV3/*/manifest.json | head -1 || true)
if [ -n "$existing" ] && grep -qrs "com.bremade.t3agentdeck.overview" "$(dirname "$existing")/Profiles"; then
  log "You already have a \"T3 Agent Deck\" profile, leaving it as it is. For the shipped layout, delete it and run this again."
elif [ -n "$existing" ]; then
  log "Your \"T3 Agent Deck\" profile has the old layout: delete it in Stream Deck, restart Stream Deck, then run ./install.sh again"
elif [ -n "$restart_first" ]; then
  log "Restart Stream Deck, then run ./install.sh again to import the \"T3 Agent Deck\" profile"
else
  log "Opening the pre-filled \"T3 Agent Deck\" profile (15-key MK.2) for import, confirm it in Stream Deck"
  profile=profile/t3-agent-deck.streamDeckProfile
  if [ "$mode" = wsl ]; then
    tmp=$(windows_dir TEMP)
    cp "$profile" "$tmp/"
    # explorer.exe exits 1 even when it worked
    explorer.exe "$(wslpath -w "$tmp/t3-agent-deck.streamDeckProfile")" || true
  elif [ "$system" = Darwin ]; then
    open "$profile"
  else
    explorer.exe "$(cygpath -wa "$profile")" || true
  fi
fi

log "Done. Quit Stream Deck from the tray or menu bar icon and start it again."
