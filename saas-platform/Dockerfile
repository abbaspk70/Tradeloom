# Single image definition for every backend service.
# Pick the service with the APP build arg, e.g.:
#   docker build --build-arg APP=entity-service -t saas-entity-service .
# docker-compose.yml builds all of them from this file; the builder stage is
# shared, so the monorepo is only compiled once.

# Build stage: install deps, generate Prisma client, compile all apps
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json prisma.config.ts ./
COPY prisma ./prisma/

RUN npm ci

COPY . .

# prisma.config.ts requires DATABASE_URL; generate never connects, so a placeholder is enough
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
  && npm run build:all

# Production dependencies only (generated Prisma client is kept)
FROM builder AS prod-deps

RUN npm prune --omit=dev

# Runtime stage for one service
FROM node:22-alpine AS runtime

ARG APP
RUN test -n "$APP" || (echo "Build arg APP is required (e.g. APP=api-gateway)" && false)

WORKDIR /app

ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist/apps/${APP} ./dist

USER node

CMD ["node", "dist/main.js"]
