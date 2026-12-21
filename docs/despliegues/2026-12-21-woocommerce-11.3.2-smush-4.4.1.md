# WooCommerce 11.3.2 y Smush 4.4.1: 21-dic-2026

## Motivo

En la revisión de seguridad del 21-dic aparecieron complementos atrasados. Se
aplicaron estas dos actualizaciones:

| Componente | Antes | Después | Motivo |
| --- | --- | --- | --- |
| WooCommerce | 11.3.1 | 11.3.2 | Parche de la misma línea: refuerzo de las comprobaciones de iAPI, escape de `wc_error`, más correcciones del checkout por bloques y de la Store API. |
| Smush | 4.3.7 | 4.4.1 | «Security hardening». |

Quedan aparte, para revisarlos con calma:

- **WooCommerce 11.4.x:** muchas funciones nuevas, y cambia cómo se reintenta el ping
  de los webhooks de los que depende el frontend.
- **Jetpack 16.5:** activa por defecto el acceso de agentes de IA y cambia Stats.
- **PDF Invoices 6.0.x:** es una reescritura que genera las facturas del checkout.
  Sigue pendiente por decisión, como en noviembre.

## Revisión previa

- **Integridad:** WooCommerce instalado y nuevo coinciden con los checksums
  oficiales (5.454 archivos, sin diferencias). En Smush solo difiere `readme.txt`,
  cuyo hash sí está entre los que publica WordPress.org; el verificador compara
  solo el primero de la lista.
- **Alcance de 11.3.2:** cambian 27 archivos (bloques, Store API, cupones,
  consultas, códigos postales y reseñas de pedido). `ReserveStock.php` no cambia;
  la guarda de stock solo usa `ReserveStock`, `ReserveStockException` y
  `OrderUtil`, ninguno modificado. La Store API está cerrada en nginx.
- Ningún MU-plugin depende de Smush.

## Aplicación

- 23:00:07–23:01:19 UTC: respaldo cifrado completo previo
  (`rosa-local-backup.service`, correcto: 81 tablas y 108.836 archivos).
- 23:01:28 UTC: cambio por renombrado en modo mantenimiento, 3,03 s, sin recargar
  PHP. El código anterior queda conservado para revertir.
- En el instante del cambio:
  - una tarea de Action Scheduler que ya estaba en curso terminó con un error
    fatal, porque le faltó una clase al mover la carpeta;
  - 3 peticiones chocaron con la traba `wc_installing` de la puesta al día de
    versión.

  Ninguna de las dos cosas dejó secuelas (ver Verificación).

## Verificación

- **Versiones:** WooCommerce 11.3.2 en el código y en la base, sin actualización de
  base pendiente y sin `wc_installing`. Smush 4.4.1.
- **Estado de la tienda:**
  - tienda abierta (`paused:false`);
  - reserva de stock en 30 min y guarda de stock activa;
  - Action Scheduler sin acciones atrasadas, trabadas ni fallidas.
- **Bloqueos del API:** `wc/v3` anónimo 401, Store API 403, lista de usuarios
  401 y `xmlrpc` 403.
- **www:** inicio, categoría, ficha, checkout e ingreso responden 200.
- **Prechequeo de stock:** con 1 unidad, disponible; con 99, marcado agotado.
- Sin errores de PHP ni respuestas 5xx después del cambio.
- No se crearon pedidos, reservas, cobros ni correos.

## Reversión

Usar `apply_plugins.sh rollback` en el directorio de trabajo privado del VPS.
Solo restaura archivos; si hiciera falta volver la base, usar el respaldo previo.
