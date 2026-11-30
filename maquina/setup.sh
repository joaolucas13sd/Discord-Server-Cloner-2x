#!/usr/bin/env bash
# Prepara uma sessão nova para a máquina de vídeos (idempotente). Uso: bash maquina/setup.sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SK=~/.claude/skills/motionmaxxing
if [ ! -f "$SK/SKILL.md" ]; then mkdir -p ~/.claude/skills && git clone -q --depth 1 https://github.com/Tejashmakwana/motionmaxxing "$SK"; fi
cp "$ROOT/maquina/taste/"*.md "$SK/taste/" 2>/dev/null || true          # o gosto deste cliente (verdicts/edits)
python3 -c "import yt_dlp" 2>/dev/null || pip install -q yt-dlp 2>/dev/null
python3 -c "import faster_whisper" 2>/dev/null || pip install -q faster-whisper 2>/dev/null
# Chrome como root precisa de --no-sandbox: wrapper usado pelo render.mjs via CHROME_PATH
CH=$(ls -d /opt/pw-browsers/chromium-*/chrome-linux64/chrome 2>/dev/null | head -1)
printf '#!/bin/sh\nexec %s --no-sandbox "$@"\n' "$CH" > /tmp/chrome-ns && chmod +x /tmp/chrome-ns
python3 -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')" >/dev/null 2>&1 || true
echo "ok: skill em $SK; export CHROME_PATH=/tmp/chrome-ns"
