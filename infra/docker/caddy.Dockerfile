# Reverse proxy image. Build context: infra/
#
# Adds two things to the official image: an unprivileged user, and a binary
# without the NET_BIND_SERVICE file capability. The proxy listens on an
# unprivileged port, so it runs as non-root with every capability dropped.

# The base image is written out in the FROM line, not taken from an ARG, so that
# Dependabot can update it (it does not resolve ARG defaults).

FROM caddy:2.11.9@sha256:4851e54a46b206517c574821bb5cc67f170d2156041e9fbc4c9193b45e84a75b
RUN addgroup -S -g 10001 caddy \
 && adduser -S -D -H -u 10001 -G caddy caddy \
 # Copying drops the file capability; a capability-carrying binary cannot be
 # executed once all capabilities are dropped.
 && cp /usr/bin/caddy /usr/bin/caddy.plain \
 && mv /usr/bin/caddy.plain /usr/bin/caddy \
 && mkdir -p /data /config \
 && chown -R caddy:caddy /data /config
COPY caddy/Caddyfile /etc/caddy/Caddyfile
USER caddy
EXPOSE 8443
