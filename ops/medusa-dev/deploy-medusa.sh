#!/usr/bin/env bash
# Despliega una imagen de Medusa (ya cargada con `podman load`) en el entorno aislado.
# Ejecutar como root. Uso: deploy-medusa.sh <tag-de-imagen>
# Solo escucha en 127.0.0.1:19000 (acceso por túnel SSH). Sin nginx, sin puertos públicos.
set -euo pipefail
TAG="${1:?falta el tag de la imagen}"
IMAGE="localhost/rosa-medusa:$TAG"
BASE=/var/lib/rosa-medusa-dev
ENVF="$BASE/secrets/medusa.env"

podman image exists "$IMAGE"
if [ ! -s "$ENVF" ]; then
  umask 077
  PG="$(cat "$BASE/secrets/postgres")"
  {
    echo "DATABASE_URL=postgres://medusa:$PG@10.89.77.10:5432/medusa?sslmode=disable"  # red interna del host; sin esto Medusa intenta SSL
    echo "REDIS_URL=redis://10.89.77.11:6379"
    echo "JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '/+=\n')"
    echo "COOKIE_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '/+=\n')"
    echo "STORE_CORS=http://localhost:8000"
    echo "ADMIN_CORS=http://localhost:19000"
    echo "AUTH_CORS=http://localhost:19000,http://localhost:8000"
    echo "MEDUSA_WORKER_MODE=shared"
    echo "NODE_OPTIONS=--max-old-space-size=512"
  } > "$ENVF"
fi

systemctl start rosa-medusa-dev-postgres rosa-medusa-dev-redis
for i in $(seq 1 30); do podman exec rosa-medusa-dev-postgres pg_isready -U medusa -q && break; sleep 2; done

# Migraciones explícitas, con los mismos topes de memoria.
podman run --rm --network rosa-medusa-dev --ip 10.89.77.21 --env-file "$ENVF" \
  --memory 768m --memory-swap 768m --cpus 0.65 --cpu-shares 64 --oom-score-adj=1000 \
  "$IMAGE" /app/node_modules/.bin/medusa db:migrate

systemctl stop rosa-medusa-dev-server 2>/dev/null || true
podman rm -f rosa-medusa-dev-server >/dev/null 2>&1 || true
podman create --name rosa-medusa-dev-server \
  --network rosa-medusa-dev --ip 10.89.77.20 -p 127.0.0.1:19000:9000 \
  --env-file "$ENVF" \
  --memory 768m --memory-swap 768m --cpus 0.65 --cpu-shares 64 --oom-score-adj=1000 \
  "$IMAGE" >/dev/null
echo "$TAG" > "$BASE/server-image-tag"
echo "creado rosa-medusa-dev-server con $IMAGE (iniciar con: systemctl start rosa-medusa-dev-server)"
