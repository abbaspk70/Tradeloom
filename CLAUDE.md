# CLAUDE.md

## Project Overview

Multi-tenant SaaS platform — a monorepo with a NestJS microservices backend (`saas-platform/`) and a Next.js frontend (`saas-frontend/`). The platform manages hierarchical entities, content nodes, services, and external e-commerce integrations (Shopify, WooCommerce).

## Tech Stack

- **Backend**: NestJS 11, TypeScript 5.7, Prisma 7 (PostgreSQL), BullMQ (Redis), Cloudinary
- **Frontend**: Next.js 16, React 19, Tailwind CSS 4, TypeScript 5
- **Infrastructure**: Docker Compose, one shared multi-stage Dockerfile (`--build-arg APP=<service>`)

## Repository Structure

```
saas-platform/           # Backend monorepo
  apps/
    api-gateway/         # Port 4000 — routes to services via TCP, enforces JWT/tenant guards
    auth-service/        # Port 4002 — JWT auth, refresh tokens, password resets
    tenant-service/      # Port 4001 — tenant/org management
    entity-service/      # Port 4003 — entities, attributes, variants, hierarchies
    node-service/        # Port 4004 — content nodes, SEO, hierarchical content
    image-service/       # Port 4005 — Cloudinary image management
    service-service/     # Port 4006 — service templates and instances
    integration-service/ # Port 4007 — external platform sync, collection rules
  libs/shared/           # Shared DTOs, interfaces, constants, events, Prisma utils
  prisma/                # Schema and migrations

saas-frontend/           # Next.js frontend
  src/app/               # App Router — (auth) and (dashboard) route groups
  src/components/        # Feature-based component folders + ui/
  src/contexts/          # AuthContext
  src/lib/               # Utility functions
  src/types/             # TypeScript type definitions
```

## Common Commands

### Backend (`saas-platform/`)

```bash
npm run start:all              # Start all services concurrently (dev/watch)
npm run start:gateway:dev      # Start individual service in watch mode
npm run build:all              # Build all services
npm run test                   # Jest unit tests
npm run lint                   # ESLint with auto-fix
npm run format                 # Prettier
npm run prisma:migrate         # Run database migrations
npm run db:push                # Push schema to DB without migration
npm run prisma:studio          # Open Prisma Studio GUI
npm run docker:dev             # Dev compose (DB + Redis)
npm run docker:up              # Full stack: DB, Redis, migrations, all 8 services (gateway on 4000; needs JWT_SECRET)
```

### Frontend (`saas-frontend/`)

```bash
npm run dev                    # Next.js dev server
npm run build                  # Production build
npm run lint                   # ESLint
```

## Architecture Notes

- **Microservices communicate via NestJS TCP transport**, not HTTP. Services inject clients using `@Inject(SERVICES.SERVICE_NAME)`.
- **Multi-tenancy enforced at DB level**: every model has a `tenantId` field. All queries must filter by tenant.
- **Authentication**: JWT-based with `passport-jwt`. Custom decorators `@GetUser()` and `@GetTenant()`. Guards: `JwtAuthGuard`, `TenantGuard` applied globally at the gateway.
- **Shared library** (`libs/shared/`): DTOs, interfaces, constants shared across all services. Import via `@app/shared`.
- **Hierarchical data**: Both Entity and Node models support parent-child relationships.
- **Async processing**: BullMQ + Redis for sync jobs and integration tasks.
- **Two-stage sync**: Bulk sync runs in Stage 1 (create/update resources) → Stage 2 (build GID relationships). See `integration-service/CLAUDE.md` for details.
- **Collection rules**: Smart collection rules on Shopify are managed via `CollectionRuleSetTemplate` (tenant-wide defaults) and `CollectionRuleOverride` (per-resource overrides). Overrides take full precedence.
- **Per-service CLAUDE.md files**: Each microservice and the frontend has its own CLAUDE.md with detailed architecture notes.

## Code Conventions

- **TypeScript strict mode** with strict null checks
- **Single quotes**, trailing commas on all (Prettier)
- **ESLint**: TypeScript ESLint with type checking, no `any` allowed
- **NestJS module pattern**: Module → Controller → Service per feature
- **DTOs**: `class-validator` for validation, `class-transformer` for serialization; shared DTOs go in `libs/shared/src/dto/`
- **Frontend**: App Router file-based routing, feature-based component folders, Context API for auth state
- **Naming**: kebab-case for files, PascalCase for classes/components, camelCase for variables/functions

## Database

PostgreSQL with Prisma ORM. Schema at `saas-platform/prisma/schema.prisma`.

Key models: Tenant, User, EntityType, Entity, EntityAttribute, AttributeValue, EntityVariant, NodeType, Node, NodeGroup, ServiceTemplate, Service, ExternalConnection, SyncResource, SyncJob, BulkSyncOperation, MappingSet, FieldMapping, IntegrationLog, SyncTargetConfig, CollectionRuleSetTemplate, CollectionRuleOverride.

Unique constraints are scoped per tenant (e.g., `@@unique([tenantId, slug])`).

## Environment

See `saas-platform/.env.example` for all 45+ config variables. Key groups: DATABASE_URL, service host/port pairs, JWT secrets/expiry, Cloudinary credentials, CORS origins, Redis config.
