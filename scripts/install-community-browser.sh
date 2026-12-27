#!/bin/sh
set -eu
if [ "$(uname -sm)" != "Linux x86_64" ]; then
  echo "Set ODWYN_UNGOOGLED_EXECUTABLE to a compatible local build on this platform." >&2
  exit 1
fi
version=159.0.8154.112-1
digest=d80a20197637712e6d93d28803e7dc24fff72e567571284d6c6c5a5f3bceff1c
base="${XDG_CACHE_HOME:-$HOME/.cache}/odwyn"
target="$base/$version"
if [ ! -x "$target/chrome" ]; then
  mkdir -p "$base"
  work=$(mktemp -d "$base/install.XXXXXXXX")
  trap 'rm -rf "$work"' EXIT
  curl -fLsS --retry 2 "https://github.com/ungoogled-software/ungoogled-chromium-portablelinux/releases/download/$version/ungoogled-chromium-${version}-x86_64_linux.tar.xz" -o "$work/browser.tar.xz"
  printf '%s  %s\n' "$digest" "$work/browser.tar.xz" | sha256sum -c -
  mkdir "$work/browser"
  tar -xJf "$work/browser.tar.xz" --strip-components=1 -C "$work/browser"
  "$work/browser/chrome" --version
  mv -T "$work/browser" "$target"
fi
printf 'Set in .env and restart Odwyn\nODWYN_UNGOOGLED_EXECUTABLE=%s/chrome\n' "$target"
