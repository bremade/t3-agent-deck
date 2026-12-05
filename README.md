# Agent Deck

Your coding agents and AI usage limits on Stream Deck keys. A Windows Stream Deck plugin for
[T3 Code](https://github.com/pingdotgg/t3code) running with its WSL backend.

> Unofficial community project, not affiliated with or endorsed by Elgato, Anthropic, T3 or any other agent vendor.
> All product names are trademarks of their owners.

## Actions

| Action | Shows |
|---|---|
| **Agent Overview** | Open agents, how many are working, how many are blocked, and how many did not fit on keys. Press it to open the thread that has been blocked longest, or else the latest failed one. |
| **T3 Agent** | One session: project, state, working time and model. Press it to open the thread in T3 Code and bring its window to the front. |
| **AI Usage** | A round gauge for one limit, Session (5 h) or Weekly, with percentage and time until reset. The white mark on the ring is where even use would be by now: a ring past it means the limit runs out before the reset at this rate. Claude has no daily limit. The Weekly gauge also shows an unused limit reset and the time left to use it, whenever T3's usage cache lists one. |
| **New Thread** | Brings T3 Code to the front and presses `Ctrl+Shift+O`, its default "New chat" shortcut. It does nothing if T3 is closed to the tray, if you remapped that shortcut, or while T3's terminal has the cursor. |

**Reading an agent key.** The background tint and the mark at the bottom say which agent it is (clay with a spark for
Claude, other T3 agents get their own tint and initial). The chip says the state with an icon and a color: blue working, green finished, red
failed, grey stopped, queued or settled. A blocked agent lights the whole key amber and says **Answer** (or the
short title of the question, when the agent gives one) or **Approve?**, with a matching icon (speech bubble or shield); you decide in T3 Code, the deck cannot approve anything. The clock counts working time only: bright
while it runs, dim while paused. The bar along the bottom is how full the session's context window is (amber from 70%, red
from 90%); terminal sessions and agents that do not report it have none.

Keys exist only for sessions that exist, the others stay dark. A session keeps its key until it is gone. When all
keys are taken, a more urgent session replaces a finished or settled one.

Sessions are T3 threads from all projects, plus Claude Code sessions started in a terminal inside the same WSL
distro (marked CLI). Terminal sessions cannot be opened from the deck and have no Failed state. Settled and snoozed
threads are marked as such; archived ones are hidden. Claude Code running natively on Windows is not listed.

## Requirements

- Windows 10 or 11
- Elgato Stream Deck app 7.3 or newer, and a Stream Deck with keys
- T3 Code with its backend running in WSL
- Node 22.13 or newer **inside that WSL distro**, with Windows interop enabled (the default)
- Optional: Claude Code inside the same distro, for terminal sessions and live Claude usage

## Install

In a WSL terminal of the distro that hosts T3 Code (not Git Bash or PowerShell):

```sh
git clone https://github.com/bremade/t3-agent-deck.git
cd t3-agent-deck
./install.sh
```

Then quit Stream Deck from the tray icon and start it again.

There is no `.streamDeckPlugin` download: `install.sh` records your distro and Node path in `config.json`, which the
plugin cannot start without.

### Profile

On a 15-key MK.2, run `./install.sh` **a second time** after the restart and confirm the import of the pre-filled
**Agent Deck** profile:

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **Top** | Overview | Agent | Agent | Agent | Agent |
| **Middle** | Agent | Agent | Agent | Agent | Agent |
| **Bottom** | Agent | Agent | New Thread | Session | Weekly |

On any other model, drag the actions from the **Agent Deck** category onto keys yourself. Use as many **T3 Agent**
keys as you like. Each **AI Usage** key has two settings: the AI tool and the limit (Session or Weekly).

An existing Agent Deck profile is never overwritten.

### Update

```sh
git pull
./install.sh
```

Then restart Stream Deck. Also run `./install.sh` again after upgrading or moving Node.

