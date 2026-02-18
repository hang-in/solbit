#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE_DIR="$ROOT_DIR/packages/client/public/textures/planets"

mkdir -p \
  "$BASE_DIR/mercury" \
  "$BASE_DIR/venus" \
  "$BASE_DIR/earth" \
  "$BASE_DIR/mars" \
  "$BASE_DIR/jupiter" \
  "$BASE_DIR/saturn" \
  "$BASE_DIR/uranus" \
  "$BASE_DIR/neptune" \
  "$BASE_DIR/pluto" \
  "$BASE_DIR/charon" \
  "$BASE_DIR/phobos" \
  "$BASE_DIR/deimos" \
  "$BASE_DIR/io" \
  "$BASE_DIR/europa" \
  "$BASE_DIR/ganymede" \
  "$BASE_DIR/callisto"

download() {
  local url="$1"
  local out="$2"
  if [[ -s "$out" ]]; then
    echo "[skip] exists: $out"
    return 0
  fi
  echo "[download] $url -> $out"
  curl -L --fail --retry 5 --retry-delay 2 --retry-all-errors \
    --connect-timeout 20 --http1.1 \
    -A "solbit-texture-fetch/1.0" \
    "$url" -o "$out"
}

resize_4k() {
  local src="$1"
  local out="$2"
  echo "[resize] $src -> $out (4096x2048)"
  if command -v magick >/dev/null 2>&1; then
    magick "$src" -resize 4096x2048\! "$out"
  elif command -v convert >/dev/null 2>&1; then
    convert "$src" -resize 4096x2048\! "$out"
  else
    echo "ImageMagick not found (magick/convert)." >&2
    return 1
  fi
}

tune_moon_texture() {
  local src="$1"
  local out="$2"
  local tint="$3"
  local stretch="$4"
  local contrast="$5"
  local modulate="$6"
  if command -v magick >/dev/null 2>&1; then
    magick "$src" \
      -colorspace sRGB \
      -contrast-stretch "$stretch" \
      -sigmoidal-contrast "$contrast" \
      -fill "$tint" -tint 100 \
      -modulate "$modulate" \
      -unsharp 0x0.75+0.9+0.02 \
      -quality 92 "$out"
  elif command -v convert >/dev/null 2>&1; then
    convert "$src" \
      -colorspace sRGB \
      -contrast-stretch "$stretch" \
      -sigmoidal-contrast "$contrast" \
      -fill "$tint" -tint 100 \
      -modulate "$modulate" \
      -unsharp 0x0.75+0.9+0.02 \
      -quality 92 "$out"
  else
    echo "[warn] ImageMagick not found, skipping moon texture tuning: $out"
  fi
}

# JPL base maps
download "https://space.jpl.nasa.gov/tmaps/pix/mer0muu2.jpg" "$BASE_DIR/mercury/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/ven0aaa2.jpg" "$BASE_DIR/venus/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/jup0vss1.jpg" "$BASE_DIR/jupiter/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/sat0fds1.jpg" "$BASE_DIR/saturn/albedo.jpg"
download "https://www.solarsystemscope.com/textures/download/2k_saturn_ring_alpha.png" "$BASE_DIR/saturn/rings_alpha.png"
download "https://space.jpl.nasa.gov/tmaps/pix/ura0fss1.jpg" "$BASE_DIR/uranus/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/nep0fds1.jpg" "$BASE_DIR/neptune/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/plu0rss1.jpg" "$BASE_DIR/pluto/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/plu1rss1.jpg" "$BASE_DIR/charon/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/mar1kuu2.jpg" "$BASE_DIR/phobos/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/mar2kuu2.jpg" "$BASE_DIR/deimos/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/jup1vss2.jpg" "$BASE_DIR/io/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/jup2vss2.jpg" "$BASE_DIR/europa/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/jup3vss2.jpg" "$BASE_DIR/ganymede/albedo.jpg"
download "https://space.jpl.nasa.gov/tmaps/pix/jup4vss2.jpg" "$BASE_DIR/callisto/albedo.jpg"

# Earth Blue Marble 3600x1800
download "https://neo.gsfc.nasa.gov/servlet/RenderData?cs=rgb&format=JPEG&height=1800&si=526308&width=3600" "$BASE_DIR/earth/albedo.jpg"
download "https://neo.gsfc.nasa.gov/archive/rgb/GEBCO_BATHY/GEBCO_BATHY_2002.PNG" "$BASE_DIR/earth/bathymetry_2002.png"

# Mars USGS quick map
download "https://astrogeology.usgs.gov/ckan/dataset/dfdc2242-52dc-4126-bc89-03af8253ae79/resource/0d7b31dc-0b2e-4ca6-89dc-e3c1404c0232/download/mars_viking_clrmosaic_global_1024.jpg" "$BASE_DIR/mars/albedo.jpg"

# Optional high-res Mars source
download "https://planetarymaps.usgs.gov/mosaic/Mars_Viking_ClrMosaic_global_925m.tif" "$BASE_DIR/mars/albedo_src.tif"

# 4K derivatives
resize_4k "$BASE_DIR/earth/albedo.jpg" "$BASE_DIR/earth/albedo_4k.jpg"
resize_4k "$BASE_DIR/mars/albedo_src.tif" "$BASE_DIR/mars/albedo_4k.jpg"

# Satellite visibility tuning (source maps are mostly grayscale).
tune_moon_texture "$BASE_DIR/phobos/albedo.jpg" "$BASE_DIR/phobos/albedo.jpg" "#b7a388" "0.8%x0.8%" "5x50%" "108,112,100"
tune_moon_texture "$BASE_DIR/deimos/albedo.jpg" "$BASE_DIR/deimos/albedo.jpg" "#b9b09d" "1.0%x1.0%" "4.5x50%" "110,108,100"

echo "[done] textures fetched."
