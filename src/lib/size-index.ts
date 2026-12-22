/**
 * Tallas con existencias reales, para el filtro del catálogo.
 *
 * El atributo "Talla" de una prenda lista todas las tallas que se crearon,
 * aunque estén agotadas. El índice (MU-plugin `rosapastell-size-index.php`)
 * trae solo las que tienen inventario, de toda la tienda en una respuesta.
 */
export interface SizeOption {
  slug: string;
  name: string;
}

export interface SizeIndex {
  sizes: SizeOption[];
  products: { id: number; categories: number[]; sizes: string[] }[];
}

/** Valida la respuesta: un formato inesperado nunca debe leerse como "agotado". */
export function parseSizeIndex(data: unknown): SizeIndex {
  const index = data as SizeIndex | null;
  const valid =
    Array.isArray(index?.sizes) &&
    index.sizes.every((s) => typeof s?.slug === "string" && typeof s.name === "string") &&
    Array.isArray(index.products) &&
    index.products.every(
      (p) => Number.isInteger(p?.id) && Array.isArray(p.categories) && Array.isArray(p.sizes),
    );
  if (!valid) throw new Error("Índice de tallas inválido");
  return index as SizeIndex;
}

const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const fold = (value: string) =>
  value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Posición de una talla en el filtro (letras, Única, números) o null si no es
 * una talla: en algunas prendas "Talla" guarda diseños ("Snoopy", "Tazas").
 */
function sizeRank(name: string): number | null {
  const [first] = name.trim().toUpperCase().split("-");
  const letter = LETTERS.indexOf(first);
  if (letter >= 0) return letter + (name.includes("-") ? 0.5 : 0);
  if (fold(name) === "unica") return 50;
  const number = /^(\d{1,2})(?:\s*[/-]\s*\d{1,2}|\s+meses)?$/i.exec(name.trim());
  // Las tallas en meses van antes que las de años.
  if (number) return (/meses/i.test(name) ? 60 : 100) + Number(number[1]);
  return null;
}

/** Tallas disponibles en una categoría, en el orden en que se muestran. */
export function availableSizes(index: SizeIndex, categoryId: number): SizeOption[] {
  const inStock = new Set(
    index.products.filter((p) => p.categories.includes(categoryId)).flatMap((p) => p.sizes),
  );
  return index.sizes
    .map((size) => ({ size, rank: sizeRank(size.name) }))
    .filter((s): s is { size: SizeOption; rank: number } => s.rank !== null && inStock.has(s.size.slug))
    .sort((a, b) => a.rank - b.rank)
    .map(({ size }) => size);
}

/** Talla pedida en la URL (`?talla=M`, `?talla=única`), por nombre o slug. */
export function findSize(index: SizeIndex, value: string): SizeOption | null {
  const wanted = fold(value);
  return index.sizes.find((s) => fold(s.name) === wanted || fold(s.slug) === wanted) ?? null;
}

/** Prendas de la categoría con existencias en esa talla (orden estable: misma URL, misma caché). */
export function productIdsWithSize(index: SizeIndex, categoryId: number, slug: string): number[] {
  return index.products
    .filter((p) => p.sizes.includes(slug) && p.categories.includes(categoryId))
    .map((p) => p.id)
    .sort((a, b) => a - b);
}
