#!/usr/bin/env bash
# Crea (sin arrancar) el entorno aislado de desarrollo de Medusa en el VPS.
# Ejecutar como root. Idempotente. No toca nginx ni servicios de producción.
# Nada se publica en puertos: los contenedores solo se ven dentro de la red
# dedicada rosa-medusa-dev. Si falta RAM, estos contenedores mueren primero.
# CPU: topes que suman <= 1 vCPU (pg 0.25 + redis 0.1 + medusa 0.65) y prioridad baja
# (--cpu-shares 64 frente a 1024 por defecto): la tienda gana cualquier disputa de CPU.
# El 17-dic, con topes que sumaban 2.5 vCPU, la mediana de la tienda subió de 0,42 s a 0,66 s.
# Redis usa noeviction: Medusa (BullMQ, bloqueos, workflows) no tolera que se borren claves.
set -euo pipefail

BASE=/var/lib/rosa-medusa-dev
PG_IMAGE=docker.io/library/postgres@sha256:32d89e53fae4fdd5b1dfc4d5b3bab30ddc63bc11828467ac89f80e4fcb9ae585  # 16-alpine
REDIS_IMAGE=docker.io/library/redis@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe  # 7-alpine

install -d -m 700 "$BASE" "$BASE/postgres" "$BASE/secrets"
[ -s "$BASE/secrets/postgres" ] || { umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$BASE/secrets/postgres"; }

podman network exists rosa-medusa-dev || podman network create --internal=false --subnet 10.89.77.0/24 rosa-medusa-dev >/dev/null

# La red no tiene DNS (no se instalan paquetes en el host): IPs fijas.
#   postgres 10.89.77.10 · redis 10.89.77.11 · medusa 10.89.77.20
podman container exists rosa-medusa-dev-postgres || podman create --name rosa-medusa-dev-postgres \
  --network rosa-medusa-dev --ip 10.89.77.10 --memory 400m --memory-swap 400m --cpus 0.25 --cpu-shares 64 --oom-score-adj=1000 \
  -v "$BASE/postgres:/var/lib/postgresql/data" \
  -v "$BASE/secrets/postgres:/run/secrets/postgres:ro" \
  -e POSTGRES_USER=medusa -e POSTGRES_DB=medusa -e POSTGRES_PASSWORD_FILE=/run/secrets/postgres \
  "$PG_IMAGE" -c shared_buffers=96MB -c work_mem=4MB -c max_connections=40 -c maintenance_work_mem=64MB \
  -c effective_cache_size=256MB -c synchronous_commit=off

podman container exists rosa-medusa-dev-redis || podman create --name rosa-medusa-dev-redis \
  --network rosa-medusa-dev --ip 10.89.77.11 --memory 64m --memory-swap 64m --cpus 0.1 --cpu-shares 64 --oom-score-adj=1000 \
  "$REDIS_IMAGE" redis-server --maxmemory 48mb --maxmemory-policy noeviction --save "" --appendonly no

for u in postgres redis wpcopy server; do
  install -m 644 "$(dirname "$0")/rosa-medusa-dev-$u.service" /etc/systemd/system/
done
systemctl daemon-reload   # los servicios NO se habilitan al arranque: se inician a mano
echo listo
