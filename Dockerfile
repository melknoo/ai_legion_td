# One image for hosting: the game server also serves the built client on the same port.
FROM node:24.14.1-slim
WORKDIR /app

# Install with the lockfile first so dependency layers stay cached between code changes.
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY client/package.json client/
COPY server/package.json server/
# The home uplink is slow and sometimes stalls a download (npm then dies with "Exit handler never
# called"): retry fetches, and keep the npm cache between builds so a rerun needs little network.
# On failure the end of npm's own log goes to the build output (it lives in the cache mount).
RUN --mount=type=cache,target=/root/.npm \
  npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 \
  || { for log in /root/.npm/_logs/*-debug-0.log; do :; done; tail -n 40 "$log"; exit 1; }

COPY shared shared
COPY client client
COPY server server
RUN npm run build -w @legion/client
# This image is the public server and serves the free demo only. The full game's content never
# gets here (it is not in the repo or the build context); should it ever, the image does not build.
RUN ! grep -rqF "LEGION-FULL-CONTENT" client/dist

ENV NODE_ENV=production PORT=8080 CLIENT_DIR=/app/client/dist
EXPOSE 8080
# Game history for the stats page; a volume mounted here inherits the node owner.
RUN mkdir -p /data && chown node:node /data
WORKDIR /app/server
# No root at runtime: the game only reads its files (tsx keeps its cache in /tmp) and
# writes nothing but the history in /data.
USER node
CMD ["npx", "tsx", "src/index.ts"]
