# Image Service — CLAUDE.md

## Overview

Stateless image management service backed by **Cloudinary**. Handles image uploads, transformations, and deletions. Does not use a database — all persistence is on Cloudinary.

## Port

```
4005 (TCP — internal only)
```

## Responsibilities

- Upload images to Cloudinary (with folder organisation by tenant)
- Generate transformed/optimised image URLs
- Delete images from Cloudinary
- Return Cloudinary public URLs for storage in other services

## Source Structure

```
src/
  image.module.ts          # Registers CloudinaryProvider; no PrismaModule
  image.controller.ts      # TCP message handlers
  image.service.ts         # Cloudinary SDK operations
  image-queue.service.ts   # Async/queued image processing (BullMQ)
  cloudinary.provider.ts   # Cloudinary client configuration
  main.ts
```

## Key Design Points

- **No Prisma** — this service is completely stateless; image URLs are stored in the calling service (entity-service or node-service)
- `CloudinaryProvider` reads `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` from environment
- Images are organised by tenant in Cloudinary folders: `{tenantId}/{folder}/{slug}` (`entities`, `nodes`); a record keeps one image there (`overwrite`), a new one gets a new version in its address
- `IMAGE_UPLOAD_FROM_URL`: Cloudinary fetches the address itself (entity and node create/update call it before saving, `imageToSave` in `@app/shared`). `IMAGE_QUEUE_UPLOAD` (imports): the worker copies in the background and writes back through `ENTITY_UPDATE_IMAGE` / `NODE_UPDATE_IMAGE` with `expectedImage`, which the record applies only while it still has that image
- `IMAGE_SIGN_UPLOAD` (`POST /images/sign-upload`): signs one browser upload into `<tenantId>/<folder>` (`entities`, `nodes`), image formats only; the browser sends the file to Cloudinary itself. The API secret never leaves this service; without the account's key and secret it is a 503
- `ImageQueueService` uses BullMQ for async processing of large batches

## Message Patterns

| Pattern              | Description                               |
|----------------------|-------------------------------------------|
| `IMAGE.UPLOAD`       | Upload base64/buffer, return public URL   |
| `IMAGE.DELETE`       | Delete by Cloudinary public ID            |
| `IMAGE.GET_URL`      | Generate a transformation URL            |

## Key Environment Variables

```
CLOUDINARY_CLOUD_NAME
CLOUDINARY_API_KEY
CLOUDINARY_API_SECRET
```

## Development

```bash
# From tradeloom-platform/
npm run start:image:dev
```
