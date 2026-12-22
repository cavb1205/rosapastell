import type {
  WooProduct,
  WooCategory,
  WooVariation,
  WooPaginatedResponse,
} from "@/types/product";
import type { CreateOrderPayload, WooOrder } from "@/types/order";
import { WHOLESALE_ROLES } from "@/types/auth";
import {
  PRODUCT_CACHE,
  CATEGORY_CACHE,
  productIdTag,
  productPageCache,
  productSlugTag,
} from "./catalog-cache";
import { parseSizeIndex, type SizeIndex } from "./size-index";

// Tipo interno para la respuesta cruda de la API (incluye meta_data)
type WooMetaItem = { key: string; value: unknown };
type WithMeta<T> = T & { meta_data?: WooMetaItem[] };

/** Lee _role_based_price de meta_data y devuelve los precios mayoristas parseados. */
export function parseWholesalePrice(meta_data?: WooMetaItem[]): {
  wholesalePrice: number | null;
  wholesaleSalePrice: number | null;
} {
  if (!meta_data) return { wholesalePrice: null, wholesaleSalePrice: null };

  const meta = meta_data.find((m) => m.key === "_role_based_price");
  if (!meta || typeof meta.value !== "object" || !meta.value) {
    return { wholesalePrice: null, wholesaleSalePrice: null };
  }

  const rolePrices = meta.value as Record<
    string,
    { regular_price?: string; selling_price?: string }
  >;

  for (const role of WHOLESALE_ROLES) {
    const entry = rolePrices[role];
    if (entry) {
      const wholesalePrice =
        entry.regular_price ? parseFloat(entry.regular_price) : null;
      const wholesaleSalePrice =
        entry.selling_price ? parseFloat(entry.selling_price) : null;
      return { wholesalePrice, wholesaleSalePrice };
    }
  }

  return { wholesalePrice: null, wholesaleSalePrice: null };
}

const BASE_URL = process.env.WOOCOMMERCE_URL!;
const CONSUMER_KEY = process.env.WOOCOMMERCE_CONSUMER_KEY!;
const CONSUMER_SECRET = process.env.WOOCOMMERCE_CONSUMER_SECRET!;

/** Error enriquecido con el código y mensaje originales de WooCommerce. */
export class WooCommerceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "WooCommerceError";
  }
}

/** Basic Auth header para WooCommerce REST API (no expone credenciales en URLs/logs). */
export function getWooAuthHeader(): string {
  return "Basic " + Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString("base64");
}

