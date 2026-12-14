#!/usr/bin/env bash
set -euo pipefail

# Optional Linux helper: detects current exit IP country and switches X11 keyboard layout to match (with us fallback).
COUNTRY=$(curl -fsS --max-time 6 https://ipwho.is/ | python3 -c "import sys,json; print(json.load(sys.stdin).get('country_code','US'))" 2>/dev/null || echo "US")

case "$COUNTRY" in
  NL) LAYOUT="nl,us" ;;
  DE) LAYOUT="de,us" ;;
  FR) LAYOUT="fr,us" ;;
  GB) LAYOUT="gb,us" ;;
  TR) LAYOUT="tr,us" ;;
  ES) LAYOUT="es,us" ;;
  IT) LAYOUT="it,us" ;;
  *)  LAYOUT="us" ;;
esac

if command -v setxkbmap >/dev/null 2>&1; then
  setxkbmap -layout "$LAYOUT"
  echo "Keyboard layout set to '$LAYOUT' for country '$COUNTRY'"
else
  echo "setxkbmap not found; detected country '$COUNTRY' (suggested layout: '$LAYOUT')."
fi
