#!/bin/bash
# Tutti i casi di prova, 4 alla volta.
cd "$(dirname "$0")"; L=$(mktemp -d)
printf '%s\n' fiore cubo "mezza sfera" "piastra sottile 200" fungo "anello in piedi" "anello sdraiato" "due pezzi" "stella a U" grande "mesh aperta" densa |
  L=$L xargs -P 4 -d '\n' -I{} sh -c 'timeout 80 node node-test.mjs "{}" > "$L/{}.log" 2>&1; echo "exit $?" >> "$L/{}.log"'
for f in "$L"/*.log; do echo "== $(basename "$f")"; grep -v "^    at\|^$\|triangoli\|altezza dopo" "$f" | cut -c1-300 | head -20; done
