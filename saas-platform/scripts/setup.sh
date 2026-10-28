#!/bin/bash

# Setup script for Multi-Tenant SaaS Platform

echo "🚀 Setting up Multi-Tenant SaaS Platform..."

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker and try again."
    exit 1
fi

# Start PostgreSQL
echo "📦 Starting PostgreSQL container..."
npm run docker:dev

# Wait for PostgreSQL to be ready
echo "⏳ Waiting for PostgreSQL to be ready..."
sleep 5

# Run Prisma migrations
echo "🔄 Running database migrations..."
npx prisma migrate dev --name init

# Generate Prisma client
echo "🔧 Generating Prisma client..."
npx prisma generate

echo "✅ Setup complete!"
echo ""
echo "To start the services, run:"
echo "  npm run start:all"
echo ""
echo "Or to run in Docker:"
echo "  npm run docker:build"
echo "  npm run docker:up"
echo ""
echo "API Gateway will be available at: http://localhost:4000"
echo "Prisma Studio: npm run prisma:studio"

