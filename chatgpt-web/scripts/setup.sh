#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"

npm install --silent
mkdir -p "$HOME/.local/bin"
ln -sf "$here/scripts/chatgpt.mjs" "$HOME/.local/bin/chatgpt"
chmod +x "$here/scripts/chatgpt.mjs"

echo "ok: $HOME/.local/bin/chatgpt -> $here/scripts/chatgpt.mjs"
echo "siguiente: chatgpt login"
