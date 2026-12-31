#!/bin/sh
set -eu
out=$1
mkdir -p "$out"
src=$(mktemp -d)
trap 'rm -rf "$src"' EXIT
rev=c2e03f26442ab2e4b9e14c3919a85eede2f86d84
git -C "$src" init -q
git -C "$src" remote add origin https://github.com/dkaraush/tinyasr.git
git -C "$src" config remote.origin.promisor true
git -C "$src" config remote.origin.partialclonefilter blob:none
git -C "$src" fetch --depth=1 --filter=blob:none origin "$rev"
git -C "$src" checkout FETCH_HEAD -- Cargo.toml LICENSE src include
(cd "$src" && cargo build --offline --release --features c-api -j 1)
cc -I"$src/include" "$(dirname "$0")/main.c" "$src/target/release/libtinyasr.a" -ldl -lm -lpthread -o "$out/run"

fetch_model() {
  path="models/$1.gz"
  archive="$src/$2.gz"
  url="https://raw.githubusercontent.com/dkaraush/tinyasr/$rev/$path"
  curl -fsSL --max-time 300 "$url" -o "$archive" ||
    curl -fsSL --max-time 300 -C - "$url" -o "$archive"
  expected=$(git -C "$src" rev-parse "FETCH_HEAD:$path")
  test "$(git hash-object "$archive")" = "$expected"
  gzip -dc "$archive" > "$out/$2"
}
fetch_model id-ms.tzf id
fetch_model silero_vad.onnx vad
cp "$src/LICENSE" "$out/LICENSE"
