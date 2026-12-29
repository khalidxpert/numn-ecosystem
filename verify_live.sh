#!/bin/sh
# Compares the browser code in this repository with what the site is serving right now.
SITE=https://numn.digitalbloomco.us
cd "$(dirname "$0")/web" || exit 1
bad=0
for f in games/sg-core.js feed/plus.js feed/index.html freelance/index.html escrow/contract.json; do
  u="$SITE/$f"; case "$f" in */index.html) u="$SITE/${f%index.html}";; esac
  live=$(curl -fsSL "$u" | sha256sum | cut -d' ' -f1); here=$(sha256sum < "$f" | cut -d' ' -f1)
  if [ "$live" = "$here" ]; then echo "same       $f"; else echo "DIFFERENT  $f"; bad=1; fi
done
exit $bad
