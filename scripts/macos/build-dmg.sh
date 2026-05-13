#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

./scripts/macos/install-deps.sh

echo "Running project checks..."
npm run check

echo "Building desktop DMG..."
npm run desktop:build

echo "DMG artifacts:"
ls -lh target/release/bundle/dmg/*.dmg
