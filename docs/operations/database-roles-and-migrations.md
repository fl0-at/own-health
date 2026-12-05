# Database roles and migrations

## Roles

The first start of the database container creates four roles
(`infra/postgres/initdb/10-ownhealth-roles.sh`). Role grants and revokes are
applied by the shared, idempotent SQL policy
`infra/postgres/initdb/20-ownhealth-role-privileges.sql`, which is also run by
the backup-role upgrade and restore flows:

| Role                 | Password variable                 | Used by                      | May do                                            |
| -------------------- | --------------------------------- | ---------------------------- | ------------------------------------------------- |
| `postgres`           | `OWNHEALTH_DB_SUPERUSER_PASSWORD` | the database container only  | everything; for maintenance through `docker exec` |
| `ownhealth_migrator` | `OWNHEALTH_DB_MIGRATOR_PASSWORD`  | the one-shot `migrate` job   | create and alter objects in schema `public`       |
| `ownhealth_app`      | `OWNHEALTH_DB_APP_PASSWORD`       | web application, `admin` CLI | read and write rows; **no** schema changes        |
| `ownhealth_backup`   | `OWNHEALTH_DB_BACKUP_PASSWORD`    | one-shot backup container    | read rows and sequences; **no** writes or DDL     |

The runtime role cannot create, alter, drop or truncate tables, cannot create roles or
databases, and cannot read or change the migration history. New tables created by later
migrations become accessible to it automatically through default privileges. Only `postgres`
and these three application roles can connect to `ownhealth`.

The web container receives only `DATABASE_URL` for `ownhealth_app`. The migration URL exists
only in the `migrate` container, which exits after its job.

For a database volume created before the backup role was added, see the repeatable upgrade in
[backup and recovery](./backup-and-restore.md#existing-database-volumes).

The init script runs **only when the data volume is empty**. Changing a password in `.env`
later does not change the role. To rotate one:

```bash
docker compose --env-file .env -f infra/compose.yaml exec db \
  psql --username postgres --dbname ownhealth
```

```sql
\password ownhealth_app
```

`\password` prompts for the new value and does not write it to the shell history or the
server log. Then put the same value into `.env` and recreate the affected containers
(`up -d`).

## Migrations in a deployment

- Migrations are files in `packages/database/prisma/migrations`, committed and reviewed.
- `docker compose ... up` runs `prisma migrate deploy` in the `migrate` container before
  the web application starts. If it fails, the web application does not start.
- Applying is idempotent: a start without pending migrations changes nothing.

Status:

```bash
docker compose --env-file .env -f infra/compose.yaml run --rm migrate migrate-status
```

Updating to a newer version of OwnHealth is therefore: get the new sources, take and verify
a backup, then `up -d --build --wait`. A migration that removes or rewrites data cannot be
undone without restoring a backup. There is no "down" migration.

Never run `prisma db push`, `prisma migrate reset` or `prisma migrate dev` against a
deployment.

## Authoring a migration (developers)

Needs Node.js 24, pnpm 12.23 and Docker.

1. Change `packages/database/prisma/schema.prisma`.
2. Start a throwaway database and open a shell with its connection settings:

   ```bash
   node scripts/with-dev-db.mjs -- bash      # or: -- pwsh
   ```

   The database is created, migrated to the current state, and removed when the shell
   exits. `MIGRATION_DATABASE_URL` and `DATABASE_URL` are set inside it.

3. Render the SQL for the change and put it into a new, timestamped migration directory.
   Inside this shell the configured database is at the state of the committed migrations,
   so the difference to the edited schema is exactly the new migration:

   ```bash
   cd packages/database
   pnpm exec prisma migrate diff --from-config-datasource \
     --to-schema prisma/schema.prisma --script \
     --output prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql
   ```

   (`--from-migrations` is not usable here: it needs a shadow database, which the migration
   role is deliberately not allowed to create.)

4. Review the SQL. Add CHECK constraints and other statements Prisma cannot express by
   hand, in a clearly marked section, and add tests for them in
   `packages/database/test/schema.test.ts`.
5. Run `pnpm generate && pnpm build && pnpm test:integration` from the repository root. The
   integration run applies all migrations to a fresh PostgreSQL with the migration role and
   fails if the migrated database differs from `schema.prisma`.
6. Commit the schema and the migration together. Never edit a migration that has been
   applied to a deployment; add a new one.
