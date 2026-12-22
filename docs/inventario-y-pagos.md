# Inventario y pagos — contrato vigente (23 de octubre de 2026)

El código nuevo ya está en producción. La API apunta a `167.71.118.184`; la IP
anterior reenvía únicamente esa API al mismo backend para cubrir la propagación
DNS. Las compras están abiertas por WhatsApp/transferencia, con Wompi apagado.
Se verificaron PHP 8.4.27, MySQL 8.4.13, WordPress 7.1.3 y WooCommerce 11.2.1.
El cron local ejecuta tareas cada minuto; `wp-cron.php` público sigue bloqueado.

- La validación de pausa y disponibilidad es **fail-closed**: si no se puede
  verificar, no se acepta la compra. Next.js usa exclusivamente el endpoint
  `wc/v3/rp-checkout/orders` del MU-plugin `rosapastell-stock-guard.php`.
- Ese endpoint vuelve a validar producto/variación, agrupa cantidades por dueño
  real del stock, bloquea, verifica la reserva y descuenta una sola vez para
  WhatsApp/transferencia. Solo entonces devuelve éxito y estado `on-hold`.
  Una clave de idempotencia evita duplicar pedidos al reintentar.
- La confirmación comprueba el pedido real. Un redirect o un pedido pendiente
  no demuestra pago. No se usa el endpoint genérico como fallback.
- Se autorizó abrir **temporalmente sin Wompi**: retail y mayoristas por
  WhatsApp/transferencia. `NEXT_PUBLIC_WOMPI_ENABLED=false` y la opción backend
  `rp_wompi_enabled=no` bloquean nuevos pagos Wompi; se conservan sus llaves.
  Falta configurar `WOMPI_PRIVATE_KEY` y verificar el circuito antes de reactivar.
- Los eventos de pagos anteriores se manejan aparte y fallan de forma segura
  cuando no se puede consultar al proveedor. Antes de la pausa final no había
  pedidos Wompi pendientes/en espera en WooCommerce; no equivale a conciliación
  completa del panel del proveedor, al que no se tuvo acceso durante el corte.
- Mantener gestión de stock activa, reserva **30 minutos** y backorders en
  **No permitir**. El checkout controlado exige stock físico suficiente.
  Los pedidos de transferencia `on-hold` ya descuentan: su cancelación por falta
  de pago no es automáticamente la misma reserva de 30 minutos de un pendiente.
- Esta defensa cubre el checkout controlado, no escrituras arbitrarias desde
  administración, integraciones ajenas o SQL directo. Los negativos históricos
  requieren conteo/revisión, no inventar unidades.
- No habilitar HPOS ni activar YITH POS/Barcodes durante este corte. Se conservan
  sus datos históricos. La rotación de secretos productivos queda para el final.
- Una vez aceptadas escrituras de clientes en el VPS nuevo, nunca volver a una
  base antigua como reversión: se perderían los pedidos posteriores.

### Stock mostrado en la ficha (21 de diciembre de 2026)

Lo que el cliente **ve** y lo que el sistema **acepta** van por caminos
separados:

- **Lo que acepta:** solo el endpoint del MU-plugin decide, con candado por
  prenda y descontando lo reservado. Nada de lo que sigue lo cambia.
- **Lo que ve:** la ficha vive hasta 24 h en caché, para aguantar los rastreos
  completos del catálogo. Las tallas, el aviso de «últimas unidades» y el tope
  del botón se superponen con `GET /api/stock/[productId]`. La ficha lo consulta
  al abrirse, al volver a la pestaña y cada 30 s mientras está visible.
- **Retraso del stock mostrado:** hasta unos 25 s al abrir la ficha (20 s de
  CDN más 5 s de memoria por instancia). Con la pestaña abierta, hasta unos
  55 s, porque se suman los 30 s del intervalo. No depende de los webhooks.
- **Carga en un lanzamiento:**
  - el CDN responde la gran mayoría de las consultas, sin
    stale-while-revalidate;
  - cada instancia comparte la lectura en curso por prenda;
  - hay **una sola** lectura fresca a WordPress por prenda: las variaciones,
    o el producto si es simple. El tipo y la publicación van en la caché de
    datos con la etiqueta de la prenda;
  - en total, más o menos una lectura por prenda cada 20 s por región del CDN.
  - `/api/` está bloqueado en `robots.txt`.
- **Reservas:** hoy no se restan, porque la transferencia descuenta al crear
  el pedido. **Al reactivar Wompi**, el endpoint deberá restar las reservas de
  los pedidos `pending`.
- **Si la consulta falla:** se conserva el último dato. Nunca se marca
  «agotado» por un error.
