#!/usr/bin/env bash
# Erzeugt die Beispielbelege und prüft sie mit Mustang, veraPDF und dem KoSIT-Validator.
# Voraussetzung: Validatoren unter $VALIDATORS (Standard: ~/validators) mit validate.sh.
set -u
cd "$(dirname "$0")/.."
VALIDATORS="${VALIDATORS:-$HOME/validators}"
npx vitest run tests/einvoice.test.ts >/dev/null || { echo "Tests fehlgeschlagen"; exit 1; }
fail=0
for f in out/samples/*.pdf out/samples/*.xml; do
  case "$f" in *angebot.pdf|*entwurf.pdf) continue;; esac
  echo "== $f"
  "$VALIDATORS/validate.sh" -q "$f" || fail=1
done
# Angebote und Entwürfe enthalten keine XML; hier zählt nur PDF/A-3b.
for f in out/samples/angebot.pdf out/samples/entwurf.pdf; do
  echo "== $f (nur PDF/A)"
  "$VALIDATORS/verapdf/verapdf" -f 3b --format text "$f" 2>/dev/null | head -1 | grep -q '^PASS' && echo "veraPDF  PASS" || { echo "veraPDF  FAIL"; fail=1; }
done
[ $fail -eq 0 ] && echo "ALLE BELEGE BESTANDEN" || echo "ES GIBT FEHLER"
exit $fail
