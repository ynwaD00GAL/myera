# syntax=docker/dockerfile:1
# MyEra images, built by GitHub Actions and run on Unraid:
#   --target web     Next.js standalone server   -> ghcr.io/ynwad00gal/myera-web
#   --target worker  data worker (TypeScript run directly by Node) -> ghcr.io/ynwad00gal/myera-worker
ARG NODE_VERSION=26-alpine

FROM node:${NODE_VERSION} AS base
RUN npm install -g pnpm@12.26.0 --allow-scripts=pnpm
WORKDIR /repo

# Workspace manifests only, so dependency layers stay cached until they change.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/sources/package.json packages/sources/
COPY packages/stats/package.json packages/stats/

# ---------- web ----------
FROM manifests AS web-deps
RUN pnpm install --frozen-lockfile --filter "@myera/web..."

FROM web-deps AS web-build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @myera/web build

# ---------- worker ----------
# Production dependencies of the worker and the workspace packages it uses.
# Workspace packages stay symlinks to /app/packages, outside node_modules, which
# is what lets Node run their .ts files directly.
FROM manifests AS worker-deps
RUN pnpm install --frozen-lockfile --prod --filter "@myera/worker..."

FROM node:${NODE_VERSION} AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=worker-deps --chown=node:node /repo ./
COPY --chown=node:node packages ./packages
COPY --chown=node:node apps/worker ./apps/worker
USER node
WORKDIR /app/apps/worker
CMD ["node", "src/cli.ts", "serve"]

# ---------- web runtime (default target, kept last) ----------
FROM node:${NODE_VERSION} AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=web-build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
