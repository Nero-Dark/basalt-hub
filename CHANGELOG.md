# Changelog

All notable changes to Basalt Hub are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Dates are the dates of the corresponding git tags.

## [1.3.4] - 2026-12-30

### Added

- System notification when a reply finishes while the chat is not on screen: another tab is active, the window is minimized or the app is unfocused. The notification carries the start of the answer; clicking it restores the window and navigates back to the chat. A reply stopped with the Stop button never notifies.

### Fixed

- Chat state survives tab switches: the chat page stays mounted (hidden) after the first visit instead of unmounting, so the open conversation, the unsent input and a reply that is still streaming are all kept. Streamed chunks keep recording while the chat is hidden, and the conversation persists when the reply finishes, even from another tab. Previously the request and the streaming answer vanished from the view while the engine kept generating.
- Auto-opening the first conversation no longer interrupts the conversation the user is in when the language is switched mid-session: the chat page's effect re-runs on a language change, and the auto-open now happens only when no conversation is open yet.

## [1.3.3] - 2026-12-28

### Added

- Per-model KV cache format lists: the KV selector in the model enable dialog now offers only the formats the model's architecture actually accepts (the engine knows fp16, fp8, int8, nvfp4, k8v4, k8v5, f32 and each model takes its own set), with default and experimental markers, in all four UI languages. Curated catalog models carry the engine's full declared list; models added from the docs feed use the feed's recommended formats; models with no known list fall back to the generic int8/fp8/fp16 set.
- The tuning wizard and quick setup clamp their int8/fp16 suggestions to the model's supported list, so they never write a format the engine would refuse at load (e.g. int8 on Hy4-flash).

## [1.3.2] - 2026-12-28

### Fixed

- opencode integration now writes the current V2 config schema: `providers.basalt` with `package`/`settings`/`headers`/`models` instead of the deprecated V1 `provider`/`npm`/`options` block, so integrated models actually show up in opencode.
- Apply is an idempotent merge: existing config keys, hand-added models and other providers are preserved; legacy V1 blocks are migrated in place; a config that does not parse is reported, never touched.
- The engine API key is sent via an `Authorization` header; a custom key already in the config is kept when LAN sharing is off, and the stale `settings.apiKey` left by older applies is dropped.
- The first apply picks `basalt/<model>` as the default model only when no default is set; the config snippet card shows the V2 schema.

## [1.0.0] - 2026-12-17

### Added

- One-click repair on the readiness check: the Python environment is repaired in-app (uv sync) with progress and cancel; FFmpeg installs in one click; driver/CUDA lines link to the right download pages.
- Tuning wizard on the Server tab: per-model KV quantization, context, parallelism and vision suggestions derived from VRAM/RAM, use case and priority. Apply saves the settings and restarts the engine; vision is only ever upgraded, never disabled.
- LAN bind indicator: the Server card shows the real bind address (0.0.0.0 vs 127.0.0.1) with a "shared on LAN" badge, LAN URLs, a tray tooltip and a copy-ready firewall rule.

### Security

- LAN exposure fails closed: when the API key file cannot be written, the engine stays loopback-only instead of binding 0.0.0.0 without a key.
- Settings IPC is whitelist-based: unknown keys (including prototype-pollution payloads) are dropped.

### Fixed

- Catalog model descriptions and context strings are localized in all four UI languages (they were Russian-only).
- Chat: no bogus "compacted into a summary" divider in conversations without compaction.
- Tuning: parallel-request tiers tolerate real nvidia-smi VRAM totals (a 16 GiB card reports 16303 MiB, not 16384).

## [0.9.0] - 2026-12-17

### Added

- Models tab: every model pack is compared against the machine's memory — fits in VRAM, partly in RAM (MoE experts fall back to RAM; works, but slower) or too big. The totals of VRAM + RAM are shown at the top.
- Server tab: new Memory layout card — VRAM used by the engine, GiB of MoE experts sitting in RAM, and KV-cache quantization, with a verdict and a spill warning.
- Help → Copy diagnostic report: one-click diagnostic report bundling app, OS, GPU, engine, server logs and settings into a single text for bug reports. API keys stay masked and prompt contents never leave the machine.
- Integrations tab: cards for Cline, Continue and Cursor — verified setup steps and copy-ready configs for the local OpenAI-compatible endpoint.

### Changed

- Chat: when a conversation approaches the model's context limit, older messages are automatically compacted into a summary. The full history stays in the chat and on disk — only what is sent to the model shrinks.

## [0.8.1] - 2026-12-17

### Added

- Benchmark: sustained soak test with a duration choice (30 s, 2 min default, or 5 min) under continuous load, GPU watch (temperature, peak power and throttling sampled every 2 seconds), live progress with a Stop button that keeps partial results, and a diverse long-form workload.
- What's New modal shows bundled localized release notes (EN/RU/ES/ZH) instantly and offline; GitHub release notes are fetched only as a fallback.

### Fixed

