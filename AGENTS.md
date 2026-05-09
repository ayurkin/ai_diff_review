# Repository Guidelines

## Project Structure & Module Organization
- `apps/desktop/` contains the Tauri desktop app (`src/` React UI and `src-tauri/` backend shell).
- `apps/vscode-extension/src/extension.ts` is the VS Code activation entry point that wires Git access, prompt generation, and the tree/webview providers.
- `apps/vscode-extension/src/providers/` contains UI-facing pieces (`treeViewProvider`, `projectTreeProvider`, `configViewProvider`, `gitContentProvider`) that render changed/context files and serve diffs.
- `apps/vscode-extension/src/services/` holds extension logic (`gitService`, `promptGenerator`) and `apps/vscode-extension/src/utils/` hosts helpers like glob filtering; shared extension contracts live in `apps/vscode-extension/src/types.ts`.
- Rust shared logic lives in `crates/review-core/`; the CLI lives in `crates/review-cli/`.
- Extension tests currently live in `apps/vscode-extension/src/services/gitService.test.ts`. Extension build output is emitted to `apps/vscode-extension/out/` via `apps/vscode-extension/tsconfig.json` and should remain generated artifacts.

## Build, Test, and Development Commands
- `npm install` — installs TypeScript, Mocha, and VS Code typings.
- `npm run compile` — compiles `apps/vscode-extension/src` to `apps/vscode-extension/out/`; the extension `main` points to `out/extension.js`, so this is required before packaging/running in production.
- `npm test` — runs the TypeScript unit suite against a temporary Git repo (Git CLI must be available).
- `npm run lint` — runs desktop lint/typecheck plus Rust `fmt`/`clippy`.
- `cargo test --workspace` — runs Rust core, CLI, and Tauri backend tests.
- `npm run desktop:frontend:build` — type-checks and builds the React/Vite desktop frontend.
- `npm run desktop:build` — builds the full Tauri desktop app bundle.
- For manual checks, open the repo in VS Code and start the “Extension Development Host” (Run → Start Debugging) to exercise the `AI Review` views.

## Coding Style & Naming Conventions
- TypeScript with `strict` mode; avoid `any`, favor explicit return types, and keep async/await for Git I/O.
- Indentation uses four spaces; keep existing brace style and named imports.
- File names follow camelCase with role suffixes (e.g., `gitService.ts`, `projectTreeProvider.ts`); use PascalCase for classes and types, camelCase for functions/variables.
- Prefer small, testable functions in `services/`; UI components in `providers/` should stay thin and delegate logic.

## Testing Guidelines
- Tests use Mocha with Node’s `assert` and spin up throwaway Git repos under `.test-tmp-*`; ensure cleanup if you add new fixtures.
- Name specs `*.test.ts` beside the code they cover and keep them isolated (no reliance on global Git state).
- Extend coverage for new Git edge cases (rename detection, ignored patterns) and for prompt assembly paths when modifying `promptGenerator`.

## Commit & Pull Request Guidelines
- Match the existing history: short, imperative messages in lower case (e.g., `add config view`, `fix git diff`).
- In PRs, include a concise summary, the manual/automated checks run (build, tests, debug host), and screenshots or GIFs for UI or tree changes.
- Link issues if present and call out any impacts to VS Code settings (e.g., `aiReview.ignorePatterns`, `aiReview.diffIgnorePatterns` defaults) or to Git requirements.
