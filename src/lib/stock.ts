import { getWooAuthHeader } from "@/lib/woocommerce";
import type { OrderLineItem } from "@/types/order";
import { checkoutBatches, readCheckoutBatches } from "./checkout-batches";

/**
 * Lectura fresca (sin caché) contra WooCommerce para detectar carritos obsoletos.
 * No reemplaza la reserva atómica del endpoint privado de checkout.
 *
 * Las lecturas van EN LOTE para no golpear WooCommerce con una petición por ítem
 * (crítico en el pico de un lanzamiento): los productos simples se piden juntos
 * con `?include=`, y las variaciones se agrupan por producto padre. Así N ítems
 * se resuelven en (1 + nº de padres distintos) peticiones en vez de N.
 *
 * Esta lectura es solo un aviso temprano. La reserva atómica se realiza en el
 * backend al crear el pedido. Una lectura incompleta bloquea la compra.
 */

interface StockData {
  stock_status?: "instock" | "outofstock" | "onbackorder";
  stock_quantity?: number | null;
  manage_stock?: boolean | "parent";
  backorders_allowed?: boolean;
}

export class StockValidationError extends Error {
  constructor() {
    super("No pudimos verificar la disponibilidad. Tu pedido no se confirmó; intenta nuevamente.");
    this.name = "StockValidationError";
  }
}

// Campos mínimos que necesitamos, para aligerar el payload de WooCommerce.
const STOCK_FIELDS = "id,stock_status,stock_quantity,manage_stock,backorders_allowed";

/** Clave única por ítem (variación o producto simple). */
function keyOf(item: Pick<OrderLineItem, "product_id" | "variation_id">): string {
  return `${item.product_id}:${item.variation_id ?? 0}`;
}

async function fetchJson(url: string): Promise<(StockData & { id: number })[]> {
  try {
    const res = await fetch(url, {
      headers: { Authorization: getWooAuthHeader() },
      cache: "no-store",
    });
    if (!res.ok) throw new StockValidationError();
    const rows: unknown = await res.json();
    if (!Array.isArray(rows) || rows.some((row) => !row || !Number.isInteger(row.id) ||
      !["instock", "outofstock", "onbackorder"].includes(row.stock_status) ||
      typeof row.backorders_allowed !== "boolean" ||
      ![true, false, "parent"].includes(row.manage_stock) ||
      (row.manage_stock === true && !Number.isFinite(row.stock_quantity)))) {
      throw new StockValidationError();
    }
    return rows;
  } catch {
    throw new StockValidationError();
  }
}

/**
 * Lee el estado de stock de todos los ítems en lote, sin caché.
 * Devuelve un mapa `product_id:variation_id` → StockData. Un ítem ausente en el
 * mapa (lote fallido, id inexistente) hace fallar la validación.
 */
async function fetchStockMap(
  lineItems: OrderLineItem[]
): Promise<Map<string, StockData>> {
  const WP_URL = process.env.WOOCOMMERCE_URL!;
  const map = new Map<string, StockData>();

  await readCheckoutBatches(checkoutBatches(lineItems), async ({ parentId, ids }) => {
    const endpoint = parentId ? `products/${parentId}/variations` : "products";
    const rows = await fetchJson(`${WP_URL}/wp-json/wc/v3/${endpoint}?include=${ids.join(",")}&per_page=100&_fields=${STOCK_FIELDS}`);
    for (const row of rows) map.set(parentId ? `${parentId}:${row.id}` : `${row.id}:0`, row);
  });
  if (lineItems.some((item) => !map.has(keyOf(item)))) throw new StockValidationError();
  return map;
}

/**
 * Ítems SIN stock suficiente AHORA (pre-creación del pedido), con las unidades
 * que quedan (0 si está agotado). Bloquea ítems agotados o cuya cantidad supera
 * el stock, salvo que el producto permita backorders (decisión explícita del dueño).
 */
export async function findStockShortfalls(
  lineItems: OrderLineItem[]
): Promise<{ index: number; available: number }[]> {
  const stockMap = await fetchStockMap(lineItems);
  const shortfalls: { index: number; available: number }[] = [];
  const quantities = new Map<string, number>();
  for (const item of lineItems) quantities.set(keyOf(item), (quantities.get(keyOf(item)) ?? 0) + item.quantity);

  lineItems.forEach((item, index) => {
    const data = stockMap.get(keyOf(item));
    if (!data) throw new StockValidationError();
    if (data.backorders_allowed === true) return;

    if (data.stock_status === "outofstock") {
      shortfalls.push({ index, available: 0 });
      return;
    }
    if (data.manage_stock && typeof data.stock_quantity === "number") {
      if (quantities.get(keyOf(item))! > data.stock_quantity) {
        shortfalls.push({ index, available: Math.max(0, data.stock_quantity) });
      }
    }
  });

  return shortfalls;
}

/** Índices de los line_items SIN stock suficiente AHORA. */
export async function findInsufficientStock(
  lineItems: OrderLineItem[]
): Promise<number[]> {
  return (await findStockShortfalls(lineItems)).map(({ index }) => index);
}

/**
 * Índices de los line_items que quedaron en stock NEGATIVO (post-creación del
 * pedido). Detecta la sobreventa por carrera de concurrencia: dos pedidos por la
 * última unidad descuentan ambos y uno deja el inventario en negativo.
 * Solo aplica a pedidos cuyo estado descuenta stock al crearse (p.ej. on-hold);
 * los pendientes de Wompi no descuentan, así que no disparan aquí.
 */
export async function findOversold(
  lineItems: OrderLineItem[]
): Promise<number[]> {
  const stockMap = await fetchStockMap(lineItems);
  const oversold: number[] = [];

  lineItems.forEach((item, index) => {
    const data = stockMap.get(keyOf(item));
    if (!data) throw new StockValidationError();
    if (data.backorders_allowed === true) return;
    if (
      data.manage_stock &&
      typeof data.stock_quantity === "number" &&
      data.stock_quantity < 0
    ) {
      oversold.push(index);
    }
  });

  return oversold;
}
