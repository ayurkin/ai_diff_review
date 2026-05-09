# Desktop Distribution

This document describes the current internal macOS distribution flow for AI Review Helper.

## Internal Alpha DMG

Build the unsigned internal DMG from the repository root:

```bash
npm ci
npm run check
npm run desktop:build
```

The build writes:

```text
target/release/bundle/macos/AI Review Helper.app
target/release/bundle/dmg/AI Review Helper_0.1.0_aarch64.dmg
```

The current DMG is intended for internal testing. Because it is not signed and notarized, macOS Gatekeeper may require opening it through `System Settings -> Privacy & Security -> Open Anyway`.

## Git Requirement

Users do not need Node, npm, Rust, Cargo, or Tauri to run the built app. They do need Git because the backend shells out to Git for repository operations.

The Rust core resolves Git from these candidates:

```text
/usr/bin/git
/opt/homebrew/bin/git
/usr/local/bin/git
git
```

On macOS, `/usr/bin/git` is usually provided by Xcode Command Line Tools. If Git is missing, install it with:

```bash
xcode-select --install
```

## CPU Architecture

The current local artifact is:

```text
AI Review Helper_0.1.0_aarch64.dmg
```

This targets Apple Silicon Macs. For Intel Macs, build an x64 artifact on an Intel runner or add a separate CI job targeting x86_64 macOS. Universal packaging can be added later once both architectures are part of the release flow.

## Signed And Notarized Beta

For broader internal beta distribution, add Apple Developer ID signing and notarization through CI secrets:

```text
APPLE_CERTIFICATE
APPLE_CERTIFICATE_PASSWORD
APPLE_ID
APPLE_PASSWORD
APPLE_TEAM_ID
```

Then configure Tauri signing/notarization for the macOS bundle and DMG. Keep unsigned local builds available for development, but release artifacts should be signed and notarized before sharing outside a small trusted group.

## Release Checklist

1. Run `npm ci`.
2. Run `npm run check`.
3. Run `npm run desktop:build`.
4. Confirm the DMG exists under `target/release/bundle/dmg/`.
5. Install the DMG on a clean Mac user profile.
6. Open a repository from the GUI, verify Git is found, and compare two branches.
7. Verify file selection, prompt editing, `Copy Prompt`, and `Save Prompt`.
8. For beta releases, verify code signing and notarization before publishing.
