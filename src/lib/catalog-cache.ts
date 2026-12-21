/** Solo para información pública del catálogo; nunca pedidos, cuentas o checkout. */

/**
 * Datos de LISTADOS (inicio, colecciones, categorías, búsqueda, feeds). Los
 * webhooks lo marcan como viejo con "max": el siguiente visitante ve la versión
 * anterior mientras se regenera en segundo plano.
 *
 * Nunca debe usarse en datos que lea la ficha de producto: invalidar una
 * etiqueta compartida por las ~600 fichas hacía que cualquier rastreador las
 * regenerara todas contra WordPress (incidente del 21-dic-2026).
 */
export const CATALOG_PRODUCTS_TAG = "catalog-products";
export const CATALOG_CATEGORIES_TAG = "catalog-categories";

export const PRODUCT_CACHE = {
  next: { revalidate: 30, tags: [CATALOG_PRODUCTS_TAG] },
};

export const CATEGORY_CACHE = {
  next: { revalidate: 60, tags: [CATALOG_CATEGORIES_TAG] },
};

/**
 * Datos de FICHA: vida larga y etiquetas propias de cada prenda. El stock se
 * mantiene al día porque los webhooks invalidan solo las prendas afectadas;
 * la hora es solo una red de seguridad. La compra siempre se valida con
 * lecturas frescas (`src/lib/stock.ts`), nunca con esta caché.
 */
export const PRODUCT_PAGE_REVALIDATE = 3600;

/**
 * Forma única del slug para etiquetas. WordPress guarda los slugs con
 * caracteres especiales codificados (`ni%c3%b1a`) y la ruta puede llegar
 * decodificada (`niña`): ambas formas deben dar la misma etiqueta.
 */
export function normalizeSlug(slug: string): string {
  let value = slug.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    // Slug con un % suelto: se usa tal cual.
  }
  return value.normalize("NFC").toLowerCase();
}

export function productSlugTag(slug: string): string {
  return `product-slug:${normalizeSlug(slug)}`.slice(0, 256);
}

export function productIdTag(id: number): string {
  return `product-id:${id}`;
}

export function productPageCache(tags: string[]) {
  return { next: { revalidate: PRODUCT_PAGE_REVALIDATE, tags } };
}
