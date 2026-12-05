#!/bin/sh
# Builds the command recogniser's files in public/voice/ (docs/plan-voice.md): sherpa-onnx's keyword spotter compiled
# for the browser, with a small English model packed inside it. Needs Docker and about ten minutes; the result is
# committed (Git LFS), so this is only run to change the version or the model.
#
#   sh scripts/voice-build.sh
#
# A phrase's pieces (src/voice/phrases.ts) are cut by the model's own tokenizer, which this leaves beside the build:
#   python3 -m venv .voice-build/venv && .voice-build/venv/bin/pip install sentencepiece
#   .voice-build/venv/bin/python -c "import sentencepiece as s; print(' '.join(s.SentencePieceProcessor(model_file='.voice-build/$MODEL/bpe.model').encode('COME BY', out_type=str)))"
set -eu
SHERPA=v2.0.3
EMSDK=4.0.23
MODEL=sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01
here="$(cd "$(dirname "$0")/.." && pwd)"
work="$here/.voice-build"
mkdir -p "$work"
[ -d "$work/$MODEL" ] || { curl -sL "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/$MODEL.tar.bz2" | tar xj -C "$work"; }
cat > "$work/inside.sh" <<INSIDE
set -ex
cd /tmp
git clone --depth 1 -b $SHERPA https://github.com/k2-fsa/sherpa-onnx.git
cd sherpa-onnx
# the 8-bit model, under the names the spotter's build packs: 5 MB in place of 14
for part in encoder decoder joiner; do cp /work/$MODEL/\$part-epoch-12-avg-2-chunk-16-left-64.int8.onnx wasm/kws/assets/\$part-epoch-12-avg-2-chunk-16-left-64.onnx; done
cp /work/$MODEL/tokens.txt wasm/kws/assets/
# a phone may refuse a page 512 MB at once; it grows when it needs to
sed -i 's/INITIAL_MEMORY=512MB/INITIAL_MEMORY=128MB/' wasm/kws/CMakeLists.txt
./build-wasm-simd-kws.sh
mkdir -p /work/out && cp build-wasm-simd-kws/install/bin/wasm/sherpa-onnx-kws.js build-wasm-simd-kws/install/bin/wasm/sherpa-onnx-wasm-kws-main.* /work/out/
INSIDE
docker run --rm -v "$work":/work "emscripten/emsdk:$EMSDK" bash /work/inside.sh
cp "$work"/out/* "$here/public/voice/"
cp "$work/$MODEL/tokens.txt" "$here/public/voice/tokens.txt"
ls -l "$here/public/voice"
