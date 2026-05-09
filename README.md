# AI Review Helper

AI Review Helper is a desktop tool for preparing focused LLM code-review prompts from Git diffs. The current primary app is a Tauri 2 desktop shell backed by shared Rust review logic, with the original VS Code extension kept in `apps/vscode-extension`.

## Desktop App

The desktop app can:

- open a Git repository with a native folder picker;
- compare `Target` and `Source` branches or selected commits;
- use pull-request style comparison or direct snapshot comparison;
- show changed files, project context files, token estimates, and Monaco diff/result views;
- keep project context reproducible against the selected Source revision;
- manage changed-file and project-tree ignore patterns;
- write a prompt draft, insert reusable snippets, and copy or save the generated final prompt.

## Install And Build

```bash
npm install
npm run compile
npm test
cargo test
npm run desktop:frontend:build
npm run desktop:build
```

The repository includes `package-lock.json`, `Cargo.lock`, and Tauri icon assets under `apps/desktop/src-tauri/icons/` so a clean checkout can reproduce dependency resolution and app bundling.

See `docs/distribution.md` for the internal macOS DMG flow, Git requirement, and signing/notarization notes. See `docs/release-checklist.md` for release smoke checks and `docs/architecture.md` for the monorepo layout.

## Development Commands

- `npm run compile` - compile the VS Code extension TypeScript output to `apps/vscode-extension/out/`.
- `npm test` - run the TypeScript/Mocha extension tests.
- `cargo test` - run Rust core, CLI, and Tauri backend tests.
- `npm run desktop:frontend:build` - type-check and build the React/Vite desktop frontend.
- `npm run desktop:build` - build the full Tauri desktop app bundle.
- `npm run smoke:desktop` - smoke-test desktop packaging by running the full Tauri build.

## Desktop Workflow

1. Run the desktop app and choose a Git repository.
2. Select `Target` and `Source` branches. Choose commits only when you need a fixed endpoint; concrete commits use direct snapshot comparison.
3. Use `Options` for comparison method, rename detection, and resolved revisions.
4. Select changed files and optional project context files.
5. Open files on demand in the inspector. Diff files support `Diff` and `Result`; project-only files open as read-only content.
6. Open `Prompt` to write the review instruction and optionally insert snippets.
7. Use `Copy Prompt` for normal prompts or `Save Prompt` for larger prompts.

## VS Code Extension

The VS Code extension remains available for the original in-editor flow:

- `apps/vscode-extension/src/extension.ts` is the activation entrypoint.
- `apps/vscode-extension/src/providers/` contains tree/webview providers.
- `apps/vscode-extension/src/services/` contains Git and prompt logic for the extension.

Manual extension testing still uses VS Code's Extension Development Host.

## Requirements

- Git available through `/usr/bin/git`, Homebrew Git, or `PATH`.
- Node.js and npm for frontend and extension development.
- Rust and Cargo for shared core, CLI, and Tauri builds.
