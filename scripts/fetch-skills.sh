#!/bin/sh
# Fetch the reviewed official Remotion skills at a pinned commit into ~/.cache, outside the flat repo.
# Not `npx skills add`: .agents and .claude/skills can be symlinks into the home folder.
set -eu
cd "$(dirname "$0")/.."
commit=f5a5c35113cc558a1cadb5c2c1201adbdba368e3
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q
git -C "$tmp" fetch -q --depth 1 https://github.com/remotion-dev/skills "$commit"
git -C "$tmp" checkout -q FETCH_HEAD
dest="$HOME/.cache/video-maker/remotion-skills"
mkdir -p "$dest"
for s in captions markup render studio create; do
  rm -rf "$dest/remotion-$s"
  cp -R "$tmp/skills/remotion-$s" "$dest/"
  rm -rf "$dest/remotion-$s/remotion-maps"
done
