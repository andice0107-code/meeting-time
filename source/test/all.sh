#!/bin/sh
# 同時跑全部測試，最後各印出結果。先跑過 check.sh。用法：sh all.sh [操作測試的篩選] [連結測試的篩選]
cd "$(dirname "$0")" || exit 1
out="$(mktemp -d)"
timeout 100 node ui.test.js "" $1 > "$out/ui.txt" 2>&1 &
timeout 100 node link.test.js $2 > "$out/link.txt" 2>&1 &
timeout 100 node box.test.js > "$out/box.txt" 2>&1 &
timeout 100 node engine.test.js > "$out/engine.txt" 2>&1 &
wait
for f in ui link box engine; do echo "== $f"; grep -v "^通過" "$out/$f.txt" | cut -c1-700 | tail -20; done
