# Release Checklist

Use this checklist before handing a desktop build to another Mac user.

## Local Verification

```bash
npm ci
npm run check
npm run desktop:build
```

Expected artifacts:

```text
target/release/bundle/macos/AI Review Helper.app
target/release/bundle/dmg/AI Review Helper_0.1.0_aarch64.dmg
```

## Smoke Test

1. Install the DMG on a clean Mac user profile.
2. Launch `AI Review Helper.app`.
3. Open a real Git repository through `Choose Repository...`.
4. Verify branch and commit selectors load.
5. Compare Target and Source with both comparison modes.
6. Open a changed file in `Diff` and `Result`.
7. Open a project-only file in read-only content view.
8. Select and deselect files and folders.
9. Edit the prompt draft, then run `Copy Prompt`.
10. Run `Save Prompt` and inspect the saved file.
11. Reopen the app and verify recent repo and workspace restore.

## Beta Release Gate

Before sharing outside a small trusted internal group:

1. Build signed app and DMG artifacts.
2. Notarize the app and DMG with Apple Developer ID credentials.
3. Staple notarization tickets.
4. Verify Gatekeeper on a clean Mac with no developer overrides.
5. Publish the DMG through a GitHub Release or equivalent internal channel.
