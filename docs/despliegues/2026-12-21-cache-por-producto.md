# Caché por producto en el frontend: 21-dic-2026

## Problema

Entre el 19 y el 21-dic hubo varios episodios de lentitud de unos 10 minutos.
En cada uno, el frontend pidió a WordPress unas 300 consultas por minuto
durante el recorrido de un rastreador por las fichas, hubo decenas de
respuestas 500 y PHP-FPM llegó a su límite de procesos.

La causa principal era la caché de datos de las fichas, que duraba 30 s
(punto 2). La invalidación de los avisos de pedido (punto 1) lo empeoraba:

1. **La invalidación de los avisos de pedido.** Cada aviso de pedido de
   WooCommerce (unos 14 al día) invalidaba con `expire: 0` la etiqueta
   `catalog-products`. Esa etiqueta estaba también en los datos de **todas**
   las fichas, así que después de cada pedido las ~600 fichas quedaban sin
   caché bloqueante.
2. **La caché de los datos de ficha duraba 30 s.** Las fichas y las
   categorías son rutas dinámicas: se generan en cada visita y las protege
   solo la caché de datos. Con 30 s de vida, un rastreador que recorre el
   catálogo vuelve a pedir casi todo a WordPress, unas 4 llamadas por ficha.

## Cambio

Commits `4924216` y `1b5028f`. La vida de 1 h se subió a 24 h en un tercer
commit; ver «Ajuste de la vida de caché».

- **Datos de la ficha** (producto, variaciones, reseñas y redirección de
  agotados): viven 1 h con etiquetas propias, `product-slug:<slug>` y
  `product-id:<id>`. Nunca llevan una etiqueta de listados. Los productos
  relacionados se guardan 1 h sin etiqueta.
- **Aviso de pedido:** obtiene los slugs de los productos del pedido con una
  única lectura fresca de 5 s como máximo e invalida solo esas fichas. Si la
  lectura falla, invalida por id las variaciones y reseñas, y la hora queda
  como red de seguridad.
- **Aviso `product.updated`:** invalida la prenda y su producto padre.
- **Listados** (inicio, colecciones, categorías, búsqueda y feeds): se
  marcan como viejos con `"max"`. El siguiente visitante ve la versión
  anterior mientras se regenera en segundo plano; ya no hay purga bloqueante.
- **Sin cambios en el cobro:** el pre-chequeo de `/api/orders`, el
  pre-chequeo de `/api/checkout/stock` y la lectura del estado de pausa
  siguen leyendo de WordPress sin caché.

## Verificación

- **Pruebas:** `node --test tests/*.cjs` da 75/75. Tipos (`tsc`) y lint de
  los archivos tocados están limpios. Las pruebas nuevas comprueban que:
  - los datos de la ficha no llevan etiquetas de listados;
  - un pedido invalida solo sus productos;
  - la purga de listados no es bloqueante;
  - si la búsqueda de slugs falla, se cae a la invalidación por id.
- **Vista previa:** la ficha muestra el mismo stock por talla que
  producción. Tres visitas seguidas a la misma ficha no generaron ninguna
  llamada a WordPress en el log de nginx.
- **Producción** (`new-rosapastell-7ggwmh0q6`):
  - inicio, colecciones, categoría, ficha, checkout, ingreso y sitemap
    responden 200;
  - el pre-chequeo de stock marca agotada una cantidad imposible;
  - los dos webhooks rechazan peticiones sin firma (401).

## Reversión

Promover el despliegue anterior, `new-rosapastell-cyb6vnw5f`, o revertir los
commits.

## Primeros minutos en producción (preliminar)

Llamadas del frontend (`node`) a WordPress por minuto, según el log de nginx:

- 15 minutos antes: entre 21 y 57;
- después del despliegue (23:21 UTC): entre 5 y 14.

En los 8 minutos siguientes: mediana de la tienda 0,57 s, ningún 5xx y ningún
error de PHP.

Estas cifras no prueban el arreglo:

- el «antes» incluye la compilación de la vista previa y las pruebas propias;
- el «después» son pocos minutos de la noche.

## Ajuste de la vida de caché

Contando los minutos con más de 120 llamadas `node` en los logs de nginx
(7–21 dic), los rastreos completos del catálogo llegan cada **8 h a 4 días**:

| Fecha | Hora (UTC) |
| --- | --- |
| 9 | 15:37 |
| 10 | 17:34 |
| 14 | 23:32 |
| 18 | 02:35 |
| 19 | 16:03 |
| 20 | 00:02 |
| 21 | 14:25 |

Cada uno dura de 5 a 10 minutos, a 250–360 llamadas por minuto.

Con 1 h de vida, cada rastreo encontraría los datos caducados y volvería a
pedir unas 4 consultas por ficha; servir la versión vieja solo las pasa a
segundo plano. Por eso:

- datos de stock y precio de la ficha (producto, variaciones y redirección
  de agotados): **24 h**;
- reseñas y relacionados: **7 días**. Así, una ficha caducada cuesta 2
  consultas en vez de 4.

La exactitud ya no depende de la vida, sino de la invalidación por prenda y
del pre-chequeo fresco del checkout.

**Contrapartida:** si un webhook no llega, la ficha de esa prenda puede
mostrar el stock viejo hasta 24 h. El checkout sigue bloqueando la venta sin
stock.

## Cómo confirmarlo

Con el log de nginx:

1. **Tras el próximo aviso de pedido real:**
   - visitar 2 o 3 fichas que no estén en el pedido: sus llamadas por slug e
     id no deben aparecer;
   - visitar la ficha de una prenda del pedido: sus llamadas sí deben
     aparecer.
2. **En el próximo rastreo completo:** las llamadas `node` por minuto deben
   quedarse muy por debajo de las 250–360 de los episodios anteriores.
