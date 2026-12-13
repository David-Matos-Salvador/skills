#!/usr/bin/env bash
set -euo pipefail

os="$(uname -s)"
arch="$(uname -m)"

case "$os/$arch" in
  Darwin/arm64)          asset="obscura-aarch64-macos-stealth.tar.gz" ;;
  Darwin/x86_64)         asset="obscura-x86_64-macos-stealth.tar.gz" ;;
  Linux/aarch64|Linux/arm64) asset="obscura-aarch64-linux-stealth.tar.gz" ;;
  Linux/x86_64)          asset="obscura-x86_64-linux-stealth.tar.gz" ;;
  *) echo "unsupported platform: $os/$arch" >&2; exit 1 ;;
esac

bin="${HOME}/.local/bin"
mkdir -p "$bin"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

url="https://github.com/h4ckf0r0day/obscura/releases/latest/download/${asset}"
echo "downloading ${asset}"
curl -fL "$url" -o "$tmp/obscura.tar.gz"
tar xzf "$tmp/obscura.tar.gz" -C "$tmp"

install -m 0755 "$tmp/obscura" "$bin/obscura"
if [ -f "$tmp/obscura-worker" ]; then
  install -m 0755 "$tmp/obscura-worker" "$bin/obscura-worker"
fi

if command -v xattr >/dev/null 2>&1; then
  xattr -dr com.apple.quarantine "$bin/obscura" 2>/dev/null || true
  xattr -dr com.apple.quarantine "$bin/obscura-worker" 2>/dev/null || true
fi

echo "installed: $("$bin/obscura" --version)"
echo "add ${bin} to PATH if it is not there yet"