- **Pedidos y caché de la ficha:** los webhooks de pedido refrescan la ficha
  **en segundo plano**. Un pedido mayorista de muchas prendas ya no deja a los
  siguientes visitantes esperando a WordPress. Los cambios hechos en el admin
  (precio, fotos, publicación) sí se ven de inmediato.
- **Aviso del checkout:**
  - dice cuántas unidades quedan («pediste 40, quedan 30»), no solo
    «agotado»;
  - también se muestra cuando el pedido se rechaza al confirmar;
  - ajusta el tope de esa línea en el carrito.
- **Tope por línea:** «Agregar al carrito» no deja pasar de 99 unidades, el
  mismo límite que acepta el checkout.
- **Recargas en el checkout:** la clave anti-duplicado se guarda en la pestaña
  durante 30 min, como un resumen SHA-256 y sin datos personales.
  - Si la respuesta se pierde y el cliente recarga y confirma **exactamente**
    el mismo pedido, recibe el que ya se creó. Si cambia algo, por ejemplo el
    cupón, que no sobrevive a la recarga, es un intento nuevo.
  - Ante un 409 («intento ya utilizado») la clave **no** se borra sola: el
    cliente ve «Ver mis pedidos» y debe pulsar «Ya revisé: hacer un pedido
    nuevo».
  - Solo se olvida tras un éxito o un rechazo por stock.

### Filtro de tallas del catálogo (22 de diciembre de 2026)

El atributo «Talla» de una prenda lista todas las tallas que se crearon, aunque
estén agotadas. Por eso el filtro de las categorías no lo usa.

- `wordpress/rosapastell-size-index.php` expone `wc/v3/rp-catalog/sizes`: qué
  tallas tienen existencias en cada prenda publicada. Es de solo lectura, exige
  llave REST y son dos consultas a la tabla de inventario.
- `getSizeIndex()` lo guarda como **una sola** entrada de caché para toda la
  tienda (30 s y la etiqueta de listados, que los webhooks renuevan).
- La categoría pide a WooCommerce solo las prendas que tienen esa talla, de 16
  en 16 y con paginación. Sin ninguna, no consulta.
- Los botones son las tallas que hay en esa categoría. Los diseños guardados
  como «Talla» no salen.
- Si el índice falla, la categoría se ve sin filtro. Una página ya filtrada
  muestra un aviso, nunca prendas sin esa talla.

Es solo para mostrar: puede ir unos segundos detrás de una venta. La compra se
valida como se describe arriba.

### Lanzamientos con muchos pedidos a la vez (22 de diciembre de 2026)

- **Pedidos que comparten prendas:** se procesan en fila, porque la guarda
  toma un candado por prenda. Si un pedido espera más de 8 s, el backend
  responde 503 sin crear nada.
- **El checkout reintenta solo:** hasta 5 veces, con 3–6 s al azar, y con la
  **misma** clave. Muestra «Hay mucha demanda… estamos asegurando tu pedido»
  y deja el botón bloqueado.
  - Si el pedido se alcanzó a crear, la clave lo recupera sin duplicarlo.
  - No reintenta un 400 (stock o datos), un 409 (intento ya usado) ni un 429.
- **`/api/orders`:**
  - con clave, ya no hace la lectura previa de stock; decide solo la guarda,
    de forma atómica;
  - un fallo de conexión con WordPress responde 503, no un 500 genérico;
  - el límite por correo es de 10 por minuto, para dejar pasar los
    reintentos.
- **Comprobación:** con `scripts/qa-checkout/` se probó una copia aislada con
  las mismas versiones que producción y datos sintéticos. No hubo sobreventa
  ni duplicados. En lanzamientos simulados muy por encima del pico histórico,
  todos los pedidos terminaron aceptados gracias al reintento.

SSL ya se renovó realmente en el nuevo VPS, conservando cuenta/clave, con
renovación automática habilitada; vence el 21 de enero de 2027. Los respaldos
locales cifrados están programados cada hora; se verificaron la copia inicial
consistente de 81 tablas, recuperación parcial de archivos e integridad completa.
Estado, horarios, recuperación y límites: ficha operativa privada del VPS.
El almacenamiento externo, alertas, retiro controlado de legados y revisión de
otros sitios PHP siguen pendientes. No apagar el VPS anterior: mantiene el
puente temporal y los otros sitios. Migrar Rosa Pastell no equivale a haber
corregido todos los sitios ni a certificar ausencia de malware.

El 23 de octubre se encontró la opción de pausa activa; con autorización se
desactivó, se verificó `paused:false` por ambas IP de la API y «Agregar al carrito»
habilitado en producción. Se registró un guardado de Ajustes → General previo,
pero no existe auditoría suficiente para atribuir el cambio con certeza.

