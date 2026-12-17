#!/bin/bash
# Vigía de la prueba de carga: detiene SOLO el Medusa de desarrollo si el host se queda sin RAM.
min=999999; peak=0; end=$(( $(date +%s) + ${1:-900} ))
while [ $(date +%s) -lt $end ]; do
  a=$(awk "/MemAvailable/{print int(\$2/1024)}" /proc/meminfo)
  m=$(podman stats --no-stream --format "{{.MemUsage}}" rosa-medusa-dev-server 2>/dev/null | awk "{print \$1}")
  [ "$a" -lt "$min" ] && min=$a
  echo "$(date -u +%T) disp=${a}MB medusa=$m" >> /var/lib/rosa-medusa-dev/vigia.log
  if [ "$a" -lt 400 ]; then echo "$(date -u +%T) ABORTO: disponible ${a}MB" >> /var/lib/rosa-medusa-dev/vigia.log; podman stop -t 5 rosa-medusa-dev-server; exit 1; fi
  sleep 1
done
echo "min_disponible=${min}MB" >> /var/lib/rosa-medusa-dev/vigia.log
