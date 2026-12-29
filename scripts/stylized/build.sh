#!/usr/bin/env bash
# Usage: MAKEHUMAN_DATA=<makehuman/data> STYLIZED_WORK=<work folder with src/> scripts/stylized/build.sh
# Dresses and suits are only rebuilt with MAKEHUMAN_PACKS=<folder with the community packs>.
# Writes public/stylized (or $STYLIZED_OUT). See README.md for what goes into src/.
set -euo pipefail
: "${MAKEHUMAN_DATA:?folder with 3dobjs/, targets/ and rigs/}" "${STYLIZED_WORK:?work folder with src/base and src/outfits}"
here="$(cd "$(dirname "$0")" && pwd)"
MAKEHUMAN_DATA="$(realpath "$MAKEHUMAN_DATA")"; STYLIZED_WORK="$(realpath "$STYLIZED_WORK")"
STYLIZED_OUT="$(realpath -m "${STYLIZED_OUT:-$here/../../public/stylized}")"; CAGE_OUT="$STYLIZED_WORK/cage"
[ -z "${MAKEHUMAN_PACKS:-}" ] || export MAKEHUMAN_PACKS="$(realpath "$MAKEHUMAN_PACKS")"
export MAKEHUMAN_DATA STYLIZED_WORK STYLIZED_OUT CAGE_OUT PYTHONPATH="$here/cage" PYTHONDONTWRITEBYTECODE=1
mkdir -p "$STYLIZED_OUT" "$CAGE_OUT" "$STYLIZED_WORK/cage_work"
cd "$STYLIZED_WORK/cage_work"
# The cage and its clothes only change with cage/; remove $STYLIZED_WORK/cage to rebuild them.
[ -f "$CAGE_OUT/gear.json" ] || for step in prep skin export gear; do python3 "$here/cage/$step.py"; done
python3 "$here/builds.py"
fits=(); for build in broad average slim female; do python3 "$here/fit.py" "$build" & fits+=($!); done
for fit in "${fits[@]}"; do wait "$fit"; done
python3 "$here/export.py"
python3 "$here/textures.py"
python3 "$here/regular.py"
[ -z "${MAKEHUMAN_PACKS:-}" ] || python3 "$here/wardrobe.py"
