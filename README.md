# AI Review Helper

AI Review Helper prepares focused LLM code-review prompts from Git diffs. It is
available in two forms:

- a Tauri 2 macOS desktop app in `apps/desktop`;
- a VS Code extension in `apps/vscode-extension`.

Both clients are kept in one monorepo and share the same project goal: choose a
Git comparison, select the files that matter, add review instructions, and copy
a review-ready prompt.

## What Is This?

The desktop app can:

- open a Git repository with a native folder picker;
- compare `Target` and `Source` branches or selected commits;
- use pull-request style comparison or direct snapshot comparison;
- show changed files, project context files, token estimates, and Monaco diff/result views;
- keep project context reproducible against the selected Source revision;
- manage changed-file and project-tree ignore patterns;
- write a prompt draft, insert reusable snippets, and copy it.

## Install The macOS Desktop App

For an internal/local install, build the DMG from source:

```bash
git clone <repo>
cd ai_diff_review
./scripts/macos/build-dmg.sh
open target/release/bundle/dmg
```

Install the generated DMG from:

```text
target/release/bundle/dmg/AI-Review-Helper_0.1.0_<arch>.dmg
```

The application inside the DMG is still named `AI Review Helper`.

If you download an unsigned DMG built by someone else, macOS may require
`System Settings -> Privacy & Security -> Open Anyway`. Building locally from
source is usually less noisy for internal testing.

## Run In Dev Mode

```bash
npm ci
npm run desktop:dev
```

or:

```bash
./scripts/macos/dev.sh
```

## Requirements

- Git available through `/usr/bin/git`, Homebrew Git, or `PATH`.
- Node.js 22 and npm for frontend and extension development.
- Rust and Cargo for shared core, CLI, and Tauri builds.

If Git is missing on macOS:

```bash
xcode-select --install
```

If Node.js or npm is missing, the simplest path is Homebrew:

```bash
brew install node@22
echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
node --version
npm --version
```

On Intel Macs, Homebrew is usually under `/usr/local`, so use
`/usr/local/opt/node@22/bin` instead of `/opt/homebrew/opt/node@22/bin`.

If Rust/Cargo is missing:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
rustup default stable
cargo --version
```

The repository includes `.nvmrc`, `rust-toolchain.toml`, `package-lock.json`,
`Cargo.lock`, and Tauri icon assets under `apps/desktop/src-tauri/icons/` so a
clean checkout can reproduce dependency resolution and app bundling.

See `docs/distribution.md` for the internal macOS DMG flow, Git requirement, and signing/notarization notes. See `docs/release-checklist.md` for release smoke checks and `docs/architecture.md` for the monorepo layout.

## Install The VS Code Extension

Build the extension package from source:

```bash
git clone <repo>
cd ai_diff_review
npm ci
npm run vscode:package
```

Install the generated VSIX:

```bash
code --install-extension output/vsix/ai-review-helper-0.0.9.vsix
```

The extension package is bundled with `esbuild`, so the VSIX contains the
compiled extension entrypoint and does not include `node_modules`.

## Development Commands

- `./scripts/macos/doctor.sh` - verify local macOS build prerequisites.
- `./scripts/macos/install-deps.sh` - verify prerequisites and install JS dependencies with `npm ci`.
- `./scripts/macos/build-dmg.sh` - install dependencies, run checks, and build the local DMG.
- `npm run compile` - type-check and bundle the VS Code extension to `apps/vscode-extension/out/extension.js`.
- `npm run vscode:package` - build `output/vsix/ai-review-helper-<version>.vsix`.
- `npm test` - run the TypeScript/Mocha extension tests.
- `cargo test` - run Rust core, CLI, and Tauri backend tests.
- `npm run desktop:frontend:build` - type-check and build the React/Vite desktop frontend.
- `npm run desktop:build` - build the full Tauri desktop app bundle.
- `npm run smoke:desktop` - smoke-test desktop packaging by running the full Tauri build.

## Build Details

### Desktop DMG

The recommended desktop build command is:

```bash
./scripts/macos/build-dmg.sh
```

That script verifies/install-checks local prerequisites, runs the project checks,
and then calls the Tauri build. The generated DMG is written to:

```text
target/release/bundle/dmg/
```

For faster iteration without producing a DMG:

```bash
npm run desktop:dev
```

### VS Code VSIX

The recommended extension build command is:

```bash
npm run vscode:package
```

The extension build first runs TypeScript type-checking, then bundles
`apps/vscode-extension/src/extension.ts` with `esbuild`. The VSIX is written to:

```text
output/vsix/
```

This build is intentionally independent from the desktop app. The extension uses
`--no-dependencies` during `vsce package` because runtime dependencies are
already bundled into `out/extension.js`; this prevents npm workspace dependency
layout from leaking desktop or monorepo files into the VSIX.

## Desktop Workflow

1. Run the desktop app and choose a Git repository.
2. Select `Target` and `Source` branches. Choose commits only when you need a fixed endpoint; concrete commits use direct snapshot comparison.
3. Use `Options` for comparison method, rename detection, and resolved revisions.
4. Select changed files and optional project context files.
5. Open files on demand in the inspector. Diff files support `Diff` and `Result`; project-only files open as read-only content.
6. Open `Prompt` to write the review instruction and optionally insert snippets.
7. Use `Copy Prompt` to copy the selected context and instruction.

## VS Code Extension

The VS Code extension remains available for the original in-editor flow:

- `apps/vscode-extension/src/extension.ts` is the activation entrypoint.
- `apps/vscode-extension/src/providers/` contains tree/webview providers.
- `apps/vscode-extension/src/services/` contains Git and prompt logic for the extension.

Manual extension testing can use VS Code's Extension Development Host, or the
packaged VSIX from `npm run vscode:package`.

## Known Limitations

- Current DMGs are unsigned unless you configure Apple Developer signing and notarization.
- Git must be installed on machines running the desktop app.
- Very large diffs can still require reducing selected files or using patch-only prompt mode.
