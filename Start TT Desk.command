#!/bin/bash
# Double-click to run TT Desk from this folder (no app build needed).
cd "$(dirname "$0")" || exit 1

if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js is not installed. Download it from https://nodejs.org, install it, then double-click this file again."
  read -r -p "Press Enter to close."
  exit 1
fi

if [ ! -d node_modules/electron ]; then
  echo "First start: installing (a few minutes)..."
  npm install || { read -r -p "Install failed. Press Enter to close."; exit 1; }
fi
if [ ! -f resources/tools/common/scrcpy-server ]; then
  npm run setup
fi

npm start
