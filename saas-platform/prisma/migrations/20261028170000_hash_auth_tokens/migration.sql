-- Store refresh and password-reset tokens as SHA-256 hex digests instead of
-- plaintext (docs/tech-debt/data-encryption.md, phase 0). Existing tokens are
-- hashed in place with the same function the auth service uses (hashToken), so
-- current sessions and pending reset links keep working.
-- Plaintext tokens are UUIDs (36 chars); digests are 64 hex chars, so the
-- length check makes the migration safe to re-run.
UPDATE "RefreshToken"
SET "token" = encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE length("token") = 36;

UPDATE "PasswordResetToken"
SET "token" = encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE length("token") = 36;
