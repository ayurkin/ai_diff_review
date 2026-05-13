#!/usr/bin/env bash
set -euo pipefail

print_homebrew_hint() {
  cat >&2 <<'EOF'

If Homebrew is not installed yet, install it first:
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

On Apple Silicon Macs, Homebrew usually installs to /opt/homebrew.
On Intel Macs, it usually installs to /usr/local.
After installing Homebrew, open a new terminal and rerun this script.
EOF
}

print_git_help() {
  cat >&2 <<'EOF'
Git is missing.

Recommended macOS install:
  xcode-select --install

Then open a new terminal and rerun:
  ./scripts/macos/build-dmg.sh

Alternative with Homebrew:
  brew install git
EOF
}

print_node_help() {
  cat >&2 <<'EOF'
Node.js 22 and npm are required to build the desktop app.

Recommended install with Homebrew:
  brew install node@22

Then make Node 22 available in your zsh shell:
  echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc
  source ~/.zshrc

If you are on an Intel Mac and Homebrew is under /usr/local, use:
  echo 'export PATH="/usr/local/opt/node@22/bin:$PATH"' >> ~/.zshrc
  source ~/.zshrc

Check it worked:
  node --version
  npm --version

Expected Node version:
  v22.x or newer
EOF
  print_homebrew_hint
}

print_npm_help() {
  cat >&2 <<'EOF'
npm is missing.

npm is installed together with Node.js. Install Node.js 22:
  brew install node@22

Then make Node 22 available in your shell and rerun:
  ./scripts/macos/build-dmg.sh
EOF
  print_homebrew_hint
}

print_rust_help() {
  cat >&2 <<'EOF'
Rust/Cargo is missing.

Recommended install with rustup:
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
  source "$HOME/.cargo/env"
  rustup default stable

Check it worked:
  cargo --version

Then rerun:
  ./scripts/macos/build-dmg.sh
EOF
}

echo "Checking AI Review Helper macOS build requirements..."

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This script builds the macOS desktop bundle and must run on macOS." >&2
  exit 1
fi

command -v git >/dev/null || {
  print_git_help
  exit 1
}

command -v node >/dev/null || {
  print_node_help
  exit 1
}

node_major="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if ! [[ "$node_major" =~ ^[0-9]+$ ]] || [[ "$node_major" -lt 22 ]]; then
  echo "Node.js 22 or newer is required, but found $(node --version)." >&2
  print_node_help
  exit 1
fi

command -v npm >/dev/null || {
  print_npm_help
  exit 1
}

command -v cargo >/dev/null || {
  print_rust_help
  exit 1
}

echo "git:   $(git --version)"
echo "node:  $(node --version)"
echo "npm:   $(npm --version)"
echo "cargo: $(cargo --version)"
echo "All required tools are available."
