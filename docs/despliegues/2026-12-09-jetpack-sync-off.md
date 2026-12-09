# 9-dic-2026: Jetpack Sync apagado

## Motivo

Jetpack está forzado en modo staging y la política de salida HTTP bloquea
WordPress.com. Aun así, Jetpack Sync encolaba en `wp_options` cada cambio de
productos, pedidos y usuarios, intentaba enviarlo sin éxito y, al pasar 2 horas
de retraso, descartaba la cola y volvía a empezar. Se llegaron a ver más de
28.000 filas `jpsq_*`. Eran escrituras inútiles en la base de datos, que
además encarecían operaciones masivas como borrar usuarios.

## Cambio

`wordpress/000-production-policy.php` fuerza la opción oficial de Jetpack
`jetpack_sync_settings_disable = 1` mediante un filtro `pre_option`. Con eso,
Jetpack no encola, no carga el envío y sus tareas programadas de sincronización
no hacen nada. La conexión de Jetpack y el CDN de imágenes (`i0.wp.com`, módulo
Photon) no dependen de Sync y siguen igual.

## Comprobaciones

- Prueba `tests/production-policy.test.php`, ejecutada también en el VPS con
  PHP 8.4 antes de instalar. Instalación con escritura atómica y respaldo
  previo, sin recargar PHP.
- En producción: `sync_enabled=false` y `sync_allowed=false`; la conexión
  sigue activa y Photon también.
- Las imágenes de `i0.wp.com` en www responden 200. Sin errores de PHP.
