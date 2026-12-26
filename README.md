<p align="center">
  <img src="public/axis.png" width="76" height="76" alt="">
</p>
<h1 align="center">Orbit</h1>
<p align="center"><strong>An open-source local workspace for Pi, Claude Code and Codex.</strong><br>
Keep agent conversations, terminals, browser tabs and task boards alongside the project they belong to.</p>
<p align="center">
  <a href="https://github.com/a7garden/orbit/releases/latest">Download for Windows and macOS</a> ·
  <a href="#try-the-demo">Try the demo</a> ·
  <a href="#run-from-source">Run from source</a> ·
  <a href="#how-orbit-works">How it works</a> ·
  <a href="docs/product-1.0.ko.md">1.0 product criteria (Korean)</a> ·
  <a href="README.ko.md">한국어</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/dark.webp">
  <img src="docs/images/en/light.webp" width="100%" alt="Orbit shows a chart of time spent on Moonlight and a proposed playtest analyst bot. You can edit the role, create the bot or reject the proposal.">
</picture>

<p align="center"><sub>Moonlight, a sample game project. Screenshots use the local preview with English sample data and simulated replies. <a href="docs/images/en/light.webp">Light</a> · <a href="docs/images/en/dark.webp">Dark</a></sub></p>

## Start here

| If you want to… | Start with… |
| --- | --- |
| Explore Orbit without a model account | [Local demo](#try-the-demo) with a temporary workspace |
| Install the desktop app on Windows x64 | [Latest installer](https://github.com/a7garden/orbit/releases/latest) with Node.js included |
| Use the desktop app on an Apple silicon Mac | [Download the DMG or build from source](#macos) |
| Work in your browser | [Run the local host](#local-web) and open `127.0.0.1:47821` |

Orbit follows your system language. Choose **English, Korean, Japanese, Simplified Chinese or Traditional Chinese** during setup or in **Settings → General → Language**. The choice is local to this device. Changing it reloads the window and leaves your conversations and files as written. Unsupported languages fall back to English.

### Try the demo

With Git, Node.js 26.15.x and npm installed, run:

```sh
git clone https://github.com/a7garden/orbit.git
cd orbit
npm ci
npm run build
npm run preview -- --port 47822
```

Open [127.0.0.1:47822](http://127.0.0.1:47822/). Start in **Inbox** to inspect a scheduled report before it runs. Then open **Moonlight** in the sidebar to explore the project, or select **Orbit** and send a message to the local test model.

The demo uses scripted replies, not a live provider. Some sample names and replies are in Korean. Press **Ctrl+C** to stop the host and discard the temporary workspace. Browser tabs still use a real Chrome installation, so use test accounts only.

### iPhone and iPad

The iPhone and iPad app connects to Orbit running on your computer. Only the offline demo works without a host.

[Build the native iOS companion](docs/mobile.md) with XcodeGen and `npm run build:ios`. Pair it from the host’s local **Settings → Connections & devices** using Tailscale HTTPS. Read and send messages, review eligible approvals, and follow work without opening the desktop interface. Push notifications require a signed app and an optional APNs provider on your host.

### Windows

1. Download `Orbit-<version>-x64.exe` and `SHA256SUMS` from the [same release](https://github.com/a7garden/orbit/releases/latest). The installer is **not code-signed**. In the download folder, run `Get-FileHash .\Orbit-*-x64.exe -Algorithm SHA256` in PowerShell. Compare the hash for the installer you downloaded with the published checksum.
2. Install Orbit and open it from the Start menu. Configure your agent on this machine before sending real requests.
3. Closing the window leaves Orbit running in the tray. Use the tray menu to enable startup at login, check for updates or quit. Orbit checks GitHub at startup and every six hours. When notified, download and run the new installer.

## Run from source

Follow the demo commands through `npm run build`. If the demo is running, stop it before starting a persistent workspace.

### macOS

For macOS 26 or later on Apple silicon, download `Orbit-<version>-macOS-arm64.dmg` and `SHA256SUMS` from the [same release](https://github.com/a7garden/orbit/releases/latest). Compare `shasum -a 256 Orbit-*-macOS-arm64.dmg` with the DMG entry. Open the disk image, drag `orbit.app` to Applications, then eject the image and launch Orbit from Applications. Starting with 0.6.11, the macOS app is signed with Developer ID and notarized by Apple.

To build with Xcode after the source setup above:

```sh
npm run build:mac
npm start -- --pi --desktop
```

### Local web

```sh
npm start -- --pi
```

Open [127.0.0.1:47821](http://127.0.0.1:47821/). To organize projects, bots and schedules without running agents, use `npm start` instead.

### Connect an agent

Orbit uses [Pi Durable](https://github.com/earendil-works/pi) for its built-in agent. On a local-only Pi host, open **Settings → Pi and models** to sign in with ChatGPT (Codex) or GitHub Copilot using a device code. This updates the host’s shared Pi login. If you choose Claude Code or Codex as an external CLI, install and sign in to that CLI separately on the host.

Chrome is optional for browser tabs. [Cua Driver](https://cua.ai/docs/cua-driver) is optional for controlling desktop apps.

> [!IMPORTANT]
> Orbit keeps the workspace database and sessions under `~/.orbit` on the host. Unsent drafts and attachments are stored in the browser’s IndexedDB and pruned on startup after seven days. Your model provider still receives the content needed to answer requests. Project shells run with your user permissions, independently of bot approvals. Only open trusted folders and keep the local port off the public internet.

## How Orbit works

### One folder, separate conversations

Connect a folder you already use. Ask one agent to trace a bug and another to review the release checklist. Each chat keeps its own history, but both agents see the **same files**. Orbit does not create a Git worktree per chat. Coordinate edits or use separate checkouts for parallel changes.

The built-in agent shares its Pi session between chat and terminal. Claude Code and Codex can resume completed native chat sessions. In a project terminal, you can branch from a copy of the last completed chat without changing the original conversation. The files are still shared.

### While a reply is in progress

**Open chats** groups approvals and questions ahead of running work. The **status capsule** above the composer shows elapsed time and opens upward for questions and approvals. Click the capsule or press Esc to collapse it without responding. Select the queue or task count to edit queued text or inspect progress. Sending normally keeps the message in order. On an eligible local Pi Durable run, **Steer now** submits text to that run instead. It does not interrupt an active tool. If the first reply finished before the instruction took effect, expand **Reply before the instruction** to read it. If delivery is unconfirmed, inspect the run before resending.

In a project chat, type `@` to reference a path without attaching file contents. Select a suggestion with Tab or Enter, or press Esc to keep the literal text. You can also quote a selection or a change, mark up an image, or add an element selector from a browser you control. These actions edit the draft, not the conversation. Dictation requires on-device recognition for the current language.

### Compare designs in a reply

Ask for an [interactive reply](docs/interactive-replies.md) to compare mockups and images on desktop or iOS. In the local preview, send **Preview design options**. Switch scenes, open a larger view and choose **Add to draft** to append a selection to the current conversation. Nothing is sent until you send the message.

### Review work before it runs

Give a bot a recurring task and require approval. The inbox shows the request, who will run it and where the work will happen. Approve it, reject it or leave it for later. For finer control, the built-in Pi agent can ask before each coding or project-page tool call.

[![The inbox shows a daily studio report awaiting approval, its instructions and working folder, and buttons to reject or approve the run.](docs/images/en/inbox.webp)](docs/images/en/inbox.webp)

### Keep results with the project

Use a task board for a release, then create another for the next milestone. Each board has its own data. A [project app](docs/app-platform.md) can also give the team a purpose-built tool, such as this [counter example](examples/tally.orbit.json).

Open usage or preferences without losing your place. Close the panel to return to the conversation, terminal or browser tab you were using.

| [Usage by model](docs/images/en/models.webp) | [Appearance and accessibility](docs/images/en/appearance.webp) |
| --- | --- |
| [![Token counts grouped by model and an example account limit.](docs/images/en/models.webp)](docs/images/en/models.webp) | [![Appearance settings for themes, zoom, contrast and reduced motion.](docs/images/en/appearance.webp)](docs/images/en/appearance.webp) |

## Development

```sh
npm run plugins:list # Inspect built-in plugins, dependencies and slots
npm run check       # Check plugin metadata, translations and TypeScript
npm test            # Run the test suite
npm run test:sdk    # Exercise isolated agent sessions with a local model
```

- **Translations:** See the [localization guide](docs/localization.md) for catalog checks and how to propose a correction.
- **Bug reports:** [Open an issue](https://github.com/a7garden/orbit/issues) with your OS, Orbit version, launch command and a minimal example. Remove private prompts, paths, credentials and session data.
- **Detailed guides in Korean:** [User guide](README.ko.md) · [Architecture](docs/architecture.md) · [Chat UX and terminology](docs/chat-ux.md) · [Host, permissions and backups](docs/host.md) · [Windows](docs/windows.md) · [Plugin SDK](docs/plugin-sdk.md) · [Agent adapters](docs/adapters.md)

## Design influences

- **[Orca](https://github.com/stablyai/orca)** inspired Orbit’s [left sidebar](web/rail.css), right-hand inspector and [settings layout](web/preferences.css).
- **[Pi Roam](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/apps.md)** inspired the distinction between a reusable app and the work it contains. A board is an app; Moonlight’s release board is one instance. [Design notes](docs/project-apps.md#roam과의-차이)
- **[Pi](https://github.com/earendil-works/pi)** powers the built-in agent. The [Durable host](server/durable.ts) maintains the session independently of the chat view.

## License

Orbit is available under the [MIT License](LICENSE). Third-party components and assets retain their own licenses.

Agent marks in `public/agents` include [LobeHub icons](https://github.com/lobehub/lobe-icons) under their [MIT license](public/agents/LICENSE).
