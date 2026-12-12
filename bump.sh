#!/bin/sh
# Sobe a versão: atualiza o cache do service worker e o texto da tela inicial
cd "$(dirname "$0")"
# uso: ./bump.sh "texto das novidades"
NEWS=$(printf '%s' "${1:-Melhorias no jogo}" | sed 's/"/\\"/g')
n=$(sed -n "s/.*vilagabi-v\([0-9]*\).*/\1/p" sw.js | head -1); n=$((n + 1))
sed -i "s/vilagabi-v[0-9]*/vilagabi-v$n/" sw.js
sed -i "s#<div id=\"version\">[^<]*</div>#<div id=\"version\">Versão $n · $(date +%d/%m/%Y)</div>#" index.html
# version.json: o jogo consulta este arquivo no GitHub para saber se tem atualização
cat > version.json <<EOV
{
  "v": $n,
  "date": "$(date +%d/%m/%Y)",
  "news": "$NEWS",
  "files": ["index.html", "game.js", "style.css", "sw.js", "manifest.json", "version.json", "lib/three.module.min.js", "lib/THREE-LICENSE", "icons/icon-192.png", "icons/icon-512.png"]
}
EOV
echo "Versão $n"
