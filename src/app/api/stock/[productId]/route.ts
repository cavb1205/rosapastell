import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getLiveStock, LiveStockNotFound, LIVE_STOCK_CDN_SECONDS } from "@/lib/live-stock";

/**
 * Stock al día de una prenda para la ficha (ver `src/lib/live-stock.ts`).
 * El CDN guarda la respuesta 20 s para todos los visitantes; sin
 * stale-while-revalidate, para que nunca se muestre un dato más viejo que eso.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  if (!/^\d{1,9}$/.test(productId) || Number(productId) <= 0) {
    return NextResponse.json({ error: "Producto inválido" }, { status: 400 });
  }

  // Solo llegan aquí las consultas que el CDN no resolvió. Corta a quien
  // recorra ids para forzar lecturas a WordPress; holgado por CGNAT.
  const blocked = rateLimit(request, { limit: 120, windowMs: 60_000, prefix: "live-stock" });
  if (blocked) return blocked;

  try {
    const stock = await getLiveStock(Number(productId));
    return NextResponse.json(stock, {
      headers: { "Cache-Control": `public, max-age=0, s-maxage=${LIVE_STOCK_CDN_SECONDS}` },
    });
  } catch (error) {
    if (error instanceof LiveStockNotFound) {
      return NextResponse.json({ error: "No encontrado" }, {
        status: 404,
        headers: { "Cache-Control": "public, max-age=0, s-maxage=60" },
      });
    }
    // El cliente conserva el último dato que tenga; nunca se muestra "agotado" por un fallo.
    return NextResponse.json({ error: "Inventario no disponible" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
