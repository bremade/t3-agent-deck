# T3 Agent Deck

Your coding agents and AI usage limits on Stream Deck keys. A Stream Deck plugin for
[T3 Code](https://github.com/pingdotgg/t3code) on Windows (native or WSL backend), macOS and, through
[OpenDeck](https://github.com/nekename/OpenDeck), Linux.

> Unofficial community project, not affiliated with or endorsed by Elgato, Anthropic, T3 or any other agent vendor.
> All product names are trademarks of their owners.

![Every key face the plugin draws](docs/keys.svg)

## Actions

| Action | Shows |
|---|---|
| **Agent Overview** | Open agents, how many are working, how many are blocked, and how many did not fit on keys. Press it to open the thread that has been blocked longest, or else the latest failed one. |
| **T3 Agent** | One session: project, state, working time and model. Press it to open the thread in T3 Code and bring its window to the front. |
| **AI Usage** | A round gauge for one limit, Session (5 h) or Weekly, with percentage and time until reset. The white mark on the ring is where even use would be by now: a ring past it means the limit runs out before the reset at this rate. Claude has no daily limit. The Weekly gauge also shows an unused limit reset and the time left to use it, whenever T3's usage cache lists one. |
| **New Thread** | Brings T3 Code to the front and presses its default "New chat" shortcut, `Ctrl+Shift+O` (`Cmd+Shift+O` on macOS). It does nothing if T3 is closed to the tray, if you remapped that shortcut, or while T3's terminal has the cursor. Not available on Linux. |

**Reading an agent key.** The background tint and the mark at the bottom say which agent it is (clay with a spark for
Claude, other T3 agents get their own tint and initial). The chip says the state with an icon and a color: blue working, green finished, red
failed, grey stopped, queued or settled. A blocked agent lights the whole key amber and says **Answer** (or the
short title of the question, when the agent gives one) or **Approve?**, with a matching icon (speech bubble or shield); you decide in T3 Code, the deck cannot approve anything. The clock counts working time only: bright
while it runs, dim while paused. The bar along the bottom is how full the session's context window is (amber from 70%, red
from 90%); terminal sessions and agents that do not report it have none.

Keys exist only for sessions that exist, the others stay dark. A session keeps its key until it is gone. When all
keys are taken, a more urgent session replaces a finished or settled one.

Sessions are T3 threads from all projects, plus Claude Code sessions started in a terminal where T3's backend runs
(the same machine, or the same WSL distro), marked CLI. Terminal sessions cannot be opened from the deck and have no Failed state. Settled and snoozed
threads are marked as such; archived ones are hidden. With a WSL backend, Claude Code running natively on Windows is
not listed.

## Platforms

| T3 Code backend | Deck software | Status |
|---|---|---|
| Windows, in WSL | Elgato Stream Deck 7.3+ | Used by the author |
| Windows, native | Elgato Stream Deck 7.3+ | Untested |
| macOS 12+ | Elgato Stream Deck 7.3+ | Untested |
| Linux | OpenDeck | Untested |

Reports about the untested ones are welcome.

## Requirements

- T3 Code, and a Stream Deck with keys
- **WSL backend:** Node 22.13 or newer inside that distro, with Windows interop enabled (the default)
- **Windows native and macOS:** nothing else, Stream Deck brings its own Node
- **Linux:** Node 22.13 or newer as `node` on OpenDeck's `PATH`
- Optional: Claude Code next to T3's backend, for terminal sessions and live Claude usage

## Install

Run this where T3's backend runs: in a terminal of its WSL distro, or in a terminal on macOS or Linux. For a native
Windows backend use Git Bash.

```sh
git clone https://github.com/bremade/t3-agent-deck.git
cd t3-agent-deck
./install.sh
```

Then quit Stream Deck (tray or menu bar icon) or OpenDeck and start it again.

With a WSL backend, `install.sh` records your distro and Node path in `config.json`. Without that file the plugin
reads the machine Stream Deck runs on.

### Profile

On a 15-key MK.2, run `./install.sh` **a second time** after the restart and confirm the import of the pre-filled
**T3 Agent Deck** profile. Its main page:

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **Top** | Agent | Agent | Agent | Agent | Agent |
| **Middle** | Agent | Agent | Agent | Agent | New Thread |
| **Bottom** | Previous Page | Overview | Session | Weekly | Next Page |

The bottom row switches pages. There is an empty page on each side for your own keys, with only the key leading back.
Put **T3 Agent** keys on one page only: another page of them would repeat the same sessions.

On any other model, and in OpenDeck, drag the actions from the **T3 Agent Deck** category onto keys yourself. Each
**AI Usage** key has two settings: the AI tool and the limit (Session or Weekly).

An existing T3 Agent Deck profile is never overwritten. The profile was made on Windows; importing it on macOS is
untested.

### Update

```sh
git pull
./install.sh
```

Then restart Stream Deck. Also run `./install.sh` again after upgrading or moving Node.

### Uninstall

Quit Stream Deck, delete the `com.bremade.t3agentdeck.sdPlugin` folder, start it again and delete the **T3 Agent Deck**
profile. The folder is in:

- Windows: `%APPDATA%\Elgato\StreamDeck\Plugins\`
- macOS: `~/Library/Application Support/com.elgato.StreamDeck/Plugins/`
- Linux: `~/.config/opendeck/plugins/`

## How it works

`bin/plugin.js` runs in Stream Deck and starts `bin/bridge.js`, directly or in WSL through `wsl.exe`. The bridge sends
it one JSON line per change, built from the files listed below. Pressing an agent key opens
`t3code://threads/<environment>/<thread>`; on Windows `bin/focus.ps1` then brings the T3 window to the front.

## Privacy and security

There is no telemetry and the plugin has no server of its own.

| It reads (where the bridge runs, read only) | For |
|---|---|
| `~/.t3/userdata/statev2.sqlite`, `environment-id`, `server-runtime.json` | Threads, states, links to them |
| `~/.t3/caches/*.json` | Agent names, models, cached usage |
| `~/.claude/sessions/*.json` and the end of each session's transcript | Terminal sessions and their model |
| `~/.claude/.credentials.json` | Claude usage, see below |

`T3CODE_HOME` replaces `~/.t3` and `CLAUDE_CONFIG_DIR` replaces `~/.claude` if the bridge sees them. Neither Stream Deck
nor `wsl.exe` loads your shell profile, so setting them in `.bashrc` or `.zshrc` is not enough.

**Your Claude token.** If Claude Code is signed in, the bridge reads its OAuth access token and sends it to
`https://api.anthropic.com/api/oauth/usage`, and nowhere else, every 5 minutes. The token is not stored, logged or
refreshed by the plugin. This endpoint is undocumented, and Anthropic's terms may not allow other tools to use that
token. If you are not comfortable with that, remove the two `fetchClaudeUsage` lines at the end of `bin/bridge.js`
before installing; the gauges then show only what T3 caches.

**Key presses.** On Windows `focus.ps1` runs with `-ExecutionPolicy Bypass` and generates an Alt tap, so Windows lets
T3 take the foreground, and `Ctrl+Shift+O` for New Thread. On macOS New Thread uses `osascript` and needs
Accessibility permission for Stream Deck. Both send the shortcut only once T3 is confirmed to be in front.

## Limitations

- On macOS, Claude Code keeps its login in the Keychain, which the plugin does not read. The Claude gauges there show
  only what T3 caches.
- On Linux, New Thread shows an alert, and agent keys open threads only if `t3code://` links are registered.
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
| `install.sh` says it was installed for WSL | Run it inside that distro (`wsl -d <distro>`), not in Git Bash. |
| `Stream Deck plugin folder not found` | Install and start Stream Deck or OpenDeck once. |
| No T3 Agent Deck actions | Quit Stream Deck from the tray (closing the window is not enough) and start it. |
| Overview says Offline | Start T3 Code, and check that you installed where its backend runs. With WSL, run `./install.sh` again after a Node upgrade. |
| Agent keys stay dark | Dark means no session for that key. |
| A key switches the thread but T3 stays behind, or New Thread fails | `focus.log` in the installed plugin folder says why. |
| Gauge says `No data` or `… old` | Sign in to Claude Code next to T3's backend; after rate limiting the plugin waits before asking again. |

To see what the bridge reads, run `node com.bremade.t3agentdeck.sdPlugin/bin/bridge.js` where T3 runs (Ctrl+C stops it). The
output contains your project names, so redact it before pasting it into an issue.

## Development

```
com.bremade.t3agentdeck.sdPlugin/   the plugin: manifest, bin/, imgs/, ui/
profile/                          generator and the generated MK.2 profile
docs/                             generator for the picture of the keys
install.sh                        copies the plugin into Stream Deck
test.js                           tests
CHANGELOG.md                      changes per version
```

No dependencies and no build step. Edit, run `./install.sh`, restart Stream Deck.

```sh
node --test test.js
python3 profile/make_profile.py   # rebuild the profile
node docs/make_keys.js            # redraw the picture after changing render.js
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
