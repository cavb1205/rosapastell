# 14-dic-2026: Merchant Center (inventario local) y host vercel.app

## Estado inicial (Merchant Center)

- **Productos:** los 626 estaban en "Disponibilidad limitada". La causa era
  "Faltan datos de inventario local": los complementos de fichas locales
  gratuitas y de anuncios de inventario local estaban activos, pero no había
  ninguna fuente de inventario local.
- **Experiencia de página de producto:** la opción elegida era "páginas
  específicas por tienda" y estaba rechazada, porque la web no tiene páginas
  por tienda.
- **Gastos de envío:** figuraban como "Incompleto". La política "por peso"
  tenía la tabla vacía y el feed no envía peso.
- **Descripciones:** 19 productos nuevos tenían como descripción solo el
  nombre.

## Cambios

- **`/local-inventory.xml`:** nuevo feed que declara `in_stock` en el local de
  Ambalá cada producto en stock de `/feed.xml`. El dueño confirmó que todo lo
  de la web está en el local.
  - El código de tienda está en `STORE_LOCATION.googleStoreCode`; es el
    código del Perfil de Empresa.
  - No se envía la cantidad: es opcional y en WooCommerce vive en las
    variaciones.
- **Merchant Center → Fuentes de datos:** se creó la fuente de inventario
  local "PRODUCTS_INVENTORY_FULL SOURCE 1", que lee esa URL cada día a las
  0:00.
- **Fichas locales gratuitas (CO):** la experiencia de página quedó en
  "Páginas de productos sin disponibilidad en tienda". Google aloja el precio
  y la disponibilidad.
- **Descripciones:** se aplicó `scripts/seo-content/apply.py products` a los
  19 productos nuevos.
- **`next.config.ts`:** `new-rosapastell.vercel.app` redirige con 308 a www,
  salvo `/api/`. Google había indexado páginas en ese host.

## Pendiente

- **Inventario local:** la primera lectura dio "Código de tienda no válido".
  Las tiendas del Perfil de Empresa tardan hasta 24 horas en sincronizarse con
  Merchant Center ("0 tiendas añadidas"). Hay que volver a revisar y pulsar
  "Actualizar" en la fuente.
- **Envíos:** el flete lo paga el cliente a la transportista y varía por
  ciudad. Google pide un costo aproximado (mejor alto que bajo), así que falta
  el valor de referencia del dueño.
