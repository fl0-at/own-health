# First run

This brings up OwnHealth on one machine, reachable only from that machine at
`https://localhost:8443`. It needs Docker with Compose v2 and nothing else: no Node.js, no
account with any hosted service.

You can create an account, sign in and use the blood-pressure diary: add, edit and delete
readings, browse history, and view date-filtered summaries and charts. See the
[blood-pressure diary guide](../blood-pressure-diary.md) and [status](../STATUS.md).
Other trackers, Android, synchronisation, reports and exports are not implemented yet.

All commands run from the repository root.

## 1. Configure

```bash
cp .env.example .env
```

Edit `.env` and replace **every** placeholder. Generate each secret separately:

```bash
openssl rand -hex 32
```

Without OpenSSL (for example in PowerShell):

```powershell
[Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
```

Use hex values: the database passwords are embedded in connection URLs. Keep
`OWNHEALTH_HOSTNAME`, `OWNHEALTH_HTTPS_PORT` and `OWNHEALTH_ORIGIN` consistent
(`https://localhost:8443` for the defaults). `.env` is ignored by Git and never enters an
image. The stack refuses to start while a value is missing.

`OWNHEALTH_RECEIPT_HMAC_KEY` must be a separate, randomly generated 32-byte
hexadecimal key. Keep it in the protected deployment environment file, outside
the repository and database backups. Back it up separately as protected
configuration if replay across recovery is required.

## 2. Start

```bash
docker compose --env-file .env -f infra/compose.yaml up -d --build --wait
```

This builds the images, starts PostgreSQL, applies the database migrations in a one-shot
container, and only then starts the web application and the reverse proxy. Check:

```bash
docker compose --env-file .env -f infra/compose.yaml ps --all
```

`migrate` should show `Exited (0)`; `db`, `web` and `caddy` should be healthy.

## 3. Trust the local certificate

The reverse proxy uses a private certificate authority. Follow
[local-https.md](./local-https.md) once per client device. Do not click through browser
certificate warnings and do not disable verification in tools.

## 4. Create the account

There is no registration page and no default account. Until this step nobody can sign in.

```bash
docker compose --env-file .env -f infra/compose.yaml run --rm admin create-user
```

You are asked for an e-mail address (your login name; no e-mail is ever sent), a display
name, and a password of at least 12 characters, typed twice without being shown. The command
refuses to create a second account.

Non-interactive alternative (the password comes from standard input, never from an
argument):

```bash
printf '%s\n' "$PASSWORD" | docker compose --env-file .env -f infra/compose.yaml run --rm -T \
  admin create-user --email you@example.org --name "Your Name" --password-stdin
```

## 5. Sign in

Open `https://localhost:8443` (or your `OWNHEALTH_ORIGIN`).

## Everyday operation

| Task                                  | Command                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| Stop, keeping all data                | `docker compose --env-file .env -f infra/compose.yaml down`                            |
| Start again                           | `docker compose --env-file .env -f infra/compose.yaml up -d --wait`                    |
| Logs                                  | `docker compose --env-file .env -f infra/compose.yaml logs web`                        |
| Migration status                      | `docker compose --env-file .env -f infra/compose.yaml run --rm migrate migrate-status` |
| **Delete everything, including data** | `docker compose --env-file .env -f infra/compose.yaml down --volumes`                  |

Data lives in the named volume `ownhealth_db-data`. The proxy's certificate authority lives
in `ownhealth_caddy-data`; deleting it creates a new authority that clients must trust
again.

## Account recovery and backups

Use the [backup and recovery guide](./backup-and-restore.md) to create and verify encrypted
backups, restore to a separate fresh project, reset the account password, or revoke sessions.
`admin reset-password` also revokes all sessions. The restore drill is automated, but local
verification depends on Docker being available.

## Limits of this slice

- Backup scheduling, off-host replication and retention remain operator responsibilities.
- **No offline web diary.** Keep the browser open when a save outcome is uncertain; a
  reload discards unsaved form state.
- **This machine only.** Access from a phone or another computer needs a LAN setup that is
  not documented as supported yet.
- Changing `OWNHEALTH_AUTH_SECRET` signs everyone out. The database role passwords are
  applied only when the database volume is first created; changing them later requires
  `ALTER ROLE` (see [database-roles-and-migrations.md](./database-roles-and-migrations.md)).
- Changing `OWNHEALTH_RECEIPT_HMAC_KEY` causes retries of previously committed
  mutations to be rejected; reconcile uncertain saves before rotating it. The
  identities remain reserved, so a retry is not applied twice.

## Troubleshooting

| Symptom                                                                         | Likely cause                                                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `required variable ... is missing a value`                                      | A placeholder in `.env` was removed instead of replaced, or `--env-file .env` was omitted |
| `web` unhealthy, log shows `Invalid or missing configuration: OWNHEALTH_ORIGIN` | The origin is not exactly `https://host[:port]`; omit `:443`, no trailing slash           |
| `migrate` exits non-zero with an authentication error                           | The database volume was created with different passwords than `.env` now contains         |
| Sign-in answers "origin is not allowed"                                         | The address in the browser differs from `OWNHEALTH_ORIGIN`                                |
| "Too many attempts"                                                             | Five sign-in attempts per minute are allowed; wait a minute                               |
| Port already in use                                                             | Change `OWNHEALTH_HTTPS_PORT` **and** `OWNHEALTH_ORIGIN`                                  |
