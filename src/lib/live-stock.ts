import { getWooAuthHeader } from "@/lib/woocommerce";
import type { LiveStock, LiveStockEntry } from "@/lib/live-stock-merge";
import { productIdTag, productPageCache } from "@/lib/catalog-cache";

/**
 * Stock actual de una prenda para la FICHA (lo que ve el cliente al elegir
 * talla). La ficha completa vive 24 h en caché; esto se consulta aparte para
 * que el inventario mostrado no dependa de que lleguen los webhooks.
 *
 * Protección de WordPress en un lanzamiento (cientos de mayoristas en la misma
 * prenda): la respuesta va al CDN 20 s y, además, cada instancia comparte la
 * lectura en curso y guarda el resultado 5 s. Así una prenda cuesta a
 * WordPress una lectura cada ~20 s por región del CDN, no una por visitante.
 *
 * Es solo para mostrar. La compra se valida aparte con lecturas frescas y la
 * reserva atómica del backend (`src/lib/stock.ts`, RP_Stock_Guard).
 */

export class LiveStockNotFound extends Error {}

export const LIVE_STOCK_CDN_SECONDS = 20;
const MEMORY_MS = 5_000;
const TIMEOUT_MS = 5_000;
const MEMORY_LIMIT = 500;
const SHAPE_FIELDS = "id,status,type";
const FIELDS = "id,status,stock_status,stock_quantity";
const VARIATION_FIELDS = "id,stock_status,stock_quantity";
const STATUSES = new Set(["instock", "outofstock", "onbackorder"]);

const inflight = new Map<number, Promise<LiveStock>>();
const memory = new Map<number, { at: number; value: LiveStock }>();

function entry(row: unknown): LiveStockEntry {
  const r = row as Record<string, unknown> | null;
  if (!r || !Number.isInteger(r.id) || !STATUSES.has(r.stock_status as string)) {
    throw new Error("Respuesta de inventario inválida");
  }
  const quantity = r.stock_quantity;
  return {
    id: r.id as number,
    stock_status: r.stock_status as LiveStockEntry["stock_status"],
    stock_quantity: typeof quantity === "number" && Number.isFinite(quantity) ? quantity : null,
  };
}

async function read(path: string, cache: RequestInit = { cache: "no-store" }): Promise<unknown> {
  const res = await fetch(`${process.env.WOOCOMMERCE_URL}/wp-json/wc/v3/${path}`, {
    ...cache,
    headers: { Authorization: getWooAuthHeader() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) throw new LiveStockNotFound();
  if (!res.ok) throw new Error(`WooCommerce ${res.status}`);
  return res.json();
}

/** Estado del padre a partir de sus variaciones (como lo calcula WooCommerce). */
function parentStatus(variations: LiveStockEntry[]): LiveStockEntry["stock_status"] {
  if (variations.some((v) => v.stock_status === "instock")) return "instock";
  if (variations.some((v) => v.stock_status === "onbackorder")) return "onbackorder";
  return "outofstock";
}

/**
 * Una sola lectura fresca por prenda: las variaciones si es variable, el
 * producto si es simple. El tipo y la publicación casi nunca cambian: van en la
 * caché de datos con la etiqueta de la prenda, que el webhook de producto
 * invalida al editarla o despublicarla.
 */
async function load(productId: number): Promise<LiveStock> {
  const shape = (await read(`products/${productId}?_fields=${SHAPE_FIELDS}`, productPageCache([productIdTag(productId)]))) as Record<string, unknown>;
  // Borradores, privados y variaciones sueltas no se exponen: solo fichas.
  if (!shape || shape.status !== "publish" || shape.type === "variation") throw new LiveStockNotFound();

  if (shape.type !== "variable") {
    const product = (await read(`products/${productId}?_fields=${FIELDS}`)) as Record<string, unknown>;
    if (!product || product.status !== "publish") throw new LiveStockNotFound();
    return { ...entry(product), variations: [] };
  }

  const rows = await read(`products/${productId}/variations?per_page=100&_fields=${VARIATION_FIELDS}`);
  if (!Array.isArray(rows)) throw new Error("Respuesta de inventario inválida");
  const variations = rows.map(entry);
  return { id: productId, stock_status: parentStatus(variations), stock_quantity: null, variations };
}

export async function getLiveStock(productId: number, now = Date.now()): Promise<LiveStock> {
  const cached = memory.get(productId);
  if (cached && now - cached.at < MEMORY_MS) return cached.value;

  // Peticiones simultáneas por la misma prenda comparten una sola lectura.
  let pending = inflight.get(productId);
  if (!pending) {
    pending = load(productId)
      .then((value) => {
        if (memory.size >= MEMORY_LIMIT) memory.clear();
        memory.set(productId, { at: Date.now(), value });
        return value;
      })
      .finally(() => inflight.delete(productId));
    inflight.set(productId, pending);
  }
  return pending;
}
