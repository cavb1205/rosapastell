# 9-dic-2026: auditoría y correcciones SEO

## Auditoría

Se rastrearon las 659 URL del sitemap (634 productos, 19 categorías y 6
páginas estáticas), además de búsqueda, paginación, 404 y redirecciones del
WordPress anterior.

**Bien:**
- Todas responden 200 en unos 0,3 s, con un solo H1 por página.
- Todas las imágenes tienen `alt`.
- `lang="es-CO"`.
- JSON-LD válido: Product y BreadcrumbList en productos, ItemList en
  categorías, y Organization/WebSite en la home.
- `noindex` en búsqueda, cuenta, carrito y checkout.
- Las URL antiguas de WordPress redirigen con 308 en un solo salto.

**Problemas:**
1. **Host canónico contradictorio.** El sitio se sirve en
   `www.rosapastell.com`, pero el canonical, el sitemap, `robots.txt` y el
   JSON-LD usaban `rosapastell.com`, que responde con un redirect **307
   temporal** a `www`. Todas las URL del sitemap redirigían.
2. **Marca duplicada en el título** ("Pijama Victoria | Rosa Pastell | Rosa
   Pastell") en las 19 categorías y en las páginas estáticas: la plantilla del
   layout ya añade la marca.
3. **Descripciones duplicadas.** 61 grupos de productos compartían la misma
   meta descripción ("Pijama Toda En Rib | $ 45.000 COP…"), y 176 tenían menos
   de 70 caracteres.
4. **Paginación.** La página 2 en adelante de cada categoría estaba en
   `noindex` y su canonical apuntaba a la página 1.
5. **Imagen social.** 5 páginas estáticas no tenían `og:image`.
6. **Política de devoluciones.** El JSON-LD de producto no la incluía.
7. **Canonical heredado.** El layout raíz declaraba un canonical que
   heredaban todas las páginas sin uno propio.
8. **Productos con el mismo nombre.** 18 parejas de productos se llaman
   igual, con slugs `-2`, `-3`… Es un tema de catálogo y lo decide el dueño.

## Cambios en el código (`552453a`, `237a2ec`)

- `SITE_URL` usa por defecto `https://www.rosapastell.com` y el layout raíz ya
  no declara canonical.
- Títulos sin la marca repetida.
- `src/lib/seo.ts`:
  - La descripción de producto empieza por su nombre, así que es única.
  - Se recorta el resumen, nunca el nombre, el precio ni el envío, y nunca
    pasa de 160 caracteres.
  - Las categorías usan el texto de WooCommerce si existe y concuerdan en
    singular o plural.
- Paginación indexable, con canonical propio (`?page=N`).
- Imagen social por defecto (`/opengraph-image`) en las páginas estáticas y
  las categorías sin imagen.
- `MerchantReturnPolicy` en el JSON-LD de producto, según
  `/politica-de-devoluciones`: solo cambios, 5 días, envío a cargo del
  cliente.
- El sitemap incluye hasta 3 imágenes por producto (685 en total) con las URL
  escapadas, porque Next no lo hace.
- Prueba nueva `tests/seo.test.cjs`.

## Cambios en Vercel (aprobados por el dueño, 9-dic)

- **`NEXT_PUBLIC_SITE_URL`** pasó a `https://www.rosapastell.com` en
  Production y Development.
  - En Preview no quedó definida: la CLI no permite crearla sin modo
    interactivo. Preview usa el valor por defecto del código, que ya es el
    mismo.
- **Redirección del dominio sin www.** `rosapastell.com` → `www.rosapastell.com`
  pasó de 307 temporal a **308 permanente**. Se cambió con la API de proyectos
  de Vercel (`redirectStatusCode`).
- **Redespliegue de producción** con la variable nueva:
  `new-rosapastell-j6wrus6ut`, con alias `www.rosapastell.com`.

## Comprobaciones tras el cambio

- Canonical de inicio, categoría y producto en `https://www.rosapastell.com/...`.
- `robots.txt` apunta a `https://www.rosapastell.com/sitemap.xml`.
- Sitemap: 659 de 659 URL con www. En una muestra de 46, todas responden 200
  sin redirección.
- JSON-LD de producto con URL en www.
- Feed de Merchant Center (`/feed.xml`): 634 de 634 enlaces con www.

## Siguientes pasos para el dueño

- En Google Search Console:
  - volver a enviar `https://www.rosapastell.com/sitemap.xml`;
  - pedir indexación del inicio.
- Revisar en Merchant Center, en los próximos días, que los productos sigan
  aprobados.

## Textos de categorías y productos (9-dic, a pedido del dueño)

Hasta este cambio ninguna categoría tenía texto, y la descripción de los
productos en existencia solo repetía su nombre.

**Categorías.** Se escribió un texto para cada una de las 19 líneas con
productos (`scripts/seo-content/category-texts.json`). Cada texto describe el
corte, la tela y las tallas, según las fotos y los atributos reales del
catálogo, sin precios ni conteos que se desactualicen. WordPress elimina `<p>`
en las descripciones de término, así que se guardan como texto plano.

**Productos.** La descripción se genera con
`scripts/seo-content/product_description.py` solo a partir de datos reales:

- la línea, con enlace a su categoría;
- la tela, tomada del resumen corto;
- las tallas, colores o diseños, tomados de los atributos.

No inventa composición ni medidas. La nota de cambios se omite en productos en
oferta y en scrunchies, como indica la política publicada.

**Aplicación.** `apply.py` solo reemplaza descripciones vacías o que repiten
el nombre, y registra el valor anterior en un log privado. `rollback.py`
revierte a partir de ese log.

**Metadescripción de categoría.** Ahora usa frases completas del texto de
WooCommerce (`categoryMetaDescription`) y añade el envío cuando cabe
(`2c4a62c`).

## Search Console (resumen)

- **Inicio con www.** Google la marcaba como "página alternativa" de la
  versión sin www, porque el canonical anterior apuntaba a la versión sin www.
  Con el cambio de hoy, la prueba en vivo dice "la URL está disponible para
  Google". Falta que el dueño pulse "Solicitar indexación".
- **Sitemap.** Enviado hoy y leído sin errores, con 659 URL.
- **Productos agotados.** Google ve miles de productos agotados como "noindex".
  El sitio los oculta: `getProductBySlug` filtra `stock_status=instock`. Queda
  como decisión del dueño (ver pendientes en el informe privado).
- **Propiedad sin www.** Solo existe la propiedad con prefijo de URL
  `https://www.rosapastell.com/`. Mientras el canonical apuntaba a la versión
  sin www, ese tráfico no aparecía en ella. Se recomienda crear una propiedad
  de dominio `rosapastell.com`, verificada por DNS.

**Resultado.**
- Categorías: 19 de 19 con texto.
- Productos: 633 de 633 en existencia con descripción nueva, comprobado
  contra la API de WooCommerce. Se saltaron 2: los dos de la prueba previa, que
  ya estaban hechos.
- Los productos agotados no se tocaron.
- Los logs con los valores anteriores están en `docs/privado/`, que no se
  versiona.

## Productos agotados → su categoría (9-dic, decisión del dueño)

El dueño no quiere que el cliente vea productos que no puede comprar. Antes,
un agotado respondía "no encontrado" (soft 404 con `noindex`), así que se
perdían tanto la visita como el posicionamiento de esas URL.

**Cambio.** Si un producto publicado no tiene existencias,
`getUnavailableProductRedirect` busca su primera categoría con productos
disponibles y la página redirige ahí con `permanentRedirect`. Si ninguna de sus
categorías tiene productos, redirige a `/colecciones`. Los productos que no
existen siguen respondiendo "no encontrado".

**Detalle técnico.** La ruta de producto transmite por partes
(`template.tsx` + `loading.tsx`), así que Next emite la redirección como
`<meta http-equiv="refresh" content="0;url=…">`. Google interpreta un refresh
de 0 s como redirección permanente. El navegador del cliente la sigue de
inmediato y no la guarda en caché, de modo que, si el producto vuelve a tener
existencias, la página reaparece sola.

**Comprobado en preview:**
- tres agotados llevan a su categoría, tanto con un agente de navegador como
  con Googlebot;
- un slug inexistente sigue en `noindex`;
- los productos en existencia no cambian;
- en Chrome se llega a `/categorias/pijama-alana` con su texto.

Prueba: `tests/unavailable-product.test.cjs`.
