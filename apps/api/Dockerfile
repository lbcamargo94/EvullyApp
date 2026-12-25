# syntax=docker/dockerfile:1
# Evully API image (BACKEND.md §12). Build from the repository root:
#   docker build -f apps/api/Dockerfile -t evully-api .
# Runs the bundled API (apps/api/scripts/build.mjs) on Node 22 as a non-root user.

FROM node:22-alpine AS base
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false
WORKDIR /app

# The whole workspace is needed for npm ci to match the lockfile; only the
# API's dependencies are installed.
FROM base AS build
COPY . .
RUN npm ci --workspace @evully/api --ignore-scripts \
 && npm run build --workspace @evully/api

FROM base AS deps
COPY . .
RUN npm ci --workspace @evully/api --omit=dev --ignore-scripts \
 && mkdir -p apps/api/node_modules

FROM base AS runtime
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3000
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${API_PORT}/health/live" > /dev/null || exit 1
# `node apps/api/dist/migrate.js` applies the migrations (the compose `migrate` service).
CMD ["node", "--enable-source-maps", "apps/api/dist/main.js"]
