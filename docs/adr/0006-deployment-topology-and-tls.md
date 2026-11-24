# ADR 0006: Deployment topology and TLS

Status: accepted (2026-11-24)

## Context

SPEC §11.2 and §11.5: same HTTPS origin for web and API, PostgreSQL never published, entry
point on loopback by default, no disabled TLS verification, non-root containers, health
checks, pinned dependencies, no mandatory hosted service.

## Decision

`infra/compose.yaml` defines five services:

| Service   | Image                    | Network          | Notes                                                              |
| --------- | ------------------------ | ---------------- | ------------------------------------------------------------------ |
| `db`      | `postgres:18.7` (digest) | backend          | runs as `postgres`; named volume; no published port                |
| `migrate` | tools image              | backend          | one-shot `prisma migrate deploy` with the migration role           |
| `web`     | web image                | backend          | Next.js standalone server, runtime role, read-only root filesystem |
| `caddy`   | Caddy 2.11.9 (digest)    | edge and backend | the only published port, `127.0.0.1:${OWNHEALTH_HTTPS_PORT}`       |
| `admin`   | tools image              | backend          | profile `admin`; run explicitly for the administrative CLI         |

- **`backend` is an internal network.** Containers on it have no route to the outside, so
  the web application cannot make outbound requests even if a dependency tried to.
- **Startup order:** `db` healthy, then `migrate` completed successfully, then `web`
  healthy, then `caddy`. The web container has neither the Prisma CLI, nor the migration
  files, nor the migration credential.
- **Hardening:** all containers run as non-root with all capabilities dropped and
  `no-new-privileges`; `web`, `caddy` and the tools containers have a read-only root
  filesystem. Caddy listens on an unprivileged port inside the container.
- **Two images from one Dockerfile** (`infra/docker/Dockerfile`): `web` contains only the
  traced standalone output; `tools` contains the workspace with the Prisma CLI and the CLI
  sources. Builds need no secret; `.env` files are excluded from the build context.
- **Health:** `/api/v1/health/live` (process) and `/api/v1/health/ready` (database answers).
  Both return only `{"status":"ok"}` or `{"status":"unavailable"}`.

### TLS

Caddy serves `https://${OWNHEALTH_HOSTNAME}` with a certificate from its **internal CA**
(`tls internal`). There is no plain-HTTP listener for the application. The CA root is never
installed automatically (`skip_install_trust`); the operator exports it from the container
and trusts it explicitly (`docs/operations/local-https.md`). Tests and scripts pass that
certificate as the trust anchor; nothing in this repository disables certificate
verification.

HSTS is not sent by default: for `localhost` it would also affect other local development
servers. Enable it in the Caddyfile for a real hostname.

### Configuration

All values come from an env file with no defaults for secrets (`.env.example`). Database
passwords are embedded in connection URLs, so they must be URL-safe (hex).

## Consequences and limits

- The default deployment is reachable **only from the machine it runs on**. LAN access for
  the phone (a hostname, a certificate the phone trusts, and a non-loopback bind address)
  is milestone 4 and is not documented as supported yet.
- Secrets are passed as environment variables and are visible to anyone who can run
  `docker inspect` on the host. Docker secrets are a possible later hardening.
- Behind Docker's port publishing, Caddy may see the Docker gateway as the client address
  for every client; see ADR 0003 for the effect on rate limiting.
- The tools image is large (it contains development dependencies). It only runs one-shot
  jobs on the internal network.
- Backups, restore and update/rollback procedures (SPEC §12) are not written yet.
