# The public website's image: Next.js standalone server on port 4013.
# The build context is the repo root (npm workspaces: root lockfile + packages/contracts and packages/brand):
#   docker build -f tradeloom-website/Dockerfile -t tradeloom-website .
# Built by GitHub Actions (docker-bake.hcl, target website). WEBSITE_BASE_PATH is fixed at
# build time: /preview for the review copy on the app's address (deploy/Caddyfile).
# The pages are rendered per request (each response its own Content-Security-Policy nonce,
# src/proxy.ts); the plans' prices come from the gateway inside the network (WEBSITE_API_URL)
# and are kept for an hour, as are our company details (GET /company: the footer, the contact
# page's address; without one the contact page offers only the chat). NEXT_PUBLIC_CHAT_KEY: our own
# chat on every page (a chat-only shop of ours; the key is public, it is in every page).

FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/brand/package.json packages/brand/
COPY tradeloom-platform/package.json tradeloom-platform/
COPY tradeloom-frontend/package.json tradeloom-frontend/
COPY tradeloom-website/package.json tradeloom-website/

RUN npm ci -w tradeloom-website

COPY packages/contracts packages/contracts
COPY packages/brand packages/brand
COPY tradeloom-website tradeloom-website

ARG WEBSITE_BASE_PATH=
ARG NEXT_PUBLIC_WEBSITE_PREVIEW=
ARG NEXT_PUBLIC_CHAT_KEY=
ENV WEBSITE_BASE_PATH=${WEBSITE_BASE_PATH} \
    NEXT_PUBLIC_WEBSITE_PREVIEW=${NEXT_PUBLIC_WEBSITE_PREVIEW} \
    NEXT_PUBLIC_CHAT_KEY=${NEXT_PUBLIC_CHAT_KEY} \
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
