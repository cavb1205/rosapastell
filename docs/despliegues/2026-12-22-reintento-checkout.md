# Reintento automático del checkout — 22 de diciembre de 2026 (04:08 UTC)

- **Commit:** `47e9f93`.
- **Rama:** `fix/checkout-reintento`, fusionada en `main` por avance rápido.
- **Despliegue de producción:** `new-rosapastell-47oc0g4xe` con alias
  `www.rosapastell.com`. Si hay que revertir, se vuelve a
  `new-rosapastell-4l6o8keku` (commit `d439e2b`).

## Motivo

La guarda de inventario procesa uno detrás de otro los pedidos que comparten
prendas, y espera como máximo 8 s por cada una. Cuando varios pedidos grandes
se confirman a la vez, como en un lanzamiento con mayoristas, los últimos de
la fila podían recibir 503 «No pudimos asegurar el inventario». La aceptación
seguía siendo correcta y nunca hubo sobreventa, pero el cliente veía un error.

## Cambio

Detalle en `docs/inventario-y-pagos.md`, sección «Lanzamientos con muchos
pedidos a la vez».

- **Checkout:**
  - ante un 503 o un fallo de red, reintenta hasta 5 veces con la misma clave
    anti-duplicado y una espera de 3 a 6 s;
  - nunca reintenta un 400, 409 o 429;
  - mientras reintenta muestra «Asegurando tu pedido...» y pide no cerrar ni
    recargar la página.
- **`POST /api/orders`:**
  - cuando llega con clave anti-duplicado ya no hace la consulta previa de
    stock, porque la guarda decide sola y esa lectura solo cargaba WordPress;
  - un fallo de red hacia WordPress responde 503, que el checkout reintenta;
  - el límite por correo sube de 5 a 10 pedidos por minuto, para que los
    reintentos no lo agoten.
- **`scripts/qa-checkout/`:** copia aislada de la tienda con datos inventados
  para repetir las pruebas de concurrencia y de lanzamiento.

## Verificación

- **Pruebas:** `node --test tests/*.cjs` da 96/96. Tipos y build sin errores.
- **Copia aislada** con las mismas versiones de WordPress y WooCommerce:
  - las 10 pruebas de concurrencia pasan, sin sobreventa ni pedidos
    duplicados;
  - con latencias como las de producción, 6 + 6 pedidos simultáneos sin
    reintento daban entre 6 y 8 errores 503 de 12;
  - con el reintento y de punta a punta a través de Next.js, 6 + 6 y 12 + 12
    terminaron todos aceptados.
- **Vista previa** `new-rosapastell-f4pubv1rp`: checkout, ficha y carrito
  responden 200, y un pedido inválido responde 400.
- **Producción:**
  - inicio, checkout, carrito y ficha responden 200;
  - un pedido inválido responde 400;
  - el JavaScript del checkout publicado contiene los textos nuevos;
  - nginx, desde que el despliegue quedó listo: sin errores 5xx y tiempos
    normales;
  - el registro de errores de PHP del sitio no tiene entradas nuevas.
- **Aún no comprobado en producción:** el reintento en sí. Solo se activa con
  un 503 real y no se fuerza en producción.

## Pendiente

- Confirmar el primer pedido real posterior a la actualización de
  WooCommerce: el último pedido aceptado es anterior a esa actualización.
- Opcional, con aprobación: en el MU-plugin, crear el pedido antes de tomar
  los bloqueos para retener las prendas cerca de la mitad del tiempo.
