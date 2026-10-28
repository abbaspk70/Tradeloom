# Multi-stage Dockerfile for NestJS Microservices
# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY prisma ./prisma/

# Install dependencies
RUN npm ci

# Generate Prisma Client
RUN npx prisma generate

# Copy source code
COPY . .

# Build all applications
RUN npm run build:all

# Production stage for API Gateway
FROM node:20-alpine AS api-gateway

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist/apps/api-gateway ./dist
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma

# Generate Prisma Client in production image
RUN npx prisma generate

EXPOSE 4000

CMD ["node", "dist/main.js"]

# Production stage for Auth Service
FROM node:20-alpine AS auth-service

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist/apps/auth-service ./dist
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma

RUN npx prisma generate

EXPOSE 4002

CMD ["node", "dist/main.js"]

# Production stage for Tenant Service
FROM node:20-alpine AS tenant-service

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist/apps/tenant-service ./dist
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma

RUN npx prisma generate

EXPOSE 4001

CMD ["node", "dist/main.js"]