Las pruebas privadas utilizan datos sintéticos y verifican concurrencia de la
última unidad, reintentos, tallas/colores, roles/precios y bloqueo de Wompi. No
equivalen a un cobro real. Evidencias y respaldos cifrados fuera del repositorio:
`/Users/camilo/Documents/respaldos-vps/pre-migracion-20261022T154925Z/`.

## Diseño anterior — histórico, sustituido por el contrato anterior

**Las afirmaciones fail-open, la guarda post-creación y el estado de Wompi que
siguen a continuación describen la implementación anterior, no la vigente.**

Documento operativo. Explica cómo evitamos vender productos sin stock (crítico
en lanzamientos de colección) y cómo se rutean los pagos. **Parte de esto vive en
el código y parte en la configuración de WooCommerce: ambas son necesarias.**

## El problema

La REST API de WooCommerce **no valida stock al crear pedidos**: si se le pide
crear una orden de un ítem agotado, la crea igual y deja el inventario en
negativo (visto en producción: variación `#62048` quedó en `0 → -1`). Además, el
frontend muestra stock cacheado (ISR + carrito en `localStorage`), así que un
cliente puede intentar comprar algo que ya se agotó.

## Defensa en capas

| Capa | Qué cubre | Dónde |
|------|-----------|-------|
| 1. Pre-chequeo de stock | Cliente con página/carrito cacheado | `src/lib/stock.ts` → `findInsufficientStock`, llamado en `POST /api/orders` antes de crear el pedido |
| 2. Guarda post-creación | Carrera de concurrencia por la última unidad (flujo WhatsApp/`on-hold`, que descuenta stock al crearse) | `src/lib/stock.ts` → `findOversold`, en `POST /api/orders` tras `createOrder` |
| 3. Aviso temprano | UX: avisar antes de llenar el formulario | `POST /api/checkout/stock` + banner en `CheckoutClient` |
| 4. Reserva de inventario | Ventana de pago de Wompi (`pending` no descuenta stock) | **WooCommerce** (no código) |

### Detalles

- **Todas las funciones de `lib/stock.ts` son fail-open**: si no se puede
  verificar un ítem (red caída, etc.) no bloquean, para no congelar ventas por un
  fallo transitorio del backend. Respetan `backorders_allowed` (si el dueño
  permite backorders en un producto, no se bloquea).
- **Lecturas en lote:** para no golpear WooCommerce con una petición por ítem en
  el pico de un lanzamiento, `lib/stock.ts` agrupa las lecturas: los productos
  simples se piden juntos con `?include=` y las variaciones se agrupan por
  producto padre. N ítems se resuelven en `(1 + nº de padres distintos)`
  peticiones en vez de N (con `_fields=` para aligerar el payload).
- **Capa 2 (post-creación):** si tras crear el pedido el stock quedó negativo, el
  pedido perdió la carrera → se **cancela** vía `updateOrder` (WooCommerce
  restaura el stock) y se devuelve `stockError` (HTTP 409). La cancelación se
  marca con la meta `_rp_autocancel_oversold = yes` para que el webhook
  `POST /api/webhooks/woocommerce` **no envíe** el email de "pedido cancelado"
  (sería confuso tras el mensaje de "agotado").
- El checkout muestra el mensaje de agotado + link "Revisar carrito" tanto para
  el 400 (pre-chequeo) como para el 409 (post-creación).

## Pagos

- **Wompi** (tarjeta / PSE / Nequi): EN PRODUCCIÓN. Se muestra **solo a clientes
  retail** — condición `!isWholesale && WOMPI_ENABLED` en `CheckoutClient`. El
  pedido se crea como `pending` y el cliente va al widget de pago; el webhook
  `POST /api/webhooks/wompi` lo pasa a `processing` (APPROVED) y ahí WooCommerce
  descuenta el stock.
- **WhatsApp / transferencia**: el pedido se crea como `on-hold` (descuenta stock
  al crearse) y el cliente recibe los datos de pago por WhatsApp. **Todos los
  pedidos mayoristas pasan por aquí** (no ven Wompi).

## Configuración requerida en WooCommerce

Estos ajustes son parte de la defensa y **deben mantenerse**:

1. **Ajustes → Productos → Inventario → "Reservar inventario (minutos)" = 30**
   (activo). Mantiene el stock reservado para pedidos Wompi `pending` sin pagar y
   los auto-cancela a los 30 min. Sin esto, varios clientes podrían pagar la misma
   última unidad (las capas 1 y 2 del código no ven la ventana de pago de Wompi).
2. **Backorders = "No permitir"** en los productos (sobre todo de lanzamiento), si
   no se quiere vender sin stock. La capa de código respeta este ajuste.
3. Tras cualquier sobreventa histórica, **corregir el stock negativo** que haya
   quedado (p. ej. `#62048` quedó en `-1`).
