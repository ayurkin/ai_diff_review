#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

./scripts/macos/install-deps.sh

echo "Running project checks..."
npm run check

echo "Building desktop DMG..."
npm run desktop:build

echo "Normalizing DMG artifact names..."
for dmg in target/release/bundle/dmg/*.dmg; do
    dmg_dir="$(dirname "$dmg")"
    dmg_name="$(basename "$dmg")"
    normalized_name="${dmg_name// /-}"

    if [[ "$dmg_name" != "$normalized_name" ]]; then
        mv -f "$dmg" "$dmg_dir/$normalized_name"
    fi
done

echo "DMG artifacts:"
ls -lh target/release/bundle/dmg/*.dmg
