# Wall and floor bake

Run these commands from the repository root in one shell. Use Blender 3.6.23 with Cycles and Open Image Denoise, Node.js 24 with npm, a C compiler and the libjpeg development files. Set `BLENDER` to the Blender executable and `SCENE` to the packed environment scene with the `Environment Wall` and `Environment Floor` view layers. Use absolute paths for both.

## Prepare a clean workspace

```sh
set -eu
test -x "$BLENDER"
test -f "$SCENE"
WORK="$(mktemp -d)"
echo "$WORK"
mkdir -p "$WORK/pass" "$WORK/tools"
git show 95df696:public/environment/Runout-R10.2.glb > "$WORK/approved.glb"
cp lighting/environment/data/islands.json "$WORK/pass/"
npm install --prefix "$WORK/tools" --no-save --package-lock=false sharp@0.35.5
export NODE_PATH="$WORK/tools/node_modules"
node -p "require('sharp').versions.sharp"
```

The input GLB is the original Refined Walnut Console release. Its SHA-256 is `d2fbd266cef0b42feb14180acbf8dd592e540586577eabfd355ae14d812c0791`. Always start from this file to avoid accumulating JPEG losses. The transfer checks both the GLB and the original R10.2 chart layout.

## Build the JPEG helper

On macOS with Homebrew, install the Xcode command line tools if `cc` is unavailable. Build the helper against libjpeg-turbo.

```sh
brew install jpeg-turbo
JPEG="$(brew --prefix jpeg-turbo)"
cc -O2 -I"$JPEG/include" -L"$JPEG/lib" scripts/r102/blocks.c -o "$WORK/blocks" -ljpeg
```

On Linux with a C toolchain and libjpeg headers installed in the system paths, use the following command. The development package on Debian and Ubuntu is `libjpeg-dev`.

```sh
cc -O2 scripts/r102/blocks.c -o "$WORK/blocks" -ljpeg
```

## Bake the two surfaces and the shelf openings

```sh
run_environment_bake() {
  "$BLENDER" -b --gpu-backend opengl "$SCENE" --python-exit-code 1 \
    -P lighting/environment/bake.py -- --dir "$WORK/pass" --surface "$@"
}
run_environment_bake wall --check
run_environment_bake floor --check
run_environment_bake openings --check
run_environment_bake wall --samples 40
run_environment_bake floor --samples 40
run_environment_bake openings --samples 40
```

Each call works on a fresh in-memory copy of the scene. The checks validate the camera, supports, light exclusions, receiver dimensions and chart bounds. A surface can be rerun independently. Use `--layer` only for diagnostics. The approved shelf bounce lamps must stay out of these passes because their effect is reapplied during transfer.

The wall receives one front chart. All 23 boards keep their own origins and top charts. Other faces remain visible to rays. Collections 04, 08 and 09 follow the original room bake exclusions. The application supplies the movable objects' and towers' contact shadows. The wall and floor use the camera branch of the material for primary shading, preserving the original secondary response.

| Pass | Top-left origin in 4096 × 4096 atlas | Working size |
| --- | --- | --- |
| Wall | (0, 2576) | 3520 × 1520 |
| Floor | (0, 0) | 3072 × 1520 |
| Shelf openings | (816, 3000) | 1880 × 672 |

The integer crops keep the original texel density and seven-pixel margins. Cycles bakes Combined from the active camera and Diffuse Color at two samples for the denoiser. Each surface directory contains `combined.exr` and `albedo.exr` in linear half float, the developed 16-bit `Dusk-0001.png` and `bake.json` with its checksum. The Blender compositor runs HDR denoising with accurate albedo prefiltering and the scene's color management.

## Transfer and verify

```sh
node lighting/environment/transfer.cjs "$WORK/approved.glb" "$WORK/pass" \
  "$WORK/blocks" "$WORK/Environment.glb" lighting/environment/data/openings.png
cat "$WORK/pass/verified.json"
```

The output stays in the workspace for visual inspection. The transfer replaces 111,725 complete 8 × 8 coefficient blocks in the 4:4:4 Dusk JPEG. It compares all decoded pixels outside that mask and all 521 protected charts with their seven-pixel margins. It also checks each other GLB buffer view byte for byte, including the tower PNG, and validates the JSON after accounting for image length, offset and total buffer length.

The report includes these SHA-256 values for the approved inputs and decoder.

| Field | Expected value |
| --- | --- |
| `invariant` | `68bb8744bab876deb3d010492cc7a6b08c6fac333b851d5086af17b237938f2b` |
| `protectedRGB` | `517b0a5c366d9733d2c0084eed1cc2edd4f30cba4baa331bbd390ec23307607f` |
| `towers` | `253143c3166779a81c64b974a38855201be64693b8667df381a7284122ec1c23` |

`wallStats` and `floorStats` compare the approved atlas, the RGB transfer before JPEG encoding and the final decoded JPEG. Each covers all chart texels, including occluded areas. `mean` measures luma in 8-bit display values. `crossGrain` measures the mean absolute change in luma between adjacent texels across the grain. `jpegMeanAbsoluteError` measures the mean absolute change per RGB channel during encoding. Inspect the finished room at the target viewport as well.

## Shelf lighting data

The `openings` bake projects the same continuous wall through a smaller window on the `Approved` layer. A 32-pixel border provides denoising context. This pass supplies the new veneer under the original room lights inside the two physical openings.

`data/openings.png` contains four losslessly packed RGB crops from the two original Refined Walnut Shelves passes. Each crop includes the four-pixel border required by the 9 × 9 kernel. `openings.cjs` applies the same local light ratios as `lighting/refined/transfer.cjs` to the new `Approved` pass. It blends the result into the `Environment Wall` pass with a 17-pixel edge fade. Only pixels inside the two openings participate in that blend.

To regenerate the file from the archived pre-JPEG passes, set `SHELF_PASSES` to the folder containing `ref/Dusk-0001.png` and `pass/Dusk-0001.png`.

```sh
node lighting/environment/openings.cjs "$SHELF_PASSES" "$WORK/openings.png"
```

The extractor verifies both input PNGs and checks the decoded RGB SHA-256 against `4982345c4230945e0e69fea8e5df547a79a605d8b99c2b811ffe9e5631472dea`. The transfer accepts either the packed PNG or the original pass directory as its final argument.
