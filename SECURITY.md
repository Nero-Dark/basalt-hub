# Security Policy

## Supported versions

Only the **latest released version** of Basalt Hub receives security fixes. Please make sure you are on the newest release before reporting — the issue may already be fixed.

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Use GitHub's private vulnerability reporting for this repository instead:

1. Go to the [Security tab](https://github.com/Nero-Dark/basalt-hub/security) of this repo.
2. Click **"Report a vulnerability"** to open a private draft advisory that only maintainers can see.

If that option is not available, contact the maintainer listed in `package.json` privately instead of filing a public issue.

## What to include

To help us triage quickly, please include:

- A description of the vulnerability and its potential impact.
- Steps to reproduce, ideally with a minimal proof of concept.
- The affected version(s) of Basalt Hub, and — if relevant — the Basalt engine version and OS/GPU setup.
- Any suggested fix, if you have one.

Note: the app itself never bundles the engine or models and stores all data locally, so issues involving the Basalt engine itself or the models you download should be reported to their respective upstream projects.

## LAN sharing security model

The "LAN sharing" toggle (Server tab) makes the engine listen on all network interfaces so other devices can reach it. It is **off by default**, and when it is on:

- The engine requires an API key for `/v1/*` (generated with a CSPRNG, 24 random bytes). The key is handed to the engine through a file, never a command-line argument, so it does not appear in the process list.
- The app **fails closed**: if the key file cannot be written, the engine starts loopback-only (127.0.0.1) instead of binding 0.0.0.0 without a key. The Server tab shows the actual bind address (`0.0.0.0` vs `127.0.0.1`) and a "shared on LAN" badge while the server runs.
- Toggling LAN off deletes the key file and the next start binds loopback only. The key can be rotated at any time ("New key"); the old key stops working immediately.
- Traffic on the LAN is plain HTTP — the engine has no TLS option. Use LAN sharing only on networks you trust.

If you find a way to reach the API without the key while LAN sharing is on, or to bypass the fail-closed behavior, please report it privately as described above.

## Response expectation

This is a small open-source project maintained in spare time. We aim to acknowledge a report within a few days and will keep you updated on progress. Please give us a reasonable chance to ship a fix before any public disclosure.
