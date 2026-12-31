# Single image definition for every backend service.
# The build context is the repo root (npm workspaces: root lockfile + packages/contracts and packages/brand).
# Pick the service with the APP build arg, e.g. from the repo root:
#   docker build -f tradeloom-platform/Dockerfile --build-arg APP=entity-service -t tradeloom-entity-service .
# docker-compose.yml builds all of them from this file; the builder stage is
# shared, so the monorepo is only compiled once.

# Workspace manifests only, so dependency layers are cached until they change
FROM node:22-alpine AS manifests

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/brand/package.json packages/brand/
COPY tradeloom-platform/package.json tradeloom-platform/
COPY tradeloom-frontend/package.json tradeloom-frontend/
COPY tradeloom-website/package.json tradeloom-website/

# Build stage: install backend deps, generate Prisma client, compile all apps
FROM manifests AS builder

RUN npm ci -w tradeloom-platform

COPY packages/contracts packages/contracts
COPY packages/brand packages/brand
COPY tradeloom-platform tradeloom-platform

WORKDIR /app/tradeloom-platform

# prisma.config.ts requires DATABASE_URL; generate never connects, so a placeholder is enough
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
  && npm run build:all

# Production dependencies only, plus the Prisma client generated in the builder.
# --omit=optional also drops "devOptional" packages: the prisma CLI and typescript
# are optional peers of @prisma/client and would otherwise ship (~150 MB).
FROM manifests AS prod-deps

RUN npm ci -w tradeloom-platform --omit=dev --omit=optional && mkdir -p tradeloom-platform/node_modules

COPY --from=builder /app/node_modules/.prisma node_modules/.prisma

# Runtime stage for one service
FROM node:22-alpine AS runtime

ARG APP
RUN test -n "$APP" || (echo "Build arg APP is required (e.g. APP=api-gateway)" && false)

WORKDIR /app/tradeloom-platform

ENV NODE_ENV=production

# Dependencies are hoisted to /app/node_modules; a few may stay in the workspace's own
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=prod-deps /app/tradeloom-platform/node_modules /app/tradeloom-platform/node_modules
COPY --from=builder /app/tradeloom-platform/dist/apps/${APP} ./dist

USER node

CMD ["node", "dist/main.js"]
