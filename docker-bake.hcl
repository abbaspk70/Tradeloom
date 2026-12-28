# Every image the server runs, built once in GitHub Actions (.github/workflows/images.yml)
# and pulled by deploy/update.sh (docs/tech-debt/prebuilt-images.md). One registry package,
# a tag per image and commit: ghcr.io/abbaspk70/tradeloom:<image>-<commit sha>.
#
#   TAG=$(git rev-parse HEAD) docker buildx bake --print   # what would be built
#   TAG=test docker buildx bake api-gateway --load         # one image, locally
#
# The frontend and the connector keep real file times: Next.js serves public files
# (chat-widget.js) with an ETag made from size and time.
#
# The images hold only the repository's source (no secret: every secret comes from the
# server's .env at run time; the build values are the frontend's NEXT_PUBLIC_API_URL=/api and
# the website's path and preview flag).

variable "REGISTRY" {
  default = "ghcr.io/abbaspk70/tradeloom"
}

# The commit; the workflow passes github.sha
variable "TAG" {
  default = "dev"
}

# "true" in the workflow: push to the registry, with the layer cache there too
# (tags cache-<scope>; mode=max keeps the builder stage's layers)
variable "PUBLISH" {
  default = ""
}

# Backend files get this fixed time (2026-01-01) instead of the build's: an image whose
# files did not change keeps its id, so only the services that changed restart
variable "FIXED_TIME" {
  default = "1767225600"
}

function "image" {
  params = [name]
  result = ["${REGISTRY}:${name}-${TAG}"]
}

function "cache_from" {
  params = [scope]
  result = PUBLISH == "true" ? ["type=registry,ref=${REGISTRY}:cache-${scope}"] : []
}

function "cache_to" {
  params = [scope]
  result = PUBLISH == "true" ? ["type=registry,ref=${REGISTRY}:cache-${scope},mode=max,image-manifest=true,oci-mediatypes=true"] : []
}

function "push" {
  params = [fixed_time]
  result = PUBLISH == "true" ? [fixed_time ? "type=registry,rewrite-timestamp=true" : "type=registry"] : []
}

group "default" {
  targets = ["backend", "migrate", "frontend", "mcp-server", "website"]
}

target "_common" {
  context   = "."
  platforms = ["linux/amd64"]
  # No attestations: they carry the build's time, and the server's image store (containerd)
  # names an image by its manifest, so an unchanged service would still get a new image
  attest = ["type=provenance,disabled=true", "type=sbom,disabled=true"]
  labels = {
    "org.opencontainers.image.source" = "https://github.com/abbaspk70/Tradeloom"
  }
}

# The eleven services from the shared Dockerfile; the builder stage is built once for all
target "backend" {
  inherits = ["_common"]
  name     = app
  matrix = {
    app = [
      "tenant-service", "auth-service", "entity-service", "node-service", "image-service",
      "service-service", "integration-service", "notification-service", "chat-service",
      "billing-service", "api-gateway",
    ]
  }
  dockerfile = "tradeloom-platform/Dockerfile"
  target     = "runtime"
  args       = { APP = app, SOURCE_DATE_EPOCH = FIXED_TIME }
  tags       = image(app)
  output     = push(true)
  cache-from = cache_from("backend")
  # One writer per scope: the gateway's export (mode=max) holds the shared builder and
  # dependency layers; the other services add only their own dist
  cache-to = app == "api-gateway" ? cache_to("backend") : []
}

# Applies the migrations (npx prisma migrate deploy): the builder stage has the Prisma CLI
target "migrate" {
  inherits   = ["_common"]
  dockerfile = "tradeloom-platform/Dockerfile"
  target     = "builder"
  args       = { SOURCE_DATE_EPOCH = FIXED_TIME }
  tags       = image("migrate")
  output     = push(true)
  cache-from = cache_from("backend")
}

target "frontend" {
  inherits   = ["_common"]
  dockerfile = "tradeloom-frontend/Dockerfile"
  args       = { NEXT_PUBLIC_API_URL = "/api" }
  tags       = image("frontend")
  output     = push(false)
  cache-from = cache_from("frontend")
  cache-to   = cache_to("frontend")
}

target "mcp-server" {
  inherits   = ["_common"]
  dockerfile = "packages/mcp-server/Dockerfile"
  tags       = image("mcp-server")
  output     = push(false)
  cache-from = cache_from("mcp-server")
  cache-to   = cache_to("mcp-server")
}

# The public website's review copy, served at /preview on the app's address (deploy/Caddyfile;
# docs/design/go-to-market.md → M1); its own domain gets a build without the path later
target "website" {
  inherits   = ["_common"]
  dockerfile = "tradeloom-website/Dockerfile"
  args       = { WEBSITE_BASE_PATH = "/preview", NEXT_PUBLIC_WEBSITE_PREVIEW = "true" }
  tags       = image("website")
  output     = push(false)
  cache-from = cache_from("website")
  cache-to   = cache_to("website")
}
