#!/usr/bin/env bash
# Deploys the pushed state of GitHub (default branch main) on the home laptop itself, for when
# the PC at hand has no `legion-home` SSH alias (see docs/hosting.md). Run it on the laptop:
#   bash ~/legion-pixel/scripts/deploy-on-server.sh [branch]
# It swaps the folder it lives in, so everything runs from a function bash has read in full.
# Running games end on deploy.
set -euo pipefail

main() {
  local branch=${1:-main}
  local dir=$HOME/legion-pixel
  local tarball=https://github.com/melknoo/ai_legion_td/archive/refs/heads/$branch.tar.gz
  local mark=LEGION-FULL-CONTENT

  [ -f "$dir/deploy/home/.env" ] || { echo "no $dir/deploy/home/.env (tunnel token)"; exit 1; }

  echo "== download $branch"
  rm -rf "$dir.new" && mkdir "$dir.new"
  curl -fsSL "$tarball" | tar -xz --strip-components=1 -C "$dir.new"

  # The site serves the free demo only. The full game's content (full/) and desktop builds never belong
  # in the public repo; a download that has them, or a file with the content pack's mark, is refused
  # before anything is swapped, so the running version stays.
  echo "== demo only"
  # Collected first, no `| head` (with pipefail a cut-off pipe would end the script without a word).
  local found marked
  found=$(cd "$dir.new" && find . \( -path ./full -o -path ./desktop/app -o -path './desktop/release*' \) -prune -print)
  if [ -n "$found" ]; then
    echo "the download contains the full game or a desktop build:"
    printf '%s\n' "$found" | sed -n '1,3p'
    echo "Nothing was deployed."
    rm -rf "$dir.new"
    exit 1
  fi
  marked=$(grep -rlaF --exclude-dir=scripts --exclude-dir=docs --exclude-dir=desktop --exclude=Dockerfile --exclude=vite.config.ts "$mark" "$dir.new" || true)
  if [ -n "$marked" ]; then
    printf '%s\n' "$marked" | sed -n '1,3p'
    echo "these files carry the full game's mark ($mark): its content was copied into the repo. Nothing was deployed."
    rm -rf "$dir.new"
    exit 1
  fi

  # The tunnel token never goes through git.
  cp "$dir/deploy/home/.env" "$dir.new/deploy/home/.env"
  rm -rf "$dir.old" && mv "$dir" "$dir.old" && mv "$dir.new" "$dir"

  echo "== build + restart"
  cd "$dir/deploy/home"
  docker compose up -d --build --remove-orphans
  docker image prune -f >/dev/null

  echo "== check"
  for _ in $(seq 1 20); do
    curl -sf -o /dev/null http://127.0.0.1:8080/health && break
    sleep 1
  done
  curl -sf -o /dev/null http://127.0.0.1:8080/health || { echo "game container does not answer; previous version: $dir.old"; exit 1; }
  # The image build already refuses the full game (Dockerfile); look at what is served all the same.
  if docker compose exec -T legion grep -rqF "$mark" /app/client/dist; then
    docker compose stop legion || true
    echo "THE SERVED CLIENT CONTAINS THE FULL GAME. The game container was stopped."
    exit 1
  fi
  echo "public: $(curl -s -o /dev/null -w '%{http_code}' https://legion.schleiweb.de/ || true) https://legion.schleiweb.de/"
  echo "done. Changed existing sprites? Purge the Cloudflare cache (docs/hosting.md)."
}

main "$@"
