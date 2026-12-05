#!/bin/bash
# Démarre l'Atelier de coloriage sur ce Mac et l'ouvre dans Safari.
# Ce fichier doit rester dans le même dossier que index.html.
cd "$(dirname "$0")" || exit 1
PORT=8765
ADRESSE="http://localhost:$PORT/index.html"

if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Un serveur utilise déjà le port $PORT."
  echo "Ferme l'autre fenêtre du Terminal, puis relance ce fichier."
  exit 1
fi

echo "Atelier de coloriage : $ADRESSE"
echo "Laisse cette fenêtre ouverte pendant que tu travailles."
echo "Pour arrêter : ferme cette fenêtre."
(sleep 1; open -a Safari "$ADRESSE") &
exec python3 -m http.server $PORT --bind 127.0.0.1
