#!/bin/sh
# 組合成單一 index.html
cd "$(dirname "$0")" && { cat head.html logic.js timer.js ui.js; printf '}</script></body></html>\n'; } > index.html
