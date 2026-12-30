#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /
root=/var/backups/equitensa-de/daily
monitor=/var/lib/equitensa-monitor
install -d -m 700 "$root"
install -d -m 750 -g eqpayde "$monitor"
exec 9>"$root/.lock"
flock -n 9 || exit 0
status(){
  printf '{"ok":%s,"at":"%s"}\n' "$1" "$(date -u +%FT%TZ)" > "$monitor/status.tmp"
  chgrp eqpayde "$monitor/status.tmp"
  chmod 640 "$monitor/status.tmp"
  mv "$monitor/status.tmp" "$monitor/status.json"
}
status false
stage=$(mktemp -d "$root/.stage.XXXXXXXX")
testdir=$(mktemp -d /var/tmp/eqrestore.XXXXXXXX)
bin=/usr/lib/postgresql/$(runuser -u postgres -- psql -XAt -d postgres -c 'SHOW server_version_num' | cut -c1-2)/bin
[[ -x $bin/initdb ]]
pg(){ local tool=$1; shift; runuser -u postgres -- "$bin/$tool" "$@"; }
cleanup(){
  if [[ -f $testdir/db/postmaster.pid ]]; then pg pg_ctl -D "$testdir/db" -m immediate stop || return; fi
  rm -rf -- "$testdir" "$stage"
}
trap cleanup EXIT
pg pg_dump -Fc eqpayde > "$stage/database.dump"
tar -C /var/lib/equitensa-de -cf "$stage/files.tar" var/finance-files var/pay-uploads
(cd "$stage" && sha256sum database.dump files.tar > SHA256SUMS && sha256sum -c SHA256SUMS && tar -xOf files.tar >/dev/null)
# No TCP listener and a private socket directory. Never restore into the live cluster.
chown postgres:postgres "$testdir"
pg initdb -D "$testdir/db" --auth-local=peer --auth-host=reject --no-sync >/dev/null
pg pg_ctl -D "$testdir/db" -o "-c listen_addresses='' -k $testdir" -w start
pg pg_restore -h "$testdir" --no-owner --no-acl --exit-on-error -d postgres < "$stage/database.dump"
pg psql -h "$testdir" -d postgres -X -v ON_ERROR_STOP=1 -c 'SELECT id FROM companies LIMIT 0; SELECT id FROM subscription_documents LIMIT 0;'
pg pg_ctl -D "$testdir/db" -m fast -w stop
mv -T "$stage" "$root/$(date -u +%Y%m%dT%H%M%SZ)"
find "$root" -mindepth 1 -maxdepth 1 -type d -name '20??????T??????Z' -mtime +13 -exec rm -rf -- {} +
status true
