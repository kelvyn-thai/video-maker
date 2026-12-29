#!/bin/sh
# Fetch the reviewed official Remotion skills at a pinned commit into skills/vendor/.
# Not `npx skills add`: .agents and .claude/skills can be symlinks into the home folder.
set -eu
cd "$(dirname "$0")/.."
commit=f5a5c35113cc558a1cadb5c2c1201adbdba368e3
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q
git -C "$tmp" fetch -q --depth 1 https://github.com/remotion-dev/skills "$commit"
git -C "$tmp" checkout -q FETCH_HEAD
mkdir -p skills/vendor
for s in captions markup render studio create; do
  rm -rf "skills/vendor/remotion-$s"
  cp -R "$tmp/skills/remotion-$s" skills/vendor/
  rm -rf "skills/vendor/remotion-$s/remotion-maps"
done
