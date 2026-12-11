#!/bin/sh
# Sobe a versão: atualiza o cache do service worker e o texto da tela inicial
cd "$(dirname "$0")"
n=$(sed -n "s/.*vilagabi-v\([0-9]*\).*/\1/p" sw.js | head -1); n=$((n + 1))
sed -i "s/vilagabi-v[0-9]*/vilagabi-v$n/" sw.js
sed -i "s#<div id=\"version\">[^<]*</div>#<div id=\"version\">Versão $n · $(date +%d/%m/%Y)</div>#" index.html
echo "Versão $n"