- Live metrics with engine 0.8.0: the engine now protects `/metrics` with the API key; the Hub sends the key, so the live metrics on the Server tab work again.
- Benchmark: test state is kept in the main process, so switching tabs no longer loses it.

## [0.8.0] - 2026-12-17

### Added

- Engine benchmark on the Server tab: time to first token and generation speed.
- What's New modal: shows release notes once after the app updates.
- Server control in the tray menu: status line and start/stop items.
- Spanish and Chinese translations for the renderer and main-process messages; the UI now has four languages (EN/RU/ES/ZH) with English fallback.

### Changed

- Chat: saved prompt presets; the context meter uses the engine's token usage.
- The LAN API key is auto-filled into the embedded console and generated at startup.

## [0.7.1] - 2026-12-16

### Added

- An API key is required when the server is shared on the LAN.

## [0.7.0] - 2026-12-16

### Added

- LAN exposure: serve the engine on the local network on request.
- Max-running setting: choose how many requests the engine runs in parallel.

## [0.6.3] - 2026-12-15

### Fixed

- Windows self-update: launch the installer via `shell.openPath` instead of a PowerShell helper.

## [0.6.2] - 2026-12-15

### Added

- Chat file attachments, done-notification and engine crash banner.

## [0.6.1] - 2026-12-15

### Changed

- Reworked the Windows self-update around a pure PowerShell helper: the app waits for its own exit, then opens the installer. Dropped the silent-uninstall step that hung; the per-user NSIS installer overwrites the same directory and registry key.
- The update log now lives in the app data dir (persistent, survives temp cleanup); a confirm dialog explains what to expect before the app quits; parameters pass via env JSON.

## [0.6.0] - 2026-12-15

### Added

- Per-message copy button in chat.
- Server watchdog: auto-restart up to 3 times after an unexpected engine exit.
- Save-server-log button.
- Live engine metrics in the sidebar: decode speed, VRAM, GPU load and temperature sampled from `/metrics`.
- LLM-generated conversation titles after the first exchange.
- Windowed rendering of long conversations (show N older messages).
- Model download integrity check: a size mismatch removes the broken file.

### Changed

- The Setup nav item is hidden once the engine is installed and the system is suitable (GPU ok); a first launch with everything ready lands on Models instead of the wizard; the engine state is re-checked after settings changes.

## [0.5.2] - 2026-12-15

### Fixed

- Self-update: keep the `/currentuser` flag from the registry `UninstallString` (the per-user uninstaller hung without it), call the uninstaller via `call` so a batch-in-batch cannot swallow control, wait for the app PID instead of a fixed delay, guard against double install, write `update.log`, and spawn the helper without `DETACHED_PROCESS` (it made cmd.exe show a console window despite `windowsHide`).

## [0.5.1] - 2026-12-15

### Changed

- Moved the server autostart toggle from the Server page to Settings.
- Minimize-to-tray is now an optional setting (the tray is created/destroyed live; closing the window quits when disabled).

## [0.5.0] - 2026-12-15

### Added

- One-click self-update: stop the engine, uninstall the old version via registry lookup, run the installer, relaunch the app; stale installers are cleaned up on startup; the settings page runs the full flow.
- Code-block highlighting and copy buttons; regenerate and edit messages.
- System prompt with presets.
- Conversation search, pin, rename and export (markdown/JSON).
- Context usage meter.
- Step-by-step setup wizard and engine update check.
- Friendly server error diagnostics and port pre-check.
- Disk space check and completion notification for downloads.
- System tray, minimize-on-close and autostart at login.
- Generated app icon.

## [0.4.1] - 2026-12-15

### Added

- Chat renders markdown (marked + dompurify); clipboard paste and drag & drop for image attachments.

## [0.4.0] - 2026-12-15

### Added

- Embedded Basalt web console: new Console tab with an iframe (reload and open-external buttons), placeholder when the server is stopped.
- Chat image attachments (OpenAI vision parts).

### Changed

- The Console nav item is hidden while the server is stopped or in error.
- Dropped macOS from the build matrix and releases: the engine needs a Blackwell GPU, which no Mac has.

## [0.3.2] - 2026-12-15

### Added

- Built-in update check: startup GitHub releases check, in-app update banner (download installer + install), and a manual check in Settings.

## [0.3.1] - 2026-12-15

### Changed

- Replaced the nonexistent `basalt doctor` with built-in readiness checks.

### Added

- Per-model vision setting.
- FFmpeg detection and auto-download for video.

## [0.3.0] - 2026-12-15

### Changed

- Basalt-inspired theme: ember accent, basalt surfaces, Geist type; new screenshots.

## [0.2.0] - 2026-12-15

### Added

- Integrations page: opencode one-click apply, snippets for Continue, Cline, SillyTavern and Open WebUI.
- EN/RU i18n with a language switcher (English as default).
- Help page with in-app instructions.

## [0.1.0] - 2026-12-15

### Added

- First release: desktop app for the Basalt local LLM engine (Windows, macOS, Linux).
