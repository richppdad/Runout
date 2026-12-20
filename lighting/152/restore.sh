#!/bin/sh
set -eu
cd "$(dirname "$0")"
shasum -a 256 -c SHA256SUMS
mkdir -p scratch
cp final/shell.glb scratch/
if [ "${1:-}" = --transfer ]; then
  node relight.cjs
  cmp scratch/Dusk.jpg final/Dusk.jpg
else
  cp final/Dusk.jpg scratch/
fi
"${PYTHON:-python3}" ../../scripts/r102/pack.py scratch scratch/check.glb
cmp scratch/check.glb ../../public/environment/Runout-R10.2.glb
echo "Verified Beta 1.5.2"