async function wooFetch<T>(
  endpoint: string,
  params: Record<string, string | number> = {},
  options: RequestInit = {}
): Promise<{ data: T; headers: Headers }> {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    searchParams.set(key, String(value));
  });

  const qs = searchParams.toString();
  const url = `${BASE_URL}/wp-json/wc/v3/${endpoint}${qs ? `?${qs}` : ""}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: getWooAuthHeader(),
      ...options.headers,
    },
  });

  if (!res.ok) {
    // Intentar preservar el error estructurado de WooCommerce
    try {
      const err = await res.json() as { code?: string; message?: string };
      throw new WooCommerceError(
        err.code ?? "woocommerce_error",
        err.message ?? `Error ${res.status}`,
        res.status
      );
    } catch (e) {
      if (e instanceof WooCommerceError) throw e;
      throw new WooCommerceError("woocommerce_error", `Error ${res.status} ${res.statusText}`, res.status);
    }
  }

  const data = await res.json();
  return { data, headers: res.headers };
}

// Store status (pausa de tienda / modo catálogo)

export interface StoreStatus {
  /** Cuando es true, se deshabilita la compra en todo el sitio (lanzamiento de colección). */
  paused: boolean;
  /** Mensaje a mostrar mientras la tienda está en pausa. */
  message: string;
}

const STORE_OPEN: StoreStatus = { paused: false, message: "" };

/**
 * Lee el interruptor de pausa desde el endpoint propio de WordPress
 * (`/wp-json/rosapastell/v1/store-status`, definido en el mu-plugin
 * `rosapastell-store-pause.php`).
 *
 * Las lecturas frescas del checkout fallan cerradas ante errores. El catálogo
 * puede seguir mostrándose, pero nunca autoriza una compra sin verificarlo.
 *
 * @param opts.fresh  Salta la caché ISR (úsalo en la validación de `/api/orders`).
 */
export async function getStoreStatus(opts?: { fresh?: boolean }): Promise<StoreStatus> {
  try {
    const res = await fetch(`${BASE_URL}/wp-json/rosapastell/v1/store-status`, {
      ...(opts?.fresh
        ? { cache: "no-store" }
        : { next: { revalidate: 60, tags: ["store-status"] } }),
    });
    if (!res.ok) throw new Error("No se pudo comprobar el estado de la tienda.");
    const data = (await res.json()) as Partial<StoreStatus>;
    if (typeof data.paused !== "boolean") throw new Error("Estado de tienda inválido.");
    return {
      paused: Boolean(data.paused),
      message: typeof data.message === "string" ? data.message : "",
    };
  } catch (error) {
    if (opts?.fresh) throw error;
    return STORE_OPEN;
  }
}

// Products

// Excluir anexos de plugins (por ejemplo HTML de SEO) que la tienda no usa.
// meta_data se conserva para resolver los precios mayoristas existentes.
const PRODUCT_FIELDS = "id,name,slug,type,status,description,short_description,sku,price,regular_price,sale_price,on_sale,stock_status,stock_quantity,categories,images,attributes,variations,related_ids,date_created,date_modified,permalink,meta_data";
const VARIATION_FIELDS = "id,sku,price,regular_price,sale_price,on_sale,stock_status,stock_quantity,attributes,image,meta_data";
const CATEGORY_FIELDS = "id,name,slug,parent,description,image,count";

/**
 * Listados de productos. Por defecto usan la etiqueta de listados; quien lea
 * desde una ficha (relacionados) debe pasar `tags: []` para que los webhooks
 * no marquen todas las fichas como viejas.
 */
export async function getProducts(
  params: Record<string, string | number> = {},
  options?: { revalidate?: number; tags?: string[] }
): Promise<WooPaginatedResponse<WooProduct>> {
  const { data, headers } = await wooFetch<WithMeta<WooProduct>[]>("products", {
    per_page: 16,
    status: "publish",
    stock_status: "instock",
    _fields: PRODUCT_FIELDS,
    ...params,
  }, options ? {
    next: {
      revalidate: options.revalidate ?? PRODUCT_CACHE.next.revalidate,
      tags: options.tags ?? PRODUCT_CACHE.next.tags,
    },
  } : PRODUCT_CACHE);

  return {
    data: data.map(({ meta_data, ...p }) => ({
      ...p,
      ...parseWholesalePrice(meta_data),
    })),
    totalPages: Number(headers.get("x-wp-totalpages") || 1),
    total: Number(headers.get("x-wp-total") || 0),
  };
}

/**
 * Tallas con existencias de toda la tienda. Es una sola entrada de caché que
 * comparten todas las categorías: los webhooks de stock la renuevan y las
 * visitas la mantienen al día.
 */
export async function getSizeIndex(): Promise<SizeIndex> {
  const { data } = await wooFetch<unknown>("rp-catalog/sizes", {}, {
    ...PRODUCT_CACHE,
    signal: AbortSignal.timeout(8000),
  });
  return parseSizeIndex(data);
}

export async function getProductBySlug(
  slug: string
): Promise<WooProduct | null> {
  const { data } = await wooFetch<WithMeta<WooProduct>[]>("products", {
    slug,
    status: "publish",
    stock_status: "instock",
    _fields: PRODUCT_FIELDS,
  }, productPageCache([productSlugTag(slug)]));
  if (!data[0]) return null;
  const { meta_data, ...p } = data[0];
  return { ...p, ...parseWholesalePrice(meta_data) };
}

/**
 * Destino para un producto publicado que ya no se vende (agotado): su categoría
 * con productos disponibles o, si ninguna tiene, el listado de colecciones.
 * Devuelve null si el producto no existe, para responder "no encontrado".
 */
export async function getUnavailableProductRedirect(slug: string): Promise<string | null> {
  const { data } = await wooFetch<{ categories?: { slug: string }[] }[]>("products", {
    slug,
    status: "publish",
    _fields: "categories",
  }, productPageCache([productSlugTag(slug)]));
  if (!data[0]) return null;
  for (const { slug: categorySlug } of data[0].categories ?? []) {
    const category = await getCategoryBySlug(categorySlug, productPageCache([productSlugTag(slug)]));
    if (category && category.count > 0) return `/categorias/${category.slug}`;
  }
  return "/colecciones";
}

export async function getProductVariations(
  productId: number
): Promise<WooVariation[]> {
  const { data } = await wooFetch<WithMeta<WooVariation>[]>(
    `products/${productId}/variations`,
    { per_page: 100, _fields: VARIATION_FIELDS },
    productPageCache([productIdTag(productId)])
  );
  return data.map(({ meta_data, ...v }) => ({
    ...v,
    ...parseWholesalePrice(meta_data),
  }));
}

/**
 * Slugs de productos por id, siempre frescos: los webhooks de pedido traen
 * `product_id` pero no el slug, y lo necesitan para invalidar solo esas fichas.
 */
export async function getProductSlugsByIds(ids: number[]): Promise<Map<number, string>> {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 100);
  const slugs = new Map<number, string>();
  if (unique.length === 0) return slugs;
  const { data } = await wooFetch<{ id: number; slug: string }[]>("products", {
    include: unique.join(","),
    per_page: 100,
    status: "any",
    _fields: "id,slug",
  }, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  for (const { id, slug } of data) {
    if (typeof id === "number" && typeof slug === "string" && slug) slugs.set(id, slug);
  }
  return slugs;
}

export async function getAllProductSlugs(): Promise<string[]> {
  const slugs: string[] = [];
  let page = 1;
  let totalPages = 1;

  try {
    while (page <= totalPages) {
      const result = await getProducts({ per_page: 100, page, _fields: "slug" });
      slugs.push(...result.data.map((p) => p.slug));
      totalPages = result.totalPages;
      page++;
    }
  } catch {
    // Return empty array during build if API not configured
    return [];
  }

  return slugs;
}

export async function searchProducts(
  query: string,
  page = 1
): Promise<WooPaginatedResponse<WooProduct>> {
  return getProducts({ search: query, page });
}

// Categories

export async function getCategories(
  params: Record<string, string | number> = {},
  options?: { revalidate: number }
): Promise<WooCategory[]> {
  const { data } = await wooFetch<WooCategory[]>("products/categories", {
    per_page: 100,
    hide_empty: 1,
    _fields: CATEGORY_FIELDS,
    ...params,
  }, options ? { next: { ...CATEGORY_CACHE.next, revalidate: options.revalidate } } : CATEGORY_CACHE);
  return data;
}

export async function getCategoryBySlug(
  slug: string,
  cache: RequestInit = CATEGORY_CACHE
): Promise<WooCategory | null> {
  const { data } = await wooFetch<WooCategory[]>("products/categories", {
    slug,
    _fields: CATEGORY_FIELDS,
  }, cache);
  return data[0] || null;
}

export async function getAllCategorySlugs(): Promise<string[]> {
  try {
    const categories = await getCategories();
    return categories.map((c) => c.slug);
  } catch {
    return [];
  }
}

// Orders

export async function createOrder(
  orderData: CreateOrderPayload,
  checkoutKey: string
): Promise<WooOrder> {
  const { data } = await wooFetch<WooOrder>("rp-checkout/orders", {}, {
    method: "POST",
    headers: { "X-RP-Checkout-Key": checkoutKey },
    body: JSON.stringify(orderData),
  });
  return data;
}

export async function getPaymentReadiness(orderId: number, orderKey: string) {
  const { data } = await wooFetch<{ amount_in_cents: number; currency: string; expiration_time: string }>(`rp-checkout/orders/${orderId}/readiness`, {}, {
    method: "POST", cache: "no-store", body: JSON.stringify({ order_key: orderKey }),
  });
  return data;
}

export async function applyWompiPayment(orderId: number, event: { transaction_id: string; status: string; amount_in_cents: number; currency: string }) {
  const { data } = await wooFetch<{ ok: boolean; review?: boolean }>(`rp-checkout/orders/${orderId}/payment`, {}, {
    method: "POST", cache: "no-store", body: JSON.stringify(event),
  });
  return data;
}

export async function getOrder(orderId: number, fresh = false): Promise<WooOrder> {
  const { data } = await wooFetch<WooOrder>(`orders/${orderId}`, {}, fresh ? { cache: "no-store" } : {});
  return data;
}

export async function updateOrderStatus(
  orderId: number,
  status: string
): Promise<WooOrder> {
  const { data } = await wooFetch<WooOrder>(`orders/${orderId}`, {}, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
  return data;
}

/** Actualización genérica de orden (estado, meta_data, etc.). */
export async function updateOrder(
  orderId: number,
  payload: Record<string, unknown>
): Promise<WooOrder> {
  const { data } = await wooFetch<WooOrder>(`orders/${orderId}`, {}, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  return data;
}

/** Marca de meta que identifica una cancelación automática por sobreventa. */
export const OVERSOLD_AUTOCANCEL_META = "_rp_autocancel_oversold";
