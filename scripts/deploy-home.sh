#!/usr/bin/env bash
# Deploys the working tree to the home laptop behind the Cloudflare Tunnel (see docs/hosting.md).
# Needs the SSH alias `legion-home` in ~/.ssh/config. Running games end on deploy.
set -euo pipefail
cd "$(dirname "$0")/.."

HOST=legion-home
DIR=legion-pixel
URL=https://legion.schleiweb.de/

echo "== typecheck + tests"
npm run typecheck --silent
npm test --silent

# The server gets the public demo. Nothing of the full game leaves this machine: not its content
# (full/), and no built desktop app or installer (desktop/app can be a full build).
EXCLUDES=(--exclude=node_modules --exclude=dist --exclude=reference --exclude=full --exclude=.git
  --exclude=./desktop/app --exclude='./desktop/release*' --exclude='.env' --exclude='*.log')
MARK=LEGION-FULL-CONTENT

echo "== demo only"
if tar "${EXCLUDES[@]}" -cf - . 2>/dev/null | tar -tf - | grep -E '^\./full(/|$)|^\./desktop/(app|release)' | head -3 | grep .; then
  echo "the upload would contain the full game or a desktop build (see above). Nothing was sent."
  exit 1
fi
if tar "${EXCLUDES[@]}" --exclude=./scripts --exclude=./Dockerfile --exclude=./desktop --exclude=./docs --exclude=./client/vite.config.ts -cf - . 2>/dev/null | grep -qaF "$MARK"; then
  echo "a file in the upload carries the full game's mark ($MARK): its content was copied into this repo. Nothing was sent."
  exit 1
fi

echo "== upload"
# Unpack into a fresh folder so files deleted here vanish there too; the tunnel token stays.
tar "${EXCLUDES[@]}" -czf - . 2>/dev/null \
  | ssh "$HOST" "rm -rf ~/$DIR.new && mkdir ~/$DIR.new && tar -xzf - -C ~/$DIR.new 2>/dev/null \
      && cp ~/$DIR/deploy/home/.env ~/$DIR.new/deploy/home/.env \
      && rm -rf ~/$DIR.old && mv ~/$DIR ~/$DIR.old && mv ~/$DIR.new ~/$DIR"

echo "== build + restart"
ssh "$HOST" "cd ~/$DIR/deploy/home && docker compose up -d --build --remove-orphans && docker image prune -f >/dev/null"

echo "== check"
for _ in $(seq 1 20); do
  ssh "$HOST" "curl -sf -o /dev/null http://127.0.0.1:8080/health" && break
  sleep 1
done
ssh "$HOST" "curl -sf -o /dev/null http://127.0.0.1:8080/health" || { echo "game container does not answer"; exit 1; }
# The image build already refuses the full game (Dockerfile); look at what is served all the same.
if ssh "$HOST" "cd ~/$DIR/deploy/home && docker compose exec -T legion grep -rqF '$MARK' /app/client/dist"; then
  ssh "$HOST" "cd ~/$DIR/deploy/home && docker compose stop legion" || true
  echo "THE SERVED CLIENT CONTAINS THE FULL GAME. The game container was stopped."
  exit 1
fi
echo "public: $(curl -s -o /dev/null -w '%{http_code}' "$URL" || true) $URL"
echo "done. Changed existing sprites? Purge the Cloudflare cache (docs/hosting.md)."
