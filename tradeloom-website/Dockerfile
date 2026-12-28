# The public website's image: Next.js standalone server on port 4013.
# The build context is the repo root (npm workspaces: root lockfile + packages/contracts):
#   docker build -f tradeloom-website/Dockerfile -t tradeloom-website .
# Built by GitHub Actions (docker-bake.hcl, target website). WEBSITE_BASE_PATH is fixed at
# build time: /preview for the review copy on the app's address (deploy/Caddyfile).
# The pages are built ahead with the plans' prices from the live GET /plans (public); at run
# time they are refreshed hourly from the gateway inside the network (WEBSITE_API_URL).

FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY tradeloom-platform/package.json tradeloom-platform/
COPY tradeloom-frontend/package.json tradeloom-frontend/
COPY tradeloom-website/package.json tradeloom-website/

RUN npm ci -w tradeloom-website

COPY packages/contracts packages/contracts
COPY tradeloom-website tradeloom-website

ARG WEBSITE_BASE_PATH=
ARG NEXT_PUBLIC_WEBSITE_PREVIEW=
ENV WEBSITE_BASE_PATH=${WEBSITE_BASE_PATH} \
    NEXT_PUBLIC_WEBSITE_PREVIEW=${NEXT_PUBLIC_WEBSITE_PREVIEW} \
    NEXT_TELEMETRY_DISABLED=1

WORKDIR /app/tradeloom-website
RUN npm run build

# Runtime: the traced server and its files only, no node_modules install
FROM node:22-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=4013

COPY --from=builder --chown=node:node /app/tradeloom-website/.next/standalone ./
COPY --from=builder --chown=node:node /app/tradeloom-website/.next/static ./tradeloom-website/.next/static

USER node
EXPOSE 4013

CMD ["node", "tradeloom-website/server.js"]
