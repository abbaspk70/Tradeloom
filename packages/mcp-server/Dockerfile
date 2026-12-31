# The hosted connector (docs/design/content-agent.md 4a): one bundled file on Node,
# OAuth for Claude plus the MCP endpoint, port 4011 inside the server's network only
# (Caddy routes /mcp, /authorize, /token, /register, /revoke and the OAuth metadata here).
# The build context is the repo root (npm workspaces):
#   docker build -f packages/mcp-server/Dockerfile -t tradeloom-mcp .

FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/brand/package.json packages/brand/
COPY packages/mcp-server/package.json packages/mcp-server/
COPY tradeloom-platform/package.json tradeloom-platform/
COPY tradeloom-frontend/package.json tradeloom-frontend/
COPY tradeloom-website/package.json tradeloom-website/

# contracts is bundled from source: its workspace link is needed too
RUN npm ci -w @tradeloom/mcp-server -w @tradeloom/contracts

COPY packages/contracts packages/contracts
COPY packages/mcp-server packages/mcp-server

RUN npm run build -w @tradeloom/mcp-server

# Runtime: the bundle only (express, the SDK and zod are inside it)
FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production PORT=4011

COPY --from=builder --chown=node:node /app/packages/mcp-server/dist/http.mjs ./http.mjs

USER node
EXPOSE 4011
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4011/health > /dev/null || exit 1
CMD ["node", "http.mjs"]
