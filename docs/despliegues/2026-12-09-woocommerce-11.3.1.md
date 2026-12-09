# WooCommerce 11.3.1, User Role Editor 4.68 y Checkout Field Editor 2.2.2: 9-dic-2026

## Motivo

- **WooCommerce 11.3.1** (19-nov): versión de seguridad con correcciones en
  checkout, cuentas, permisos y manejo de datos. La política de Woo solo
  publica esos arreglos en la versión vigente, así que la 11.2.x ya no los
  recibe.
- **User Role Editor 4.68:** corrige escalada de roles por usuarios con
  `promote_users`.
- **Checkout Field Editor 2.2.2:** corrige un XSS almacenado en los títulos
  del checkout clásico.

## Revisión previa

- **Integridad:** las instalaciones anteriores coincidieron con los checksums
  oficiales de WordPress.org (sin alteraciones), y los paquetes nuevos también,
  sin archivos faltantes ni extra.
- **Compatibilidad de los MU-plugins:** todos los hooks, funciones y clases
  internas que usan existen igual en 11.3.1. El controlador REST v3 de pedidos,
  que extiende nuestra ruta `rp-checkout`, no cambió.
- **Reserva de stock:** 11.3.1 cuenta las reservas de pedidos fallidos, en
  proceso, en espera y completados hasta que se liberan o vencen, y
  `wc_reduce_stock_levels` ahora baja y libera la reserva por sí mismo. Encaja
  con el flujo del guardia: reservar, descontar y liberar. La nueva exclusión
  de "reservas propias" del comprador está apagada por defecto. Antes del
  cambio no había reservas vivas, así que no hubo doble conteo transitorio.
- **Precios por rol:** los filtros de precios de variaciones siguen existiendo.
  La migración fija `woocommerce_use_legacy_get_variations_price_hash=yes`
  para tiendas existentes. El frontend calcula los precios mayoristas desde los
  metadatos y no depende de esa caché.

## Hallazgo corregido: contraseñas en claro en la cola de correos

Nuestro MU-plugin de rendimiento activa la cola diferida de correos de Woo. En
11.2.2 esa cola guardaba los argumentos sin limpiar, incluida la contraseña de
cada cliente nuevo registrado en www. Había 47 acciones completadas con
`user_pass`, del 10-nov al 9-dic; las anteriores ya habían sido purgadas por
la retención de Action Scheduler. Eran visibles para los administradores en
Acciones programadas y quedaron también en los respaldos locales cifrados.

11.3.1 filtra `user_pass` antes de encolar, y su migración
`wc_update_1131_redact_deferred_customer_passwords` las eliminó. Tras el cambio,
el recuento es 0. No se leyó el contenido de esas filas en ningún momento,
solo se contaron.

## Aplicación

- 12:51 UTC: respaldo cifrado completo previo (`rosa-local-backup.service`,
  correcto).
- Cambio con `.maintenance` durante 3,02 s: se mantuvo más allá de la ventana
  de 2 s de revalidación de opcache, sin recargar PHP.
- Trabajo y reversión en
  `/var/backups/rosapastell-updates/20261209T124631Z-wc-11.3.1/`
  (`apply_plugins.sh rollback`). La reversión solo restaura archivos: las
  migraciones de BD ya aplicadas requieren el respaldo previo.

## Comprobaciones

- WooCommerce 11.3.1 con BD 11.3.1. Las migraciones de 11.3.0 y 11.3.1
  terminaron; el relleno de estadísticas de pedidos sigue por lotes en segundo
  plano.
- Las rutas `rp-checkout` (pedidos, `readiness` y `payment`) siguen
  registradas. La tienda no está pausada.
- En www responden 200 el inicio, la ficha, la categoría, colecciones, checkout
  y las API de búsqueda y productos. El prechequeo de stock da el mismo
  resultado que antes, válido e inválido.
- El API conserva sus bloqueos: `wc/v3` anónimo 401, Store API 403 y lista de
  usuarios 401.
- Sin errores de PHP ni respuestas 5xx tras el cambio.
- No se creó ningún pedido: el checkout completo queda por confirmar con el
  primer pedido real.
