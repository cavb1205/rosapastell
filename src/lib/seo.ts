import { SITE_NAME } from "@/lib/constants";

/** Longitud que Google suele mostrar completa en los resultados. */
export const META_DESCRIPTION_MAX = 160;

/** Recorta en un límite de palabra y añade "…" si el texto supera el máximo. */
export function clampDescription(text: string, max = META_DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const atWord = cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max * 0.6)));
  return `${atWord.replace(/[\s,.;:—-]+$/, "")}…`;
}

/**
 * Descripción única por producto: el nombre va primero (muchos productos comparten el
 * mismo resumen, p. ej. "Pijama toda en rib"), luego el resumen, el precio y el envío.
 * Si no cabe, se recorta el resumen y nunca el nombre, el precio ni el envío.
 */
export function productMetaDescription(name: string, summary: string, price: string): string {
  const tail = ` ${price} COP. Envíos a toda Colombia.`;
  const cleanSummary = summary.replace(/\s+/g, " ").trim().replace(/[\s.;:,]+$/, "");
  const head = cleanSummary
    ? `${name} — ${cleanSummary}.`
    : `Compra ${name} en ${SITE_NAME}.`;
  if (head.length + tail.length <= META_DESCRIPTION_MAX) return head + tail;
  const room = META_DESCRIPTION_MAX - tail.length;
  return clampDescription(head, room) + tail;
}

/**
 * Descripción de categoría a partir del texto de WooCommerce: usa frases completas
 * (nunca corta a mitad de frase si puede evitarlo) y añade el envío si cabe.
 */
export function categoryMetaDescription(summary: string, fallback: string): string {
  const tail = " Envíos a toda Colombia.";
  const clean = summary.replace(/\s+/g, " ").trim();
  if (!clean) return clampDescription(fallback + tail);
  const sentences = clean.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((s) => s.trim()) ?? [clean];
  let text = "";
  for (const s of sentences) {
    const next = text ? `${text} ${s}` : s;
    if (next.length + tail.length > META_DESCRIPTION_MAX) break;
    text = next;
  }
  if (text) return text + tail;
  return clampDescription(sentences[0]);
}
