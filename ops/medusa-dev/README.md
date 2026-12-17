# Entorno aislado de desarrollo de Medusa (migración del backend)

Etapa 0 del plan de migración, aplicada el 2026-12-17 en el VPS de Rosa Pastell.
Solo contiene código reproducible, sin secretos. Los secretos se generan en el VPS
(`/var/lib/rosa-medusa-dev/secrets`, solo root) y nunca se suben.

| Archivo | Qué hace |
|---|---|
| `swap-2g.sh` | Swap de 2 GB y `vm.swappiness=10` (el VPS no tenía swap). |
| `restore-wp-copy.sh` | Restaura el último respaldo restic de la base de WordPress en un MySQL 8.4 aislado (`--network none`, solo socket). No consulta la base de producción. |
| `setup-containers.sh` | Crea sin arrancar PostgreSQL 16 y Redis 7 (imágenes fijadas por digest) en la red `rosa-medusa-dev`. |
| `deploy-medusa.sh` | Despliega una imagen ya cargada (`podman load`): secretos en el VPS, migraciones explícitas y contenedor en `127.0.0.1:19000`. Instalado como `/usr/local/sbin/rosa-medusa-dev-deploy`. |
| `vigia-memoria.sh` | Vigía para pruebas de carga: detiene solo el Medusa de desarrollo si la RAM disponible del host baja de 400 MB. Se lanza con `systemd-run`. |
| `rosa-medusa-dev-*.service` | Unidades systemd; **no se habilitan al arranque**, se inician a mano. |

## Reglas de aislamiento

- Prefijo `rosa-medusa-dev-*`; no tocar `rosa-stage-*`, `rosa-cutover-*` ni `licores-*` (son producción).
- Topes de memoria con `--memory` = `--memory-swap`: PostgreSQL 400 MB, Redis 64 MB, copia MySQL 768 MB.
- `--oom-score-adj=1000`: ante falta de RAM mueren primero estos contenedores, no la tienda.
- Sin puertos publicados; acceso por `podman exec` o, más adelante, túnel SSH.
- La red no tiene DNS: IPs fijas (postgres .10, redis .11, medusa .20 en 10.89.77.0/24).
- Redis con `maxmemory-policy noeviction` (colas BullMQ y bloqueos de Medusa).
- `DATABASE_URL` lleva `?sslmode=disable`: sin eso Medusa intenta SSL con hosts que no son localhost.
- Podman es rootful (`sudo podman`); el rootless no funciona en este host (falta `newuidmap`).
- Compilar en el Mac o en CI (imágenes `linux/amd64`), nunca en el VPS.
- Fotos: se montarán `wp-content/uploads` de solo lectura (sin `:z`/`:Z`), sin duplicarlas.

## Uso

```sh
sudo systemctl start rosa-medusa-dev-server   # arrastra postgres y redis
sudo systemctl stop  rosa-medusa-dev-server rosa-medusa-dev-postgres rosa-medusa-dev-redis
ssh -N -L 127.0.0.1:19001:127.0.0.1:19000 <vps>   # acceso desde el Mac
sudo podman start rosa-medusa-dev-wpcopy    # copia WordPress (MySQL), solo para scripts de migración
sudo /usr/local/sbin/rosa-medusa-dev-restore   # re-restaura desde el último respaldo
```
