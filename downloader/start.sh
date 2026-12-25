#!/bin/sh
set -eu
cd "$(dirname "$0")"
for tool in node yt-dlp ffmpeg ffprobe prlimit; do
  command -v "$tool" >/dev/null || { echo "Instale $tool"; exit 1; }
done
if [ "${1:-}" = install ]; then
  prefix="$HOME/.local/share/soundstage-downloader"
  npm install --prefix "$prefix" --ignore-scripts --no-audit --no-fund playwright@1.65.1
  exec "$prefix/node_modules/.bin/playwright" install chromium
fi
exec node start.mjs "$@"
