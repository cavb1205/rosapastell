import { getProducts } from "@/lib/woocommerce";
import { SITE_NAME, SITE_URL, STORE_LOCATION } from "@/lib/constants";

// Inventario local para Google Merchant Center (fichas locales gratuitas).
// Todo lo que se vende en la web también está en el local de Ambalá, así que
// cada producto en stock del feed principal se declara disponible en esa tienda.
// La cantidad es opcional en la especificación de Google y en WooCommerce vive
// en las variaciones (por talla); no la enviamos para no cargar el VPS.
// https://support.google.com/merchants/answer/14819809
export const dynamic = "force-static";
export const revalidate = 21600;

export async function GET(): Promise<Response> {
  const storeCode = STORE_LOCATION.googleStoreCode;
  const items: string[] = [];

  try {
    let page = 1;
    let totalPages = 1;
    // getProducts ya filtra status=publish y stock_status=instock, igual que /feed.xml.
    while (page <= totalPages) {
      const result = await getProducts({ per_page: 100, page, _fields: "id,images,price,regular_price" }, { revalidate: 21600 });
      for (const p of result.data) {
        // Mismos criterios que /feed.xml: sin imagen o sin precio el producto no está en el feed.
        const price = parseFloat(p.regular_price || p.price);
        if (!p.images?.[0]?.src || !Number.isFinite(price) || price <= 0) continue;
        items.push(
          [
            "  <item>",
            `    <g:id>${p.id}</g:id>`,
            `    <g:store_code>${storeCode}</g:store_code>`,
            "    <g:availability>in_stock</g:availability>",
            "  </item>",
          ].join("\n"),
        );
      }
      totalPages = result.totalPages;
      page++;
    }
  } catch (error) {
    console.error("[local-inventory.xml] Error generando el inventario local:", error);
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${SITE_NAME} — inventario local</title>
    <link>${SITE_URL.replace(/\/$/, "")}</link>
    <description>Disponibilidad en el punto de venta de ${STORE_LOCATION.locality}</description>
${items.join("\n")}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}
