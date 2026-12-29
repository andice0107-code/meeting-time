#!/bin/sh
# 先看語法，再組成品
cd "$(dirname "$0")" || exit 1
for f in src/engine.js src/demo.js src/net.js src/fill.js src/start.js src/app.js; do node --check "$f" || exit 1; done
cp src/server.gs /tmp/server_check.js && node --check /tmp/server_check.js || exit 1
python3 build.py
