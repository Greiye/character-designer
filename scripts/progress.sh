#!/usr/bin/env bash
# The same picture or clip from two versions of this repo: scripts/progress.sh <before-ref> <name> '<command>'
# Runs the command in a checkout of <before-ref>, then in this folder. It must write a png to $OUT (CLIP=1: an mp4).
# Saves progress/<date>-<name>-before-<commit>.webp and -after.webp (or .mp4) and prints both dates.
# $ROOT is this folder, for a capture tool that the old version lacks. Needs ffmpeg.
set -euo pipefail
ref=$1 name=$2 cmd=$3
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); export ROOT
sha=$(git -C "$ROOT" rev-parse --short=7 "$ref^{commit}")
work=$(mktemp -d); trap 'git -C "$ROOT" worktree remove --force "$work/old" 2>/dev/null || true; rm -rf "$work"' EXIT
git -C "$ROOT" worktree add -q --detach "$work/old" "$sha"
for d in node_modules web/node_modules .venv; do
  if [ -d "$ROOT/$d" ] && [ -d "$(dirname "$work/old/$d")" ]; then ln -s "$(cd "$ROOT/$d" && pwd -P)" "$work/old/$d"; fi
done
raw=png to=webp enc=(-vf "scale='min(1280,iw)':-2" -quality 80 -frames:v 1)
if [ -n "${CLIP:-}" ]; then raw=mp4 to=mp4 enc=(-vf "scale='min(960,iw)':-2" -an -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart); fi
mkdir -p "$ROOT/progress"; if [ -f "$ROOT/project.godot" ]; then touch "$ROOT/progress/.gdignore"; fi
shoot() { # <folder> <saved name>
  export OUT=$work/$2.$raw
  (cd "$1" && bash -euo pipefail -c "$cmd") >"$work/log" 2>&1 || { tail -20 "$work/log"; echo "$2: the command failed"; exit 1; }
  [ -s "$OUT" ] || { tail -20 "$work/log"; echo "$2: the command wrote nothing to \$OUT"; exit 1; }
  ffmpeg -v error -y -i "$OUT" "${enc[@]}" "$ROOT/progress/$(date +%F)-$name-$2.$to"
}
shoot "$work/old" "before-$sha"
shoot "$ROOT" after
if cmp -s "$work/before-$sha.$raw" "$work/after.$raw"; then echo "Both look the same: pick a view that shows the change."; fi
echo "progress/$(date +%F)-$name: before $sha ($(git -C "$ROOT" show -s --format=%cs "$sha")), after $(git -C "$ROOT" rev-parse --short=7 HEAD)$(git -C "$ROOT" diff --quiet HEAD || echo ' plus local changes') ($(date +%F))"
