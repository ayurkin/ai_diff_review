# Architecture

AI Review Helper is a monorepo with one shared Rust review core and two user-facing shells.

```text
apps/
  desktop/            Tauri 2 desktop app with React, shadcn, Tailwind, and Monaco
  vscode-extension/   Original VS Code extension package

crates/
  review-core/        Shared Git, diff, selection, token, prompt, and filtering logic
  review-cli/         CLI wrapper for review-core
```

## Desktop App

The desktop app owns the richer review workflow:

- repository restore and recent repositories;
- Target/Source branch and commit comparison;
- changed, project, and selected file trees;
- Monaco diff/result/content inspector;
- prompt draft, snippets, copy, and save flows;
- persisted desktop settings and workspace state.

Heavy Git work is implemented in Rust and exposed through Tauri commands. The React UI keeps Git content loading lazy and caches file diff/preview responses by diff key and path.

The Monaco inspector has one non-obvious implementation note: the left side of
Monaco's side-by-side diff enables its own glyph gutter internally. See
`docs/monaco-diff-gutter.md` before changing Monaco setup, diff options, or
editor gutter CSS.

## VS Code Extension

The VS Code extension remains a separate workspace package under `apps/vscode-extension`. Its `package.json` is still the extension manifest. Root scripts delegate extension compile and tests through npm workspaces:

```bash
npm run compile
npm test
```

## Shared Core

`review-core` is the authority for Git semantics:

- merge-base review comparison;
- exact endpoint comparison;
- changed file stats and token estimates;
- project tree from the selected Source revision;
- prompt context generation;
- ignore filtering and selection state.

Desktop and CLI behavior should use `review-core` contracts instead of reimplementing Git rules in TypeScript.
