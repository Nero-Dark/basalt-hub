# Basalt Hub

[![Release](https://github.com/Nero-Dark/basalt-hub/actions/workflows/release.yml/badge.svg)](https://github.com/Nero-Dark/basalt-hub/actions/workflows/release.yml)
[![CI](https://github.com/Nero-Dark/basalt-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Nero-Dark/basalt-hub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/Nero-Dark/basalt-hub?display_name=tag&sort=semver)](https://github.com/Nero-Dark/basalt-hub/releases)
[![GitHub stars](https://img.shields.io/github/stars/Nero-Dark/basalt-hub?style=social)](https://github.com/Nero-Dark/basalt-hub/stargazers)
[![Русский](https://img.shields.io/badge/docs-Русский-lightgrey.svg)](README.ru.md)

**From install to chat in one app.** Basalt Hub is the desktop companion for [Basalt](https://github.com/jesdga95/basalt), the local LLM engine for NVIDIA Blackwell GPUs: one-click engine install, model downloads with fit checks for your hardware, server control, a native streaming chat with automatic context compaction, and copy-ready configs for Cline, Continue and Cursor — on Windows and Linux.

The goal is a frictionless experience for non-technical users: **download → click "Install" → pick a model → chat**. Everything else is handled by the app.

The app ships with a full **English / Russian / Spanish / Chinese** UI (English by default) — switch anytime from the sidebar or Settings.

## Screenshots

![Basalt Hub in action](assets/demo.gif)

| | |
|---|---|
| ![Setup](assets/screenshots/app-setup.png) | ![Models](assets/screenshots/app-models.png) |
| **One-click engine install** with GPU check and diagnostics | **Model catalog** with live Hugging Face listings and resumable downloads |
| ![Chat](assets/screenshots/app-chat.png) | ![Help](assets/screenshots/app-help.png) |
| **Streaming chat** with conversations, parameters and token stats | **Built-in help**: step-by-step guide right inside the app |

More: [server control](assets/screenshots/app-server.png) with the tuning wizard and LAN sharing, plus a built-in help tab (❓) explaining every step in plain language.

## Install

Grab the installer for your platform from the [releases page](https://github.com/Nero-Dark/basalt-hub/releases):

| Platform | File | Notes |
|---|---|---|
| Windows 10/11 x64 | `Basalt.Hub-<version>-win-x64-setup.exe` | NSIS installer |
| Linux x64 (Debian/Ubuntu) | `Basalt.Hub-<version>-linux-amd64.deb` | `sudo dpkg -i …`; an `.AppImage` is also available |

> Note: there are no macOS builds — the Basalt engine itself only runs on NVIDIA Blackwell GPUs (RTX 50 series), which no Mac has. On unsupported machines the app will install and run, but the built-in readiness check will report unsupported hardware.

> **Windows SmartScreen:** the installer is not code-signed (code signing costs money, and this is an independent open-source project), so on the first run Windows may say "Windows protected your PC". Click **More info → Run anyway** — this is normal for unsigned installers from small open-source projects, and the file only comes from this repository's releases.

### Linux

Prefer a single command? This installs the latest release — it picks the `.deb` when `apt`/`dpkg` is available and falls back to the AppImage otherwise. Re-run it anytime to update:

```bash
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
```

Pin a version or choose where the AppImage lands (`~/.local/bin` by default):

```bash
curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | HUB_VERSION=1.0.3 INSTALL_DIR=~/.local/bin sh
```

## Features

### Get started

- **Step-by-step setup wizard** — System → Engine → Readiness → Model: the setup page walks a first-time user through GPU check, folder choice, engine install and the readiness test, then points at the models. The installed engine version is compared against the latest Basalt release, and a one-click "Update engine" button appears when a new one exists — in Setup and, as a banner on the main screen, right after the app starts.
- **One-click engine install** — downloads the latest Basalt release from GitHub, unpacks it, installs [uv](https://docs.astral.sh/uv/) if missing, and creates the Python environment (`uv sync`). Includes an NVIDIA GPU check (nvidia-smi) and a built-in readiness check (engine, Python env, uv, GPU + driver R580+, cuBLAS 13, FFmpeg).

### Models

- **Model catalog** — 10 Basalt models (Qwen4-35B-A3B, Qwen3.8-Flash-Next, DeepSeek-V4.1-Flash, Gemma 4, and more) with live `.basalt` pack listings from Hugging Face (sizes, recommended pack). Every pack carries a **fit verdict for your machine** — fits VRAM / partly in RAM (MoE experts spill to RAM: works, slower) / too big — computed from your actual VRAM and system memory.
- **Downloads with progress** — speed, ETA, cancellation, and **resume after interruption** (Range requests, `.part` files). Free disk space is verified before a huge model starts downloading, and a desktop notification fires when it finishes.
- **Add a model to the server** — alias, KV cache (int8/fp16), max context, vision mode (off/dynamic/GPU 0/cpu); `basalt_config.json` is generated automatically.
- **FFmpeg auto-install for video** — when vision is enabled, the app checks for the FFmpeg shared libraries beside `basalt.exe` and downloads them from the [BtbN FFmpeg Builds](https://github.com/BtbN/FFmpeg-Builds) release if missing.

### Chat

- **Streaming responses** — streamed via the OpenAI-compatible API with **markdown rendering** (headings, lists, code blocks, tables), **syntax highlighting and copy buttons on code blocks**, and collapsible reasoning blocks.
- **Conversations** — persistent conversation list with **search, pinning, renaming and export (Markdown/JSON)**, **system prompts** — built-in per-conversation presets (programmer / translator / explain simply) plus your own saved presets with a 📋 manager in the composer, **edit & resend and regenerate** actions on messages, a **context-usage meter** (exact token counts reported by the engine, estimated until the first answer), parameters (temperature, max tokens, reasoning effort), and tokens/sec statistics.
- **Attachments** — images for vision-capable models plus text and PDF files (txt, md, csv, json, log, pdf) whose extracted text joins the conversation — up to 3 files, 50 MB each, very long ones trimmed. Attach with the 📎 button, clipboard paste or drag & drop. A desktop notification pings you when a long answer finishes while you were away.
- **Automatic context compaction** — when a conversation approaches the model's context limit, older messages are summarized by the model itself while the full history stays in the chat and on disk.

### Server

- **Full server control** — start/stop `basalt serve`, state indicator (starting → loading model → ready), live server log, autostart option, and a configurable limit on how many requests run **in parallel** (Settings → Server, the rest queue up engine-side).
- **Embedded web console** — the "Console" tab is the full Basalt dashboard: decode/prefill speeds, GPU stats and expert heatmap, right inside the app.
- **Benchmark** — one click (⚡ on the Server tab): time to first token and generation speed on your own hardware.
- **Tuning wizard** — two questions (use case, priority) → suggestions for KV cache, context size, vision mode and parallel requests, computed from your actual VRAM/RAM and each pack's size, with fit warnings; one click applies them and restarts the server.
- **LAN sharing** — with one toggle the engine listens on all interfaces, so a phone or another PC can connect too: the app generates an API key for it (the engine's "no api key, open to the network" warning included), shows the ready-to-copy addresses, embeds the key in the integration snippets automatically, and fills it into the embedded web console so it connects without asking.
- **Failures explained** — start failures are classified into friendly explanations (busy port, GPU/driver problem, missing model) with a button that takes you straight to the right page; a busy port is also caught before the engine even launches. If the engine crashes repeatedly, a watchdog retries it up to 3 times — after that a crash banner offers a one-click restart and a shortcut to the log instead of an endless restart loop.
- **Memory layout** — a card showing where the model really lives: VRAM used by the engine, GiB of MoE experts sitting in RAM, KV-cache quantization, with a spill warning.

### Integrations

- **Editor and client configs** — dedicated **Cline**, **Continue** and **Cursor** cards with verified setup steps and copy-ready configs, one-click "Apply to opencode config" (merges a `basalt` provider into `~/.config/opencode/opencode.json`), plus ready-to-copy snippets for SillyTavern, Open WebUI and any OpenAI-compatible client.

### Quality of life

- **Four-language UI** — English, Русский, Español, 中文; switcher in the sidebar, English by default. Release notes ship localized too.
- **One-click diagnostic report** — Help → Copy diagnostic report bundles app versions, OS, GPU, engine status, recent server logs and settings into a single text for bug reports; API keys stay masked and prompt contents never leave the machine.
- **App behaviour settings** — everything lives in Settings: start the server when the app opens, minimize to the system tray on window close (optional; the server keeps running in the background — the tray menu shows the server status and can start or stop it), and start the app at system startup.
- **Built-in update check** — on startup the app checks this repository's GitHub releases; when a newer version exists it offers an update: the installer is downloaded in-app, and "Install and restart" quits the app and opens the installer, so you finish the upgrade by clicking through its wizard. After the update, a "What's new" window shows the release notes. A manual "Check for updates" button lives in Settings.

## Requirements

- Windows 10 1903+ x64 / Linux x86-64 (or Arm64 machines such as DGX Spark / RTX Spark)
- NVIDIA Blackwell GPU (RTX 50 series, compute capability 12.x), driver R580 or newer
- On Windows: cuBLAS DLLs from CUDA 13 (`cublas64_13.dll`, `cublasLt64_13.dll`) — the built-in readiness check will tell you if they are missing
- Disk space for models: from ~14 GB (Gemma 12B) to several hundred GB (DeepSeek)

## Run from source

```bash
npm install
npm run dev     # development: Vite + Electron with hot reload
npm start       # production build and run
npm test        # unit tests (vitest, electron/lib logic)
npm run dist    # installer for the current OS (output in release/)
```

Want to contribute? See [CONTRIBUTING.md](CONTRIBUTING.md).

## Releases

Releases are built automatically by GitHub Actions on `v*` tags (`.github/workflows/release.yml`): a Windows / Linux matrix, with artifacts attached to the GitHub Release. Full version history: [CHANGELOG.md](CHANGELOG.md). To publish a version:

```bash
npm version 0.2.0            # or bump "version" in package.json manually
git commit -am "v0.2.0" && git tag v0.2.0
git push && git push --tags  # the workflow builds every artifact
```

## Architecture

```
electron/           # Electron main process
  main.ts           # window, IPC routing
  preload.ts        # bridge API for the renderer (contextBridge)
  lib/
    store.ts        # app settings (userData/settings.json)
    store-ipc.ts    # settings IPC handlers
    catalog.ts      # Basalt model catalog (HF repos, packs)
    engine.ts       # engine install, uv, GPU check
    checks.ts       # built-in readiness checks (driver, cuBLAS, FFmpeg)
    ffmpeg.ts       # FFmpeg detection and auto-download (BtbN builds)
    models.ts       # .basalt pack downloads (progress, resume)
    http.ts         # download helpers, byte/speed formatting
    server.ts       # basalt_config.json, server lifecycle, health polling
    bench.ts        # engine benchmark (first token, tok/s)
    chat.ts         # /v1/chat/completions streaming (SSE), one-shot completions
    conversations.ts# chat history storage
    files.ts        # attachments: text/PDF extraction
    diag.ts         # diagnostic report bundling
    integrations.ts # opencode config apply
    i18n.ts         # main-process localization strings
    icon.ts         # app icon
    updater.ts      # app self-update (GitHub releases)
  console-preload.ts# seeds the LAN API key into the embedded console page
src/                # renderer (React)
  pages/            # Setup / Models / Chat / Server / Console / Integrations / Settings / Help
```

## How it works

1. `engine:install` fetches `basalt-vX.Y.Z-<platform>` from the [Basalt GitHub releases](https://github.com/jesdga95/basalt/releases), unpacks it into the engine folder, installs uv (if missing) and runs `uv sync`.
2. Models are downloaded directly from Hugging Face (`https://huggingface.co/<repo>/resolve/main/<file>.basalt`) into the models folder.
3. "Add to server" adds the model to `activatedModels`; when the server starts, the app generates `basalt_config.json` (version 2) and launches `basalt serve --config`.
4. Readiness is determined by polling `http://127.0.0.1:<port>/health` (HTTP 503 = model is still loading).
5. Chat is a streaming request to `/v1/chat/completions` with SSE parsing; text and reasoning stream into the UI as separate IPC events.

## Legal

- **Basalt Hub is an independent project.** It is not affiliated with or endorsed by the authors of the [Basalt](https://github.com/jesdga95/basalt) engine. The name "Basalt" is used solely to describe compatibility; all trademarks, logos and brands belong to their respective owners.
- **The app does not bundle the engine or any models.** The engine is installed on the user's machine directly from the official Basalt releases; models come directly from Hugging Face. Users must comply with the Basalt license (MIT) and the licenses of the models they download (listed on their pages).
- **All data stays on the user's computer.** The app sends no requests or files to third parties.
- The software is provided "as is", without warranty of any kind (see [LICENSE](LICENSE)).

## Notes

- Basalt is a third-party project under its own license (MIT); this app is an independent shell, not affiliated with the engine's authors.
- App data (settings, conversations) is stored in `%APPDATA%/Basalt Hub` (Windows) / `~/.config/Basalt Hub` (Linux).