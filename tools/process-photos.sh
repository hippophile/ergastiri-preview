#!/usr/bin/env bash
# Makes every photo under ph/ web-ready, in place (safe to run again and again):
#   - turns it upright, removes ALL hidden data (EXIF, GPS location, camera info)
#   - shrinks it to max 1600px, and writes the small copy into <folder>/t/ (max 640px)
# Photos that are already done (no hidden data, small enough, small copy exists) are skipped.
# Run from the repo root. Needs ImageMagick (7: "magick", or 6: "convert"/"identify").
set -euo pipefail

if command -v magick >/dev/null 2>&1; then IDENT=(magick identify); CONV=(magick); else IDENT=(identify); CONV=(convert); fi

done_count=0
while IFS= read -r -d '' f; do
  dir=$(dirname "$f"); name=$(basename "$f"); thumb="$dir/t/$name"
  info=$("${IDENT[@]}" -format '%w %h %[EXIF:*]' "$f[0]" 2>/dev/null || echo "0 0 broken")
  w=${info%% *}; rest=${info#* }; h=${rest%% *}; meta=${rest#* }; [ "$meta" = "$h" ] && meta=""
  if [ -f "$thumb" ] && [ -z "$meta" ] && [ "$w" -le 1600 ] && [ "$h" -le 1600 ]; then continue; fi
  mkdir -p "$dir/t"
  "${CONV[@]}" "$f[0]" -auto-orient -strip -resize '1600x1600>' -sampling-factor 4:2:0 -interlace JPEG -quality 78 "$f"
  "${CONV[@]}" "$f" -resize '640x640>' -interlace JPEG -quality 72 "$thumb"
  echo "processed: $f"
  done_count=$((done_count + 1))
done < <(find ph -type f \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \) -not -path '*/t/*' -print0 | sort -z)
echo "photos processed: $done_count"
