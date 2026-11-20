# Images: where they live, uploads, one copy on Cloudinary

Status: decided 2026-11-20 (where images live, the page override, removing the service image, signed direct upload). Steps 1 and 2 done 2026-11-20; steps 3–5 open.

## Today (2026-11-20)

- An image is a web address in a column: `Entity.image`, `Node.image` (+ `imageAltText`), `Service.image`; `NodeGroup.iconUrl` is a menu icon. Nothing uploads a file: the forms take a typed address.
- **Forms** store the address as typed. **CSV imports** check it (`ImageUrlSchema`) and queue a copy to Cloudinary (`queueImageUpload` → image-service `IMAGE_QUEUE_UPLOAD`: Cloudinary fetches the address itself, `uploader.upload(sourceUrl)`, public id = slug, folder per tenant); when the copy is done, `ENTITY_UPDATE_IMAGE` / `NODE_UPDATE_IMAGE` write the Cloudinary address and publish an update.
- **Store (phoneneed.se mappings):** `entities` metaobject `image` ← entity `image`, `category` metaobject `image` ← `entity.image` (both `shopify_image_gid`: uploaded to Shopify Files once per address, remembered as a `SyncResource` of type `image`), collection `image` ← `entity.image` (address sent as `image.src`, Shopify fetches it). An entity's image change re-syncs its pages, parent, children and services (dependent rules copy `image`).
- **Dev data:** 454 of 454 entities have an image, all on Cloudinary; 454 Shopify files, one per address; 0 of 1,009 nodes and 0 of 549 services have their own image.

### Gaps

1. The forms cannot remove an image: an emptied field sends nothing (entity and node update keep the old value); only an import's `-` clears it.
2. A typed address is never copied to Cloudinary: it is stored as is and breaks when its site removes the file.
3. ~~An import with an address not on Cloudinary uploads two Shopify files~~ (wrong: the import sent no event for such a row and left it to the write-back). What it did instead: a row whose copy failed never synced its other changes (a new entity never reached the store), and the write-back's `previous` already held the import's changes, so pages copying a renamed entity's name were not re-synced. Fixed in step 1.
4. Nothing is deleted: a replaced or removed image leaves its Shopify file, a deleted entity its Cloudinary copy.
5. The write-back after an import overwrites the image even when someone changed it while the copy ran.
6. A collection keeps its image when the record has none (an empty image is not sent); every collection save sends the address again (not checked whether Shopify downloads it again).
7. `Node.image` and `Service.image` are mapped nowhere; a page that had its own image would still show its entity's.

## Decisions (2026-11-20, the user)

| Record | Image | Notes |
|---|---|---|
| Entity | **Yes, the main one** | The thing shown (device photo, brand logo). Gets `imageAltText` like nodes |
| Node (page) | **Yes, an override** | A page with its own image shows it; otherwise its entity's |
| Service | **No: removed** | Its pages show its entity's image. The `image` source field stays and is filled from the entity, so a mapping to it (F3, `repair-page-data.md`) keeps working |
| Service type, entity variant, location, business logo | Not now | Each when a shop asks; `ui.icon` covers repair types |
| Node group | Unchanged | `iconUrl` is a menu icon |

Alt text: empty sends the record's name.

## Plan

1. **Clearing and one Cloudinary copy (gaps 1, 2, 3, 5).** An emptied form field sends `null` (entity image, node image and alt text). Create and update copy an address not on Cloudinary to Cloudinary before saving (image-service `IMAGE_UPLOAD_FROM_URL`: Cloudinary fetches it) and store the copy's address; an address that does not download or is not an image is a 400 naming it, and nothing is saved. The import keeps its background copy but saves and syncs every row at once (the image column is left as it was until the copy is written back, with its own update); the write-back (`ENTITY_UPDATE_IMAGE` / `NODE_UPDATE_IMAGE`) writes only while the record still has the image it had when the copy was queued (`expectedImage`), so an edit meanwhile wins. One rule for every path: `imageChange` / `imageToSave` (`@app/shared`); "on Cloudinary" is the host `res.cloudinary.com` (`isCloudinaryUrl`; the old substring check passed `https://site/cloudinary.com/x.jpg`). **Done 2026-11-20:** specs for the rule, the copy, both imports and the node service; throwaway stack (no Cloudinary account): a form address refused with its message and nothing saved, a Cloudinary address stored as is, image and alt text cleared, an import saved and synced both rows while their copies failed and retried, writing nothing back.
2. **Uploads in the form.** `ImageInput` (frontend `components/ui`, entity and page forms): upload or drop a file, or paste an address; Remove empties it. A file goes from the browser straight to Cloudinary: `POST /images/sign-upload` (`{ folder: 'entities' | 'nodes' }`) has image-service sign an upload into `<tenantId>/<folder>`, images only (`IMAGE_UPLOAD_FORMATS`); the browser checks the format and size (10 MB) first (`imageFileProblem`), posts the file with the signed fields (`imageApi.upload`) and puts the returned address in the field; the record stores it on save. Cloudinary refuses a signature after an hour; the API secret never leaves image-service, and without an account key signing is a 503 the field shows. "The tenant's own image" (stored as is) is now an address on our account (`CLOUDINARY_CLOUD_NAME`, also given to entity- and node-service) under the tenant's folder (`isTenantImage`); any other address, another account's or another tenant's included, is copied, so a tenant never depends on an image it does not own (and step 4 can delete safely). Addresses stored before stay until they are changed. **Done 2026-11-20:** specs (signing, the rule, the browser helpers); throwaway stack with a made-up account and no keys: signing needs a user and a known folder and says uploads are not set up, the tenant's own address is stored, another tenant's or account's is copied (refused there); browser: the field in both forms, a PDF refused before uploading, the signing error shown, Remove and save clear the image, a pasted address that cannot be copied shows the reason, no console errors. **Real upload 2026-11-20** (the user's go-ahead; throwaway stack with the real account): a PNG chosen in the entity form went from the browser to Cloudinary into the test tenant's `entities` folder, the preview showed it, saving stored that address unchanged (no second copy), no console errors; the image and the test tenant's folders were deleted from Cloudinary afterwards. Not run against the real account: step 1's copy of a pasted address (specs only).
   Still open from this step: an import whose background copy fails says so only in image-service's log; show it to the user (the import result or the Logs tab).
3. **Page override and removing the service image (gaps 6, 7).** A collection whose record has no image gets its image removed (moved here from step 1: it changes what the store gets). Sync data: a node's `image` / `imageAltText` are its own or else its entity's (resolved by `SourceDataService`), a service's `image` its entity's. phoneneed.se's `category` metaobject and collection mappings move from `entity.image` to `image`: while no page has its own image the output is identical (dry run first). The node and dependent rules re-sync a page when its entity's image changes and it has none of its own. Service image: out of the form, CSV, contracts and sync data first; the column is dropped by a later migration (code first, column after).
4. **Cleanup (gaps 3, 4).** When an image is replaced or its record deleted, remove the Cloudinary copy and the Shopify file once no record in the tenant uses that address. Shopify deletes: the first run produces the list for the user's approval.
5. **Thumbnails.** Lists and pickers show a small Cloudinary transformation instead of the full image.

Steps 3 and 4 change what the live store gets: throwaway stack → dry run → one-record live check → rollout, with the user's approval at each step.

## Found on the way (not images)

- The node form cannot clear its other optional fields either: parent, entity, group, type, title, texts and SEO are sent as `undefined` when emptied, so the old value stays (the entity form sends `null` for parent and type). Same fix as the image: send `null`.
