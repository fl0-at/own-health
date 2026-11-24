# Local HTTPS

OwnHealth is served only over HTTPS. In the default deployment the reverse proxy (Caddy)
creates its own private certificate authority (CA) on first start and issues the
certificate for `OWNHEALTH_HOSTNAME` from it. Nothing installs that CA anywhere
automatically: each client that should connect must be told to trust it, once.

**Never** work around a certificate warning (browser "proceed anyway", `curl -k`,
`NODE_TLS_REJECT_UNAUTHORIZED=0`, and similar). If verification fails, fix the trust setup.

## 1. Export the CA root certificate

With the stack running, from the repository root:

```bash
docker compose --env-file .env -f infra/compose.yaml exec -T caddy \
  cat /data/caddy/pki/authorities/local/root.crt > ownhealth-local-ca.crt
```

This file is a public certificate, not a secret. The CA's private key stays in the
`ownhealth_caddy-data` volume; anyone who obtains that key can impersonate any website to
clients that trust this CA, so protect the volume like a credential and trust the CA only
on devices that need it. (`*.crt` files are ignored by Git.)

Check the fingerprint you are about to trust:

```bash
openssl x509 -in ownhealth-local-ca.crt -noout -subject -fingerprint -sha256
```

## 2. Verify without changing any trust store

```bash
curl --cacert ownhealth-local-ca.crt https://localhost:8443/api/v1/health/ready
```

Expected output: `{"status":"ok"}`. Without `--cacert` the same command must fail with a
certificate error; that is correct.

## 3. Trust the CA in your browser

Pick the narrowest option that works for you.

- **Firefox:** Settings → Privacy & Security → Certificates → View Certificates →
  Authorities → Import → select `ownhealth-local-ca.crt` → trust it to identify websites.
  This affects only that Firefox profile.
- **Windows (Chrome, Edge):** run `certmgr.msc` → Trusted Root Certification Authorities →
  Certificates → All Tasks → Import → select the file. Affects the current Windows user.
- **macOS (Safari, Chrome):** open the file in Keychain Access, add it to the _login_
  keychain, open it and set "When using this certificate" to "Always Trust".
- **Linux (Chrome, Chromium):** Settings → Privacy and security → Security → Manage
  certificates → Authorities → Import.

Then open `https://localhost:8443`. The browser must show a valid connection with no
warning.

To remove the trust later, delete the certificate named "Caddy Local Authority" from the
same place.

## Alternatives

- **A certificate you supply** (for example from a public CA for a domain you control, via
  DNS validation): replace `tls internal` in `infra/caddy/Caddyfile` with
  `tls /path/cert.pem /path/key.pem` and mount the files read-only into the `caddy`
  service. Clients then need no extra trust step.
- **mkcert:** works the same way as the built-in CA but installs its root into the system
  trust store for you. It is not required.

## Not covered yet: other devices

`OWNHEALTH_BIND_ADDRESS=127.0.0.1` means only this machine can connect, whatever the
certificate says. Reaching OwnHealth from a phone needs a hostname the phone resolves, a
certificate for that hostname from a CA the phone trusts, a non-loopback bind address and a
firewall rule. That setup belongs to the synchronisation milestone and is deliberately not
described as supported here. Do not bind to `0.0.0.0` on a network you do not control:
authentication is password-only at this stage.

HSTS is not sent by default, because for `localhost` it would apply to every other local
development server too. For a real hostname, enable the commented line in
`infra/caddy/Caddyfile`.
