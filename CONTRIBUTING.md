# Contributing to Basalt Hub

Thanks for your interest in contributing! Basalt Hub is a desktop app (Electron + React + TypeScript) for the [Basalt](https://github.com/jesdga95/basalt) local LLM engine, and contributions of all kinds are welcome — bug fixes, features, translations and documentation.

## Ground rule: no bundled engine or models

The app **never bundles the Basalt engine or any models**. The engine is downloaded from the official Basalt GitHub releases, and models come directly from Hugging Face, both at runtime on the user's machine. Please make sure any change you propose preserves this: no vendored engine binaries, no model weights or pack files in the repo or in the packaged app.

## Development setup

Requirements: [Node.js](https://nodejs.org/) 22 and npm.

```bash
npm install       # install dependencies
npm run dev       # development: Vite + Electron with hot reload
npm start         # production build and run locally
npm test          # unit tests (vitest) for the electron/lib logic
npm run dist      # build the installer for the current OS (output in release/)
```

Use `npm run dev` for day-to-day work — it gives you hot reload for the renderer. Run `npm start` before opening a PR to make sure everything works in a production build too.

## Project layout

```
electron/           # Electron main process
  main.ts           # window, IPC routing
  preload.ts        # bridge API for the renderer (contextBridge)
  lib/              # settings store, model catalog, engine install,
                    # readiness checks, FFmpeg, downloads, server,
                    # benchmark, chat streaming, conversation storage
src/                # renderer (React)
  i18n.tsx          # all user-visible strings (EN / RU / ES / ZH)
  pages/            # Setup / Models / Chat / Server / Console / Integrations / Settings / Help
```

Renderer code lives in `src/`, anything that touches the OS, the filesystem, the engine or the network lives in `electron/` and is exposed to the renderer through the preload bridge.

## Code expectations

- **Match the existing patterns.** The codebase is TypeScript + React with plain function components; look at a neighboring page or module and follow its style rather than introducing new abstractions.
- **All user-visible strings must be translated.** Every string a user can see has to be added to `src/i18n.tsx` in **all four languages**: English, Russian, Spanish and Chinese. Each key maps to a 4-tuple in `[en, ru, es, zh]` order. Never hardcode UI text in a component.
- **Test before you PR.** Keep `npm test` green, and run `npm run dev` to exercise the change end to end (setup flow, model pages, chat, server tab, settings). A PR that was never launched is very likely to be rejected.
- **Keep the app's data-local promise.** The app sends no user data to third parties and never leaks prompt contents; don't add telemetry or external calls without an explicit discussion in the issue first.

## Reporting bugs

Open an issue using the **Bug report** form. The single most useful thing you can attach is the built-in diagnostic report:

> **Help → Copy diagnostic report**

It bundles app versions, OS, GPU info, engine status, recent server logs and settings into one text. API keys are masked automatically and prompt contents never leave your machine, so it is safe to paste into a public issue.

## Suggesting features

Open an issue with the **Feature request** form. Describe the problem you hit first, then your proposed solution — this helps keep the app's goal intact: a frictionless experience for non-technical users.

## Pull request process

- **One topic per PR.** A bug fix is a bug fix, a refactor is a refactor; don't mix them.
- **Write a clear description.** What changed, why, and how to test it. Link the related issue.
- **Attach screenshots for UI changes** — a before/after pair or a short screen recording goes a long way.
- Fill in the PR template checklist; it exists to catch the things reviewers would otherwise have to ask about.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE) that covers this project.
