# OwnHealth application images. Build context: repository root.
#
#   target web    minimal runtime image of the Next.js standalone server
#   target tools  one-shot jobs: `prisma migrate deploy` and the admin CLI
#
# Nothing here needs a secret: the build runs without DATABASE_URL or any
# other credential, and no .env file is part of the build context.

# Base images are written out in each FROM line, not taken from an ARG, so that
# Dependabot can update them (it does not resolve ARG defaults). Both stages use the
# same image; ci.yml NODE_VERSION must match its Node.js version.

# ---------------------------------------------------------------------------
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    CHECKPOINT_DISABLE=1 \
    CI=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client \
  && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@12.23.0 && npm cache clean --force
WORKDIR /repo

# ---------------------------------------------------------------------------
# Dependencies only, so that source changes do not invalidate this layer.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/domain/package.json packages/domain/
COPY packages/i18n/package.json packages/i18n/
RUN pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
FROM deps AS source
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
COPY infra/docker/tools-entrypoint.sh infra/docker/tools-entrypoint.sh
COPY infra/postgres/initdb/20-ownhealth-role-privileges.sql infra/postgres/initdb/20-ownhealth-role-privileges.sql
COPY infra/postgres/role-privileges.matrix.json infra/postgres/role-privileges.matrix.json
# Prisma Client is generated at build time and never committed.
RUN pnpm --filter @ownhealth/database generate

# ---------------------------------------------------------------------------
FROM source AS build
ENV OWNHEALTH_STANDALONE=1
RUN pnpm --filter @ownhealth/web build

# ---------------------------------------------------------------------------
# Migrations and administrative CLI. Contains the Prisma CLI and the
# migration files, which the web image deliberately does not.
FROM source AS tools
ENV NODE_ENV=production
# The image contains OwnHealth's source (MIT), the Phosphor icon data and the font
# package; their licences travel with it, as in the web image (ADR 0024).
COPY LICENSE THIRD_PARTY_NOTICES.md ./
USER node
ENTRYPOINT ["sh", "/repo/infra/docker/tools-entrypoint.sh"]

# ---------------------------------------------------------------------------
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS web
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    OWNHEALTH_CATALOGUE_DIR=/app/packages/i18n/catalogues
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# Message catalogues are read at start-up from OWNHEALTH_CATALOGUE_DIR (set above, so
# the path does not depend on the working directory), read-only for node.
COPY --from=build /repo/packages/i18n/catalogues ./packages/i18n/catalogues
# The image redistributes OwnHealth (MIT) and the bundled font and icon data; their
# licences travel with it (ADR 0024).
COPY LICENSE THIRD_PARTY_NOTICES.md ./
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
