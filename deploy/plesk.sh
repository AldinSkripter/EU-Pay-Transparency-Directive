#!/usr/bin/env bash
# Run as root only after reviewing the deployed main branch.
set -Eeuo pipefail
umask 027
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
unset NODE_OPTIONS NODE_PATH PGHOST PGPORT PGUSER PGDATABASE PGSERVICE
fail() { echo "Equitensa: $*" >&2; exit 1; }
case "$*" in
  ""|--enable-mobile|--disable-mobile) ;;
  *) fail "Use --enable-mobile or --disable-mobile. Default: enable mobile on first setup, preserve explicit settings." ;;
esac
mobile_action=${1:-}
[[ $EUID == 0 ]] || fail "Run from a root SSH session."
cd "$(dirname "$0")/.."
src=$PWD
[[ $src == /var/www/vhosts/equitensa.de/equitensa-app && $(pwd -P) == "$src" ]] || fail "Plesk Git target must be /var/www/vhosts/equitensa.de/equitensa-app"
source /etc/os-release
case "${ID:-unknown}:${VERSION_ID:-unknown}" in
  ubuntu:24.04|ubuntu:26.04) echo "Equitensa: Ubuntu $VERSION_ID LTS" ;;
  *) fail "Requires Ubuntu 24.04 or 26.04 LTS. Detected: ${PRETTY_NAME:-unknown}" ;;
esac
base=/opt/equitensa-de
data=/var/lib/equitensa-de
config=/etc/equitensa-de/app.env
unit=/etc/systemd/system/equitensa-de.service
proxy=/var/www/vhosts/system/equitensa.de/conf/vhost_nginx.conf
pleskctl=/usr/local/psa/admin/sbin/httpdmng
[[ -x $pleskctl && -d $(dirname "$proxy") ]] && systemctl is-active --quiet nginx || fail "Plesk domain or nginx missing"
exec 9>/run/lock/equitensa-de.lock
flock -n 9 || fail "Installation already running"
[[ -f package-lock.json && -f server/schema.js && -f deploy/plesk.service && -f deploy/plesk-nginx.conf ]] || fail "Incomplete Git deployment"
[[ ! -L $proxy && ! -L $unit ]] || fail "Unexpected configuration symlink"
if [[ -s $proxy ]] && ! cmp -s "$proxy" deploy/plesk-nginx.conf; then
  fail "Existing custom Plesk nginx directives detected. Review before merging. No changes made."
fi
[[ ! -f $unit ]] || grep -qx 'Description=Equitensa DE' "$unit" || fail "Unmanaged systemd service"
if [[ ! -f $config && ( -e $base/current || -e $data/var ) ]]; then fail "Missing app.env. Restore it from backup."; fi
if ! systemctl is-active --quiet equitensa-de && [[ -n $(ss -H -ltn 'sport = :31847') ]]; then fail "Port 31847 in use"; fi
command -v curl >/dev/null || { apt-get update -q && apt-get install -y curl ca-certificates; }
curl -sS --max-time 20 -o /dev/null https://equitensa.de/ || fail "Check DNS and HTTPS certificate first"

echo "[1/6] Installing system dependencies"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# Ubuntu 26.04 moved OpenJDK 21 to universe. Do not change the host's apt sources.
jdk=openjdk-21-jdk-headless
if [[ $VERSION_ID == 26.04 ]] && ! apt-cache show "$jdk" 2>/dev/null | grep '^Version:' >/dev/null; then
  jdk=openjdk-25-jdk-headless
fi
apt-get install -y --no-install-recommends ca-certificates curl xz-utils openssl rsync postgresql postgresql-client fonts-dejavu-core "$jdk"
systemctl enable --now postgresql
install -d -m 755 "$base" "$base/releases"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
if [[ ! -x $base/node/bin/node ]]; then
  case $(dpkg --print-architecture) in amd64) arch=x64;; arm64) arch=arm64;; *) fail "Unsupported CPU";; esac
  url=https://nodejs.org/dist/latest-v24.x
  (
    cd "$work"
    curl -fsS --retry 3 "$url/SHASUMS256.txt" -o sums
    grep -E "  node-v24[.][0-9]+[.][0-9]+-linux-$arch[.]tar[.]xz$" sums > selected
    archive=$(awk '{print $2}' selected)
    curl -fsS --retry 3 "$url/$archive" -o "$archive"
    sha256sum --check selected
    mkdir node
    tar -xJf "$archive" -C node --strip-components=1 --no-same-owner
    chmod -R a+rX node
    cp -a node "$base/node"
  )
