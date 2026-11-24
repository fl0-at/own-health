import { defineConfig } from 'prisma/config';

// Prisma CLI configuration (Prisma ORM 7). Used only by `prisma generate` and
// the `prisma migrate` commands; the running application never loads it.
//
// Prisma 7 does not read .env files. MIGRATION_DATABASE_URL must be present in
// the environment for migrate commands and must use the migration role
// (ownhealth_migrator), never the runtime role. `prisma generate` needs no
// database and works without it.
const migrationDatabaseUrl = process.env['MIGRATION_DATABASE_URL'];

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  ...(migrationDatabaseUrl ? { datasource: { url: migrationDatabaseUrl } } : {}),
});
