import { revalidatePath, revalidateTag } from "next/cache";
import {
  CATALOG_PRODUCTS_TAG,
  CATALOG_CATEGORIES_TAG,
  productIdTag,
  productSlugTag,
} from "./catalog-cache";
import { getProductSlugsByIds } from "./woocommerce";

/**
 * Listados (inicio, colecciones, categorías, búsqueda, feeds): se marcan como
 * viejos y se regeneran en segundo plano en la siguiente visita. Nunca con
 * `expire: 0`: eso volvía bloqueante cada página que compartiera la etiqueta.
 */
export function revalidateListings(): string[] {
  revalidateTag(CATALOG_PRODUCTS_TAG, "max");
  revalidateTag(CATALOG_CATEGORIES_TAG, "max");
  return [`tag:${CATALOG_PRODUCTS_TAG}`, `tag:${CATALOG_CATEGORIES_TAG}`];
}

/**
 * Fichas concretas. Solo tocan las prendas afectadas.
 *
 * - `"now"` (cambio del producto en el admin: precio, fotos, publicación): el
 *   siguiente visitante ya ve la ficha nueva.
 * - `"background"` (pedidos): se marca vieja y se regenera en segundo plano. El
 *   stock que ve el cliente no depende de esto (la ficha lo consulta al día en
 *   `/api/stock/[productId]`), y así un pedido mayorista de muchas prendas en
 *   pleno lanzamiento no deja a los siguientes visitantes esperando a WordPress.
 */
export function revalidateProducts(
  { slugs = [], ids = [] }: { slugs?: string[]; ids?: number[] },
  mode: "now" | "background" = "now",
): string[] {
  const profile = mode === "now" ? { expire: 0 } : "max";
  const done: string[] = [];
  for (const slug of new Set(slugs.filter(Boolean))) {
    revalidateTag(productSlugTag(slug), profile);
    if (mode === "now") revalidatePath(`/producto/${slug}`);
    done.push(`/producto/${slug}`);
  }
  for (const id of new Set(ids.filter((id) => Number.isInteger(id) && id > 0))) {
    revalidateTag(productIdTag(id), profile);
    done.push(`id:${id}`);
  }
  return done;
}

type OrderLineItem = { product_id?: unknown; variation_id?: unknown };

/**
 * Pedido creado o actualizado: su stock pudo cambiar. Los line_items traen
 * `product_id` (el padre, también en variaciones) pero no el slug; se piden
 * frescos en una sola llamada. Si esa llamada falla, las fichas quedan con las
 * 24 h de vida como red de seguridad; el stock mostrado igual está al día
 * (`/api/stock/[productId]`) y la compra sigue protegida por el backend.
 */
export async function revalidateOrderStock(lineItems: unknown): Promise<string[]> {
  const items = Array.isArray(lineItems) ? (lineItems as OrderLineItem[]) : [];
  const ids = items
    .map((item) => Number(item?.product_id))
    .filter((id) => Number.isInteger(id) && id > 0);

  const done = revalidateListings();
  if (ids.length === 0) return done;

  let slugs: string[] = [];
  try {
    slugs = [...(await getProductSlugsByIds(ids)).values()];
  } catch {
    console.error("[Revalidate] No se pudieron resolver los slugs del pedido; se invalidan solo por id");
  }
  return [...done, ...revalidateProducts({ slugs, ids }, "background")];
}
