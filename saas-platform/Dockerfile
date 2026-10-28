# Single image definition for every backend service.
# The build context is the repo root (npm workspaces: root lockfile + packages/contracts).
# Pick the service with the APP build arg, e.g. from the repo root:
#   docker build -f saas-platform/Dockerfile --build-arg APP=entity-service -t saas-entity-service .
# docker-compose.yml builds all of them from this file; the builder stage is
# shared, so the monorepo is only compiled once.

# Workspace manifests only, so dependency layers are cached until they change
FROM node:22-alpine AS manifests

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY saas-platform/package.json saas-platform/
COPY saas-frontend/package.json saas-frontend/

# Build stage: install backend deps, generate Prisma client, compile all apps
FROM manifests AS builder

RUN npm ci -w saas-platform

COPY packages/contracts packages/contracts
COPY saas-platform saas-platform

WORKDIR /app/saas-platform

# prisma.config.ts requires DATABASE_URL; generate never connects, so a placeholder is enough
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
  && npm run build:all

# Production dependencies only, plus the Prisma client generated in the builder.
# --omit=optional also drops "devOptional" packages: the prisma CLI and typescript
# are optional peers of @prisma/client and would otherwise ship (~150 MB).
FROM manifests AS prod-deps

RUN npm ci -w saas-platform --omit=dev --omit=optional && mkdir -p saas-platform/node_modules

COPY --from=builder /app/node_modules/.prisma node_modules/.prisma

# Runtime stage for one service
FROM node:22-alpine AS runtime

ARG APP
RUN test -n "$APP" || (echo "Build arg APP is required (e.g. APP=api-gateway)" && false)

WORKDIR /app/saas-platform

ENV NODE_ENV=production

# Dependencies are hoisted to /app/node_modules; a few may stay in the workspace's own
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=prod-deps /app/saas-platform/node_modules /app/saas-platform/node_modules
COPY --from=builder /app/saas-platform/dist/apps/${APP} ./dist

USER node

CMD ["node", "dist/main.js"]
