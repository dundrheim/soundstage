#!/bin/sh
set -eu
cd "$(dirname "$0")"
prefix="$HOME/.local/share/soundstage-downloader"
export PATH="$prefix/venv/bin:$prefix/bin:$HOME/.local/bin:$PATH"

if [ "${1:-}" = install ] || [ "${1:-}" = update ]; then
  shift
  install_observer=0
  for arg in "$@"; do
    if [ "$arg" = --observer ]; then install_observer=1; fi
  done
  mkdir -p "$prefix/bin"
  if command -v uv >/dev/null 2>&1; then
    if [ ! -x "$prefix/venv/bin/python" ]; then
      uv venv "$prefix/venv"
    fi
    uv pip install --python "$prefix/venv/bin/python" -U "yt-dlp[default]"
  elif command -v curl >/dev/null 2>&1; then
    curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp" -o "$prefix/bin/yt-dlp"
    chmod +x "$prefix/bin/yt-dlp"
  else
    echo "Instale uv ou curl para baixar o yt-dlp atualizado."
    exit 1
  fi
  echo "yt-dlp instalado: $(yt-dlp --version)"
  if [ "$install_observer" = 1 ]; then
    npm install --prefix "$prefix" --ignore-scripts --no-audit --no-fund playwright@1.65.1
    "$prefix/node_modules/.bin/playwright" install chromium
  fi
  exit 0
fi

for tool in node ffmpeg ffprobe prlimit; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Instale $tool"; exit 1; }
done
if ! command -v yt-dlp >/dev/null 2>&1; then
  echo "yt-dlp não encontrado. Execute ./downloader/start.sh install"
  exit 1
fi
exec node start.mjs "$@"
