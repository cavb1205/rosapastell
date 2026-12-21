import type { WooProduct, WooVariation } from "@/types/product";

/** Forma pública de `/api/stock/[productId]` (sin dependencias de servidor). */
export interface LiveStockEntry {
  id: number;
  stock_status: "instock" | "outofstock" | "onbackorder";
  stock_quantity: number | null;
}

export interface LiveStock extends LiveStockEntry {
  variations: LiveStockEntry[];
}

/** Superpone el stock al día sobre los datos (en caché) de la ficha. */
export function withLiveProduct(product: WooProduct, live: LiveStock | null): WooProduct {
  if (!live || live.id !== product.id) return product;
  // En variables el padre no trae cantidad propia: se conserva la de la página.
  return { ...product, stock_status: live.stock_status, stock_quantity: live.stock_quantity ?? product.stock_quantity };
}

/**
 * Una variación que no venga en la respuesta conserva el dato de la página: la
 * compra igual se valida en el servidor, y ocultarla por un fallo parcial sería peor.
 */
export function withLiveVariations(variations: WooVariation[], live: LiveStock | null, productId: number): WooVariation[] {
  if (!live || live.id !== productId) return variations;
  const byId = new Map(live.variations.map((v) => [v.id, v]));
  return variations.map((v) => {
    const fresh = byId.get(v.id);
    return fresh ? { ...v, stock_status: fresh.stock_status, stock_quantity: fresh.stock_quantity } : v;
  });
}
