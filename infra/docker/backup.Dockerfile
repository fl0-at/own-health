ARG TARGETARCH

FROM postgres:18.7-trixie@sha256:c699303802144847d238196173655dbbecf7a96aeca1565f2b02eb671a1f0b6b AS age-amd64
ADD --checksum=sha256:cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10 https://github.com/FiloSottile/age/releases/download/v1.3.2/age-v1.3.2-linux-amd64.tar.gz /tmp/age.tar.gz
RUN mkdir -p /tmp/age \
  && tar -xzf /tmp/age.tar.gz -C /tmp/age \
  && install -m 0755 /tmp/age/age/age /usr/local/bin/age \
  && install -m 0755 /tmp/age/age/age-keygen /usr/local/bin/age-keygen \
  && age --version \
  && rm -rf /tmp/age /tmp/age.tar.gz

FROM postgres:18.7-trixie@sha256:c699303802144847d238196173655dbbecf7a96aeca1565f2b02eb671a1f0b6b AS age-arm64
ADD --checksum=sha256:6b8dc4333c53a5a57c9e5834e3a48f92605d7154014cd07269ff3327db5d37f4 https://github.com/FiloSottile/age/releases/download/v1.3.2/age-v1.3.2-linux-arm64.tar.gz /tmp/age.tar.gz
RUN mkdir -p /tmp/age \
  && tar -xzf /tmp/age.tar.gz -C /tmp/age \
  && install -m 0755 /tmp/age/age/age /usr/local/bin/age \
  && install -m 0755 /tmp/age/age/age-keygen /usr/local/bin/age-keygen \
  && age --version \
  && rm -rf /tmp/age /tmp/age.tar.gz

FROM age-${TARGETARCH} AS age-selected

FROM postgres:18.7-trixie@sha256:c699303802144847d238196173655dbbecf7a96aeca1565f2b02eb671a1f0b6b
COPY --from=age-selected /usr/local/bin/age /usr/local/bin/age
COPY --from=age-selected /usr/local/bin/age-keygen /usr/local/bin/age-keygen

COPY infra/docker/ownhealth-backup.sh /usr/local/bin/ownhealth-backup
COPY infra/docker/ownhealth-restore.sh /usr/local/bin/ownhealth-restore
COPY infra/postgres/initdb/20-ownhealth-role-privileges.sql /usr/local/share/ownhealth/role-privileges.sql
RUN chmod 0755 /usr/local/bin/ownhealth-backup
RUN chmod 0755 /usr/local/bin/ownhealth-restore
