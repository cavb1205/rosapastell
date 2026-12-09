# 9-dic-2026: reinicio por kernel

El VPS corría el kernel 6.8.0-149 con un reinicio pendiente desde el 25-nov.
Las actualizaciones automáticas habían instalado la 151 ese día, y hoy a las
06:09 UTC la 155.

- Antes de reiniciar se esperó a que terminaran las migraciones en segundo plano
  de WooCommerce 11.3.1. No había acciones en curso ni pedidos en los 10
  minutos previos.
- El reinicio se programó a las 12:53:26 UTC. MySQL de Rosa estaba listo a las
  12:53:56. Corte estimado: menos de 1 minuto.
- Arrancó con el kernel 6.8.0-155 y no queda reinicio pendiente.
- Están activos los servicios de Rosa (BD y PHP), nginx, los tres de Licores,
  fail2ban, UFW, unattended-upgrades y los temporizadores de respaldo. Ningún
  servicio falló. Los puertos son los mismos de antes.
- La regla tmpfiles del 20-nov evitó la caída de Licores que hubo en el
  reinicio anterior.
- El API y www responden 200, Licores responde 200 tras su redirección a
  `www`, y el prechequeo de stock da el mismo resultado que antes.
