<p align="center">
  <img src="public/axis.png" width="80" height="80" alt="">
</p>
<h1 align="center">Orbit</h1>
<p align="center"><strong>A local workspace for your coding agents.</strong><br>
Open a project once. Keep its conversations, terminals, browser tabs and boards together.</p>
<p align="center">
  <a href="https://github.com/a7garden/orbit/releases/latest">Download for Windows</a> &nbsp;·&nbsp;
  <a href="#try-orbit">Try the demo</a> &nbsp;·&nbsp;
  <a href="#design-influences">Design influences</a> &nbsp;·&nbsp;
  <a href="README.ko.md">한국어 안내</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark.webp">
  <img src="docs/images/light.webp" width="100%" alt="Orbit chat in the Moonlight workspace, showing a chart of time spent on planning, development and testing, followed by a proposed research agent awaiting approval.">
</picture>

<p align="center"><sub>Moonlight, a sample game project. Captured in Orbit’s local preview with a simulated model. &nbsp; <a href="docs/images/light.webp">Light</a> · <a href="docs/images/dark.webp">Dark</a></sub></p>

## One folder, several conversations

Point Orbit at a folder you already use. Ask one agent to investigate a bug and another to plan the next release. Each conversation has its own history. Both see the same files: Orbit doesn’t move your project or create a Git worktree for each chat. Coordinate edits when agents work on the same files.

- **Switch between chat and terminal.** The built-in Orbit agent uses the same Pi session in both. Claude Code and Codex resume completed native chat sessions. In project terminals, fork a copy instead of editing the original session. Local unsent drafts and attachments are stored in browser IndexedDB and pruned on startup after seven days. See [host controls](docs/host.md) for per-tool prompts, browser profiles, project MCP access and opt-in file review.
- **Keep your place.** Settings, history, automations and usage open over the current workspace. Close the panel to return to the same conversation, terminal or browser tab.
- **Review work before it runs.** Give a recurring task to a bot, choose whether it needs approval, and review pending requests in the inbox.
- **Keep the result in the project.** Turn a checklist into a board, reopen a browser tab, or build a small [project app](docs/app-platform.md) from a [working example](examples/tally.orbit.json).

| [Project board](docs/images/board.webp) | [Approval inbox](docs/images/inbox.webp) |
| :--- | :--- |
| [![Moonlight tasks grouped into to do, in progress and done](docs/images/board.webp)](docs/images/board.webp) | [![A daily report waiting for approval in the inbox](docs/images/inbox.webp)](docs/images/inbox.webp) |
| [Usage by agent](docs/images/usage.webp) | [Appearance and accessibility](docs/images/appearance.webp) |
| [![Sample token usage by agent and account limits](docs/images/usage.webp)](docs/images/usage.webp) | [![Light and dark themes, zoom and sidebar preferences](docs/images/appearance.webp)](docs/images/appearance.webp) |

## Try Orbit

The preview uses a temporary database and a local test model. It doesn’t need a model account. The interface follows your system language. Choose **English**, **한국어**, **日本語**, **简体中文** or **繁體中文** during setup or under **Settings → General → Language**. Unsupported languages default to English. [Translation guide](docs/localization.md)

```sh
git clone https://github.com/a7garden/orbit.git
cd orbit
npm ci
npm run build
npm run preview -- --port 47822
```

Use **Node.js 26.15.x** and npm. Open [localhost on port 47822](http://127.0.0.1:47822/), choose **오빗** in the sidebar and send `이번 주 작업 시간을 차트로 보여줘`. The preview returns a sample chart. Stop it with **Ctrl+C** to discard the session. Browser tabs use a real Chrome installation, so keep personal accounts out of the demo.

### Use your own projects

| Platform | Start here |
| :--- | :--- |
| **Windows x64** | Get `Orbit-…-x64.exe` and `SHA256SUMS` from [Releases](https://github.com/a7garden/orbit/releases/latest). The installer includes Node and is currently unsigned. [Setup and updates](docs/windows.md) |
| **macOS · Apple silicon** | With Xcode installed, run `npm run build:mac` after the web build, then `npm start -- --pi --desktop`. [Mac setup](README.ko.md#소스에서-실행) |
| **Local web** | Run `npm start -- --pi` and open [127.0.0.1:47821](http://127.0.0.1:47821/). Use plain `npm start` to manage the workspace without running agents. |

For real conversations, configure [Pi](https://github.com/earendil-works/pi/tree/main/packages/coding-agent) or sign in to a supported CLI on the host. Chrome is optional for browser tabs; [Cua Driver](https://cua.ai/docs/cua-driver) is optional for native app control.

On a local-only Pi host, **Settings → Pi and models** offers device-code sign-in for ChatGPT (Codex) and GitHub Copilot. This changes the host’s shared Pi login, not an external CLI account.

> [!IMPORTANT]
> Orbit stores its database and sessions under `~/.orbit`. Local storage doesn’t make model requests offline: your chosen provider receives the content needed for each request. The project shell runs with your user permissions, independently of bot approvals. Use trusted folders and keep the local port off the public internet.

## Design influences

**[Orca](https://github.com/stablyai/orca) — the workspace.** The left rail, right-hand inspector and settings layout take cues from Orca. In Orbit, the folder stays fixed while you switch between agents and conversations. See the [sidebar](web/rail.css) and [settings](web/preferences.css) implementations.

**[Pi Roam](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/apps.md) — the distinction between an app and its work.** A board is a capability; *Moonlight’s release board* is a particular piece of work. That distinction lets a project have two boards with independent data. [How Orbit implements it](docs/project-apps.md#roam과의-차이).

**[Pi](https://github.com/earendil-works/pi) — the runtime.** Orbit uses Pi Durable for the built-in agent. The [host](server/durable.ts) keeps the session alive independently of the chat view. Agent marks in `public/agents` include [LobeHub icons](https://github.com/lobehub/lobe-icons) under their [MIT license](public/agents/LICENSE).

## Development

The detailed guides are in Korean: [User guide](README.ko.md) · [Architecture](docs/architecture.md) · [Host and backups](docs/host.md) · [Plugin SDK](docs/plugin-sdk.md) · [Agent adapters](docs/adapters.md).

```sh
npm run check   # generated plugin metadata, translations and TypeScript
npm test        # unit tests
npm run test:sdk # isolated agent sessions with a local model
```

For [bug reports](https://github.com/a7garden/orbit/issues), include your OS, Orbit version, how you started it and the smallest reproduction you can share. Remove private prompts, paths, tokens and session data first.
