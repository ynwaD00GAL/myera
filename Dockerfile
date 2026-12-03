# syntax=docker/dockerfile:1
# MyEra web image: Next.js standalone server. Built by GitHub Actions, run on Unraid.
ARG NODE_VERSION=26-alpine

FROM node:${NODE_VERSION} AS base
RUN npm install -g pnpm@12.26.0 --allow-scripts=pnpm
WORKDIR /repo

# 1) Install dependencies (cached unless manifests or lockfile change)
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

# 2) Build
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @myera/web build

# 3) Minimal runtime image: only the traced standalone output
FROM node:${NODE_VERSION} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
