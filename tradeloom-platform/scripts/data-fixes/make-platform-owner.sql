-- Makes one person Tradeloom's operator (super admin): they see Signups and approve
-- new shops (docs/design/signup-approval.md). No screen gives this role, on purpose.
-- The email is a psql variable, never written into this file (the repository is public):
--
--   docker exec -i tradeloom-postgres psql -U postgres -d tradeloom -v ON_ERROR_STOP=1 \
--     -v email='person@example.com' < scripts/data-fixes/make-platform-owner.sql
--
-- The person signs in again afterwards (the role is read on every request; the
-- screens read it at sign-in). Undo: the same with SUPER_ADMIN → TENANT_ADMIN.
BEGIN;

-- The email for the check below (psql variables do not reach a DO block)
SELECT set_config('tradeloom.owner_email', :'email', true);

UPDATE "User"
SET role = 'SUPER_ADMIN', "updatedAt" = now()
WHERE email = :'email' AND "isActive" AND role = 'TENANT_ADMIN';

-- Exactly the one person, in an approved shop; otherwise nothing is kept
DO $$
BEGIN
  IF (SELECT count(*) FROM "User" u JOIN "Tenant" t ON t.id = u."tenantId"
      WHERE u.email = current_setting('tradeloom.owner_email')
        AND u.role = 'SUPER_ADMIN' AND t.approval = 'approved') <> 1 THEN
    RAISE EXCEPTION 'No active admin with that email in an approved shop: nothing changed';
  END IF;
END $$;

SELECT u.email, u.role, t.slug FROM "User" u JOIN "Tenant" t ON t.id = u."tenantId"
WHERE u.role = 'SUPER_ADMIN';

COMMIT;