fi
echo "[2/6] Preparing local PostgreSQL and persistent configuration"
if ! id eqpayde >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$data" --shell /usr/sbin/nologin eqpayde
fi
[[ $(getent passwd eqpayde | cut -d: -f6-7) == "$data:/usr/sbin/nologin" ]] || fail "OS user conflict"
install -d -m 750 -o root -g eqpayde /etc/equitensa-de
install -d -m 700 -o eqpayde -g eqpayde "$data"
install -d -m 700 /var/backups/equitensa-de
pg() { ( cd / && runuser -u postgres -- "$@" ); }
sql() { pg psql -X -v ON_ERROR_STOP=1 -At -d postgres -c "$1"; }
role=$(sql "SELECT rolname FROM pg_roles WHERE rolname='eqpayde'")
owner=$(sql "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='eqpayde'")
if [[ ! -f $config ]]; then
  [[ -z $role && -z $owner ]] || fail "Database exists without keys. Restore original configuration."
  (
    umask 077
    cat > "$config.new" <<EOF
NODE_ENV=production
PORT=31847
HOST=127.0.0.1
DATABASE_URL=postgresql://eqpayde@localhost/eqpayde?host=/var/run/postgresql
PSEUDONYM_SECRET=$(openssl rand -hex 32)
ACCOUNT_ENCRYPTION_KEY=$(openssl rand -hex 32)
ADMIN_ENCRYPTION_KEY=$(openssl rand -hex 32)
ADMIN_REQUIRE_MFA=true
EQUITENSA_LOCAL_PROXY=1
APP_ORIGINS=https://equitensa.de,https://www.equitensa.de
MARKET_DE_HOSTS=equitensa.de,www.equitensa.de
BILLING_ORIGIN=https://equitensa.de
PDF_FONT_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
PAY_INVOICES=enabled
FINANCE_RELEASE=enabled
EOF
    chown root:eqpayde "$config.new"
    chmod 640 "$config.new"
    mv "$config.new" "$config"
  )
fi
[[ $(grep -Ec '^(PSEUDONYM_SECRET|ACCOUNT_ENCRYPTION_KEY|ADMIN_ENCRYPTION_KEY)=[a-f0-9]{64}$' "$config") == 3 ]] || fail "Check app.env"
if [[ -L $base/current && ( -z $role || -z $owner ) ]]; then fail "Database missing. Restore backup."; fi
if [[ -z $role ]]; then pg createuser --no-createdb --no-createrole --no-superuser eqpayde; fi
if [[ -z $owner ]]; then pg createdb -O eqpayde eqpayde; else [[ $owner == eqpayde ]] || fail "Wrong database owner"; fi
asapp() { runuser -u eqpayde -- env -i HOME="$data" PATH="$base/node/bin:/usr/bin:/bin" "$@"; }
stamp=$(date -u +%Y%m%dT%H%M%SZ)
release=$base/releases/$stamp
previous=$(readlink "$base/current" || true)
echo "[3/6] Building isolated release $stamp"
install -d -o eqpayde -g eqpayde -m 750 "$release" "$data/var"
rsync -r --chown=eqpayde:eqpayde --owner --group --chmod=D750,F640 --exclude='/.git' --exclude='/.env*' --exclude='/node_modules' --exclude='/var' --exclude='/dist' --exclude='/coverage' "$src/" "$release/"
cd "$release"
if ! asapp npm ci --prefer-offline --include=dev --no-audit --no-fund 2>&1 | tee "$work/npm-ci.log"; then
  echo "npm ci failed. First errors:" >&2
  sed -n '/^npm error/p' "$work/npm-ci.log" | sed -n '1,12p' >&2
  exit 1
