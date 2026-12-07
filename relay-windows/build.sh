#!/usr/bin/env bash
# Rebuilds VeyraRelay-Windows.zip from the files in this folder and copies it
# to the two download folders the site serves. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")"

rm -f VeyraRelay-Windows.zip
zip -X -9 VeyraRelay-Windows.zip README.txt VeyraRelay-Setup.bat veyra_relay_windows.py

cp VeyraRelay-Windows.zip ../downloads/VeyraRelay-Windows.zip
cp VeyraRelay-Windows.zip ../web/downloads/VeyraRelay-Windows.zip
echo "Built VeyraRelay-Windows.zip and copied it to both download folders."
