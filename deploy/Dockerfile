# lunas-server: the API, the testnet watcher and the built pages (apps/web at /, apps/g2 at /g2/) on one origin (PRD §4.1).
# Built by deploy/deploy.sh from a clean `git archive HEAD` with ~/bin/bina-imej.sh (Depot). No secret enters the image:
# state/ (secrets.env) and data/ (SQLite) are bind mounts at run time (deploy/compose.yaml).
FROM node:22-bookworm-slim AS bina
# better-sqlite3 normally downloads a prebuilt binary; the toolchain is only the fallback when it cannot.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY apps/g2/package.json apps/g2/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
# Empty for the hosted image (the glasses app calls links.public_origin). demo/run.sh sets it to the local origin.
ARG LUNAS_API_ORIGIN=""
RUN LUNAS_API_ORIGIN="$LUNAS_API_ORIGIN" npm run build --silent && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=bina /app/package.json ./
COPY --from=bina /app/node_modules ./node_modules
COPY --from=bina /app/packages/shared/package.json packages/shared/
COPY --from=bina /app/packages/shared/dist packages/shared/dist
COPY --from=bina /app/server/package.json server/
COPY --from=bina /app/server/dist server/dist
COPY --from=bina /app/apps/web/dist apps/web/dist
COPY --from=bina /app/apps/g2/dist apps/g2/dist
COPY config config
COPY locales locales
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/dist/main.js"]
