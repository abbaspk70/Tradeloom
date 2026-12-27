# Image Service — CLAUDE.md

## Overview

Stateless image management service backed by **Cloudinary**. Handles image uploads, transformations, and deletions. Does not use a database — all persistence is on Cloudinary.

## Port

```
4005 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | The shop's image files at Cloudinary (`<tenantId>/entities`, `<tenantId>/nodes`) and the `image-upload` queue (imports' background copies, their failures). No database |
| **Takes in** | TCP from the gateway, entity-service and node-service; jobs on its own `image-upload` queue |
| **Reads, never writes** | Cloudinary's listing of the tenant's folder; its queue's failed jobs (only the tenant's own are listed or dismissed) |
| **Answers (TCP)** | `IMAGE_*` (upload from an address, sign a browser upload, queue uploads, info, delete, the tenant's files, copy failures) |
| **Calls** | The Cloudinary API (`CLOUDINARY_*`; without key and secret the routes needing them are a 503). Writes a copied image's address back over TCP with `ENTITY_UPDATE_IMAGE` / `NODE_UPDATE_IMAGE` and `expectedImage` (the allowed exception to the no-TCP rule), applied only while the record still has that image |
| **Never** | Stores which record uses an image (entity- and node-service keep the address); touches a file outside the job's tenant folder; deletes a file except on request (`IMAGE_DELETE`, from Settings → Image storage's selection); a record's new image replaces its old one in place (same public id, `overwrite`) |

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
- `ImageQueueService` uses BullMQ for async processing of large batches. A copy that fails all 3 attempts stays in the queue's failed set for 30 days (`removeOnFail.age`); `IMAGE_COPY_FAILURES` lists the tenant's (newest first, up to 100, read from the last 1,000 failed jobs of all tenants) with the record's name (`ImageUploadJob.recordName`, sent by the imports) and the reason, `IMAGE_COPY_FAILURE_DISMISS` removes one of the tenant's own (404 otherwise). Gateway: `GET /images/copy-failures?resourceType=`, `DELETE /images/copy-failures/:id`
- `IMAGE_LIST_TENANT`: every image in the tenant's folder (Admin API `resources` by prefix, 500 per page; a 503 without an account key), for entity-service's unused-images report (Settings → Image storage)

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
