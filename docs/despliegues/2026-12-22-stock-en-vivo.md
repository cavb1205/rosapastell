# Stock al día en la ficha de producto — 22 de diciembre de 2026 (00:03 UTC)

- **Commits:**
  - `98ffd81`, endpoint de stock y ficha;
  - `7ddb29d`, solo fichas;
  - `4f5862b`, clave de checkout, una lectura por prenda y tope de 99.
- **Rama:** `fix/stock-en-vivo`, fusionada en `main` por avance rápido.
- **Despliegue de producción:** `new-rosapastell-eerzi2w1v` con alias
  `www.rosapastell.com`. Si hay que revertir, se vuelve a
  `new-rosapastell-50cyjlkcf` (commit `b89f840`).

## Motivo

La ficha vive hasta 24 h en caché por los rastreos del catálogo. El stock que
se mostraba dependía de que llegaran los webhooks de pedido, y en un
lanzamiento esa cola puede retrasarse minutos. La aceptación de la compra no
cambió: la sigue decidiendo solo el endpoint del MU-plugin, de forma atómica.

## Cambio

Detalle en `docs/inventario-y-pagos.md`, sección «Stock mostrado en la
ficha».

- **`GET /api/stock/[productId]`:**
  - CDN 20 s, sin stale-while-revalidate;
  - memoria 5 s y lectura compartida por instancia;
  - una sola lectura fresca a WordPress por prenda.
- **Ficha:** superpone ese stock al abrirse, al volver a la pestaña y cada 30 s.
  Ante un fallo conserva el último dato.
- **Webhooks de pedido:** las fichas se refrescan en segundo plano.
- **Checkout:**
  - el aviso dice cuántas unidades quedan y ajusta el tope del carrito;
  - la clave anti-duplicado sobrevive a una recarga como resumen SHA-256;
  - un 409 no la borra sola.
- **Tope de 99 unidades** por línea al agregar al carrito.

## Verificación

- **Pruebas:** `node --test tests/*.cjs` da 91/91. Tipos y build sin errores.
- **Vista previa:**
  - el CDN sirvió `HIT` hasta `Age` 18 s y luego `MISS`, nunca datos
    vencidos;
  - 30 consultas simultáneas que se saltaban el CDN produjeron 3 lecturas en
    WordPress, una por instancia;
  - con un fetch simulado, la ficha tachó la talla agotada y mostró «¡Última
    unidad!»; con un 503 simulado, conservó el dato anterior.
- **Producción:**
  - inicio, ficha, checkout y colecciones responden 200;
  - `/api/stock` responde `MISS` y luego `HIT`, con datos iguales al
    inventario;
  - el webhook sin firma responde 401;
  - nginx, en los 3 min posteriores a la compilación: mediana 0,61 s, p95
    1,44 s, 0 errores 5xx, sin errores PHP.

## Pendiente

- Prueba de concurrencia de la guarda contra WooCommerce 11.3.2 en un entorno
  aislado con datos sintéticos, nunca en producción. Debe cubrir:
  - la última unidad, con un solo pedido aceptado;
  - la repetición de la misma clave;
  - la clave de un intento cancelado.
- Confirmar el primer pedido real posterior a la actualización.
- Al reactivar Wompi, el endpoint de stock deberá restar las reservas
  `pending`.
