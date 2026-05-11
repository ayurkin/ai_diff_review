# Monaco Diff Gutter Fix

This note documents a desktop UI regression where the left side of the Monaco
side-by-side diff showed a wider line-number gutter than the right side and the
`Result` editor.

## Problem

The desktop inspector uses Monaco `DiffEditor` for changed files and Monaco
`Editor` for `Result`/content views. We wanted all three editor surfaces to have
the same gutter geometry:

- same left inset from editor edge to line-number text;
- same gap from line-number text to code;
- no extra glyph gutter in the left/original diff pane;
- no Monaco lightbulb or `Copy changed lines` affordance.

Setting normal editor options was not enough:

```ts
glyphMargin: false
lineDecorationsWidth: 6
lineNumbersMinChars: 3
```

Monaco internally overrides the left/original side of side-by-side diffs. In
`DiffEditorEditors._adjustOptionsForLeftHandSide`, Monaco sets:

```ts
result.glyphMargin = this._options.renderSideBySide.get();
```

So when `renderSideBySide` is true, the original editor gets a glyph margin even
if the public options say `glyphMargin: false`. Reapplying
`original.updateOptions({ glyphMargin: false })` after mount was unreliable
because Monaco can recreate or reapply the left-hand options after diff/model
updates and layout changes.

## Failed Approaches

- Reapplying `glyphMargin: false` on every layout/update caused visible flicker
  and still fought Monaco's own option flow.
- CSS-shifting `.original-in-monaco-diff-editor .margin` and `.lines-content`
  made the visual layers diverge from Monaco layout/hit testing, and the real
  Tauri app still showed unequal spacing even when a simplified fixture looked
  correct.

## Current Fix

The durable fix patches the Monaco internal left-hand diff option adjuster once
during desktop Monaco setup:

- `apps/desktop/src/components/monaco/setupMonaco.ts` imports
  `DiffEditorEditors`;
- `patchDiffOriginalGutter()` wraps `_adjustOptionsForLeftHandSide`;
- the wrapper delegates to Monaco, then forces `options.glyphMargin = false`;
- `apps/desktop/src/types/monaco-internals.d.ts` declares the internal module.

This moves the fix to the point where Monaco creates/rebuilds the original
editor options, instead of correcting the DOM after Monaco has already laid out
the editor.

`apps/desktop/src/components/monaco/editorChrome.ts` still keeps a short
post-mount/update/resize normalization pass. That pass is a guard for normal
editor chrome options, not the primary fix for the original diff gutter.

## Guardrails

When changing Monaco versions or refactoring the inspector:

1. Keep `renderSideBySideInlineBreakpoint: 0` and
   `useInlineViewWhenSpaceIsLimited: false` so Monaco does not silently switch
   to inline diff mode.
2. Keep `renderGutterMenu: false`, `renderMarginRevertIcon: false`,
   `renderIndicators: false`, and `lightbulb: { enabled: "off" }`.
3. Do not reintroduce CSS transforms for Monaco `.margin` or `.lines-content`.
   They can hide the symptom while leaving real layout geometry wrong.
4. Recheck the internal patch after every Monaco upgrade. If
   `_adjustOptionsForLeftHandSide` changes or disappears, update the patch and
   the local type declaration together.

## Verification

Use rendered verification, not only TypeScript/build checks. The important
measurements are:

- `diff.getOriginalEditor().getLayoutInfo().glyphMarginWidth === 0`;
- `diff.getModifiedEditor().getLayoutInfo().glyphMarginWidth === 0`;
- `resultEditor.getLayoutInfo().glyphMarginWidth === 0`;
- line-number text left offset matches across original, modified, and result
  within about `1px`;
- line-number-to-code gap matches across all three surfaces within about `1px`;
- `.lightbulb-glyph` and `.inline-deleted-margin-view-zone` are absent or
  hidden.

The checked geometry after the fix was:

```text
diff-original  glyphMarginWidth=0  contentLeft=46  number-to-code gap=6px
diff-modified  glyphMarginWidth=0  contentLeft=46  number-to-code gap=6px
result         glyphMarginWidth=0  contentLeft=46  number-to-code gap=6px
```

Also verify manually in the Tauri app with a real side-by-side diff, because a
simplified browser fixture can miss WebView-specific rendering differences.