### Uninstall

Quit Stream Deck, delete `%APPDATA%\Elgato\StreamDeck\Plugins\com.bremade.agentdeck.sdPlugin`, start it again and
delete the **Agent Deck** profile.

## How it works

`bin/plugin.js` runs in Stream Deck and starts `bin/bridge.js` in WSL through `wsl.exe`. The bridge sends it one JSON
line per change, built from the files listed below. Pressing an agent key opens
`t3code://threads/<environment>/<thread>`, then `bin/focus.ps1` brings the T3 window to the front.

## Privacy and security

There is no telemetry and the plugin has no server of its own.

| It reads (inside WSL, read only) | For |
|---|---|
| `~/.t3/userdata/statev2.sqlite`, `environment-id`, `server-runtime.json` | Threads, states, links to them |
| `~/.t3/caches/*.json` | Agent names, models, cached usage |
| `~/.claude/sessions/*.json` and the end of each session's transcript | Terminal sessions and their model |
| `~/.claude/.credentials.json` | Claude usage, see below |

`CLAUDE_CONFIG_DIR` replaces `~/.claude` if the bridge sees it. `wsl.exe` does not load your shell profile, so setting
it in `.bashrc` is not enough.

**Your Claude token.** If Claude Code is signed in, the bridge reads its OAuth access token and sends it to
`https://api.anthropic.com/api/oauth/usage`, and nowhere else, every 5 minutes. The token is not stored, logged or
refreshed by the plugin. This endpoint is undocumented, and Anthropic's terms may not allow other tools to use that
token. If you are not comfortable with that, remove the two `fetchClaudeUsage` lines at the end of `bin/bridge.js`
before installing; the gauges then show only what T3 caches.

**On Windows**, `focus.ps1` runs with `-ExecutionPolicy Bypass` and generates key presses: an Alt tap so Windows lets
T3 take the foreground, and `Ctrl+Shift+O` for New Thread, sent only once T3 is confirmed to be in front.

## Limitations

- Windows with a WSL backend only. No macOS, Linux desktop or native Windows backend.
- T3's database schema and the usage endpoint are undocumented, so an update to either can break the keys.
- Usage for tools other than Claude appears only if T3 caches it.

## Roadmap

Planned, not yet available. Released changes are in the [changelog](CHANGELOG.md).

- Interactive `install.sh` for differences between setups
- Optional "order by" setting
- Setting to show only pinned sessions
- Setting to ignore a workspace

## Troubleshooting

| Problem | Try |
|---|---|
| `install.sh` says to run inside WSL | Open the distro with `wsl -d <distro>` and run it there. |
| `Stream Deck plugin folder not found` | Install and start the Stream Deck app once. |
| No Agent Deck actions | Quit Stream Deck from the tray (closing the window is not enough) and start it. |
| Overview says Offline | Start T3 Code, and check that you installed from the distro that hosts it. Run `./install.sh` again after a Node upgrade. |
| Agent keys stay dark | Dark means no session for that key. |
| A key switches the thread but T3 stays behind | `focus.log` in the installed plugin folder says why. |
| Gauge says `No data` or `… old` | Sign in to Claude Code inside WSL; after rate limiting the plugin waits before asking again. |

To see what the bridge reads, run `node com.bremade.agentdeck.sdPlugin/bin/bridge.js` in WSL (Ctrl+C stops it). The
output contains your project names, so redact it before pasting it into an issue.

## Development

```
com.bremade.agentdeck.sdPlugin/   the plugin: manifest, bin/, imgs/, ui/
profile/                          generator and the generated MK.2 profile
install.sh                        copies the plugin into Stream Deck
test.js                           tests
CHANGELOG.md                      changes per version
```

No dependencies and no build step. Edit, run `./install.sh`, restart Stream Deck.

```sh
node --test test.js
python3 profile/make_profile.py   # rebuild the profile
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
