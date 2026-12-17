#!/usr/bin/env bash
# Restaura el último respaldo SQL de Rosa (restic) en un MySQL 8.4 aislado:
# sin red, solo socket, memoria acotada y primero en morir ante falta de RAM.
# No consulta la base de producción. Ejecutar como root en el VPS.
# Uso: restore-wp-copy.sh [id-snapshot]   (por defecto, el último con tag rosa-db)
set -euo pipefail

REPO=/var/backups/rosapastell-automatic/repository
PASSFILE=/etc/rosapastell-backup/password
BASE=/var/lib/rosa-medusa-dev
NAME=rosa-medusa-dev-wpcopy
IMAGE=b35575a03e53   # misma imagen MySQL 8.4 que ya usa producción (sin descargar nada)

install -d -m 700 "$BASE" "$BASE/mysql" "$BASE/secrets"
[ -s "$BASE/secrets/mysql-root" ] || { umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$BASE/secrets/mysql-root"; }

SNAP="${1:-$(restic -r "$REPO" --password-file "$PASSFILE" snapshots --tag rosa-db --latest 1 --json | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["short_id"])')}"
echo "snapshot: $SNAP" | tee "$BASE/last-restore-snapshot.txt"
restic -r "$REPO" --password-file "$PASSFILE" snapshots "$SNAP" --compact | tee -a "$BASE/last-restore-snapshot.txt"

podman rm -f "$NAME" >/dev/null 2>&1 || true
rm -rf "${BASE:?}/mysql" && install -d -m 700 "$BASE/mysql"

podman run -d --name "$NAME" \
  --network none \
  --memory 768m --memory-swap 768m --cpus 0.5 --cpu-shares 64 \
  --oom-score-adj=1000 \
  -v "$BASE/mysql:/var/lib/mysql" \
  -v "$BASE/secrets/mysql-root:/run/secrets/mysql-root:ro" \
  -e MYSQL_ROOT_PASSWORD_FILE=/run/secrets/mysql-root \
  -e MYSQL_ROOT_HOST=localhost \
  "$IMAGE" \
  --skip-networking --socket=/run/mysqld/mysqld.sock --mysqlx=0 --skip-log-bin \
  --innodb-buffer-pool-size=256M --innodb-redo-log-capacity=128M \
  --performance-schema=OFF --max-allowed-packet=64M --max-connections=20 --local-infile=OFF \
  --innodb-flush-log-at-trx-commit=2 --innodb-doublewrite=OFF

for i in $(seq 1 90); do
  podman exec "$NAME" sh -c 'mysql -uroot -p"$(cat /run/secrets/mysql-root)" --socket=/run/mysqld/mysqld.sock -e "SELECT 1"' >/dev/null 2>&1 && break
  sleep 2
done
sleep 3  # el servidor temporal de inicialización se reinicia una vez
for i in $(seq 1 30); do podman exec "$NAME" sh -c 'mysql -uroot -p"$(cat /run/secrets/mysql-root)" --socket=/run/mysqld/mysqld.sock -e "SELECT 1"' >/dev/null 2>&1 && break; sleep 2; done

MYSQL='mysql -uroot -p"$(cat /run/secrets/mysql-root)" --socket=/run/mysqld/mysqld.sock'
podman exec "$NAME" sh -c "$MYSQL -e 'CREATE DATABASE IF NOT EXISTS rosa_wp CHARACTER SET utf8mb4'"
restic -r "$REPO" --password-file "$PASSFILE" dump "$SNAP" /rosa_stage.sql \
  | podman exec -i "$NAME" sh -c "$MYSQL rosa_wp"
echo "restauración terminada"