fi
asapp npm run build
asapp node scripts/setup-einvoice.mjs
install -d -m 700 -o eqpayde -g eqpayde "$data/var/pay-uploads"
asapp ln -s "$data/var/pay-uploads" var/pay-uploads
install -d -m 700 -o eqpayde -g eqpayde "$data/var/finance-files"
if [[ ! -e "$data/var/.finance-migrated" ]]; then
for dir in "$base"/releases/*/var/finance-files; do
  if [[ -d $dir && ! -L $dir ]]; then asapp rsync -r --ignore-existing "$dir/" "$data/var/finance-files/"; fi
done
asapp touch "$data/var/.finance-migrated"
fi
asapp ln -s "$data/var/finance-files" var/finance-files
asapp node --env-file="$config" --input-type=module -e 'import pg from "pg"; const c=new pg.Client(process.env.DATABASE_URL);await c.connect();await c.query("SELECT 1");await c.end()'
echo "[4/6] Backing up and migrating database"
pg pg_dump -Fc eqpayde > "/var/backups/equitensa-de/$stamp.dump"
asapp node --env-file="$config" server/migrate.js
echo "[5/6] Activating service and Plesk proxy"
if [[ -f $unit ]]; then cp "$unit" "$work/old.service"; fi
if [[ -f $proxy ]]; then cp -p "$proxy" "$work/old.conf"; fi
changed=0
switch_to() {
  ln -sfn "$1" "$base/next"
  mv -Tf "$base/next" "$base/current"
}
rollback() {
  trap - ERR
  set +e
  echo "Deployment failed. Restoring previous service and proxy. Database migrations are retained." >&2
  if [[ -f $work/previous.env ]]; then cp -p "$work/previous.env" "$config"; fi
  if [[ $changed == 1 ]]; then
    if [[ -f $work/old.conf ]]; then cp -p "$work/old.conf" "$proxy"; else rm -f "$proxy"; fi
    "$pleskctl" --reconfigure-domain equitensa.de
    nginx -t && systemctl reload nginx
  fi
  if [[ -f $work/old.service ]]; then cp "$work/old.service" "$unit"; fi
  systemctl daemon-reload
  if [[ -n $previous ]]; then
    switch_to "$previous"
    systemctl restart equitensa-de
  else
    systemctl disable --now equitensa-de
    rm -f "$base/current"
  fi
  echo "See journalctl -u equitensa-de -n 60 and /var/backups/equitensa-de/$stamp.dump" >&2
  exit 1
}
trap rollback ERR
# Upgrade pre-mobile installations once. Keep an operator's explicit opt-out.
if [[ -z $mobile_action ]] && ! grep -Eq '^[[:space:]]*EQUITENSA_MOBILE[[:space:]]*=' "$config"; then
  mobile_action=--enable-mobile
fi
if [[ -n $mobile_action ]]; then
  cp -p "$config" "$work/saved.env"
  mv "$work/saved.env" "$work/previous.env"
  sed '/^[[:space:]]*EQUITENSA_MOBILE[[:space:]]*=/d' "$config" > "$work/next.env"
  if [[ $mobile_action == --enable-mobile ]]; then
    printf '\nEQUITENSA_MOBILE=1\n' >> "$work/next.env"
  else
    printf '\nEQUITENSA_MOBILE=0\n' >> "$work/next.env"
  fi
  install -o root -g eqpayde -m 640 "$work/next.env" "$config.new"
  mv -f "$config.new" "$config"
fi
install -m 644 "$src/deploy/plesk.service" "$unit"
switch_to "$release"
systemctl daemon-reload
systemctl enable equitensa-de
systemctl restart equitensa-de
probe() {
  local url=$1
  for attempt in {1..15}; do
    if curl --max-time 5 -fs -H 'Host: equitensa.de' -H 'Cache-Control: no-cache' "$url/api/health?v=$stamp" | grep -q '"mode":"database"' &&
       curl --max-time 5 -fs -H 'Host: equitensa.de' "$url/api/context?v=$stamp" | grep -q '"demo":false'; then return 0; fi
    sleep 2
  done
  return 1
}
probe http://127.0.0.1:31847
if ! cmp -s "$proxy" "$src/deploy/plesk-nginx.conf"; then
  changed=1
  install -m 644 "$src/deploy/plesk-nginx.conf" "$proxy"
  "$pleskctl" --reconfigure-domain equitensa.de
fi
nginx -t
systemctl reload nginx
echo "[6/6] Verifying HTTPS, database and frontend"
probe https://equitensa.de
if grep -qx 'EQUITENSA_MOBILE=1' "$config"; then
  curl -fsS --max-time 15 "https://equitensa.de/oauth/consent.js?v=$stamp" -o "$work/consent.js"
  cmp -s "$work/consent.js" server/mobile-consent.js
  status=$(curl -sS --max-time 15 -o "$work/auth-check" -w '%{http_code}' "https://equitensa.de/api/v1/me?v=$stamp")
  [[ $status == 401 ]]
  grep -q '"AUTH_REQUIRED"' "$work/auth-check"
  echo "Mobile API enabled. HTTPS consent and unauthenticated access checks passed."
else
  status=$(curl -sS --max-time 15 -o "$work/auth-check" -w '%{http_code}' "https://equitensa.de/api/v1/me?v=$stamp")
  [[ $status == 404 ]]
  grep -q '"MOBILE_DISABLED"' "$work/auth-check"
  echo "Mobile API explicitly disabled. Use --enable-mobile to activate it."
fi
curl -fsS --max-time 20 "https://equitensa.de/?v=$stamp" -o "$work/site"
cmp -s "$work/site" dist/index.html
asset=$(grep -oE '/assets/[^"]+\.js' dist/index.html | sed -n '1p')
[[ -n $asset ]]
curl -fsS --max-time 20 "https://equitensa.de$asset" -o "$work/asset"
cmp -s "$work/asset" "dist$asset"
trap - ERR
install -m 700 "$src/deploy/backup.sh" /usr/local/sbin/equitensa-de-backup
cat >/etc/systemd/system/equitensa-backup.service <<'UNIT'
[Unit]
After=postgresql.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/equitensa-de-backup
UNIT
cat >/etc/systemd/system/equitensa-backup.timer <<'UNIT'
[Timer]
OnCalendar=daily
RandomizedDelaySec=15min
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now equitensa-backup.timer
systemctl start equitensa-backup.service
echo "Equitensa $stamp installed. Securely back up $config separately from the database."
asapp node --env-file="$config" server/admin-cli.js --setup-if-empty
echo "Before accepting customers configure SMTP, issuer, legal pages and Stripe in Admin."
