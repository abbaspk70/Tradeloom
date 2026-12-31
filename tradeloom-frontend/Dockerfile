# The frontend image: Next.js standalone server on port 4010.
# The build context is the repo root (npm workspaces: root lockfile + packages/contracts and packages/brand):
#   docker build -f tradeloom-frontend/Dockerfile -t tradeloom-frontend .
# docker-compose.prod.yml builds it. NEXT_PUBLIC_API_URL is fixed at build time;
# the default /api means "the gateway on the same address", routed by the reverse proxy,
# so one image serves any domain.

FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/brand/package.json packages/brand/
COPY tradeloom-platform/package.json tradeloom-platform/
COPY tradeloom-frontend/package.json tradeloom-frontend/
COPY tradeloom-website/package.json tradeloom-website/

RUN npm ci -w tradeloom-frontend

COPY packages/contracts packages/contracts
COPY packages/brand packages/brand
COPY tradeloom-frontend tradeloom-frontend

ARG NEXT_PUBLIC_API_URL=/api
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1

WORKDIR /app/tradeloom-frontend
RUN npm run build

# Runtime: the traced server and its files only, no node_modules install
FROM node:22-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=4010

COPY --from=builder --chown=node:node /app/tradeloom-frontend/.next/standalone ./
COPY --from=builder --chown=node:node /app/tradeloom-frontend/.next/static ./tradeloom-frontend/.next/static
COPY --from=builder --chown=node:node /app/tradeloom-frontend/public ./tradeloom-frontend/public

USER node
EXPOSE 4010

CMD ["node", "tradeloom-frontend/server.js"]
