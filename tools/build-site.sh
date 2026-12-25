#!/usr/bin/env bash
# Collects ONLY what visitors should get (final site + photos). Old drafts, tests and tools stay out.
#   tools/build-site.sh preview <folder>   → site at /a/, hidden from Google
#   tools/build-site.sh live <folder>      → site at the root of the real domain, Google may list it
set -euo pipefail
kind=${1:?preview or live}; out=${2:?output folder}
cd "$(dirname "$0")/.."
[ ! -e "$out" ] || { echo "$out already exists" >&2; exit 1; }
mkdir -p "$out"
case "$kind" in
  preview)
    cp -R a ph "$out/"
    echo '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="0;url=a/"><title>Εργαστήρι Τέχνης</title><a href="a/">Εργαστήρι Τέχνης</a>' > "$out/index.html" ;;
  live)
    cp -R a/. "$out/"; cp -R ph "$out/"
    grep -v '^<meta name="robots" content="noindex,nofollow">$' a/index.html > "$out/index.html" ;;
  *) echo "preview or live" >&2; exit 1 ;;
esac
# the one picture the page still takes from the old img/ folder
mkdir -p "$out/img"; cp img/b3d4edf787024794af754c45ec0e82fa.jpg "$out/img/"
