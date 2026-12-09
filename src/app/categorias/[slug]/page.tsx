import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getCategories,
  getCategoryBySlug,
  getProducts,
} from "@/lib/woocommerce";
import { ProductGrid } from "@/components/product/ProductGrid";
import { Pagination } from "@/components/catalog/Pagination";
import { SortSelector } from "@/components/catalog/SortSelector";
import { SizeFilter } from "@/components/catalog/SizeFilter";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { sanitizeHTML } from "@/lib/sanitize";
import { SITE_NAME, SITE_URL, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { clampDescription } from "@/lib/seo";

export const revalidate = 300;

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; orderby?: string; talla?: string }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Number(pageParam || 1);
  const category = await getCategoryBySlug(slug);

  if (!category) return {};

  const styles = `${category.count} ${category.count === 1 ? "estilo disponible" : "estilos disponibles"}`;
  const wooSummary = category.description
    ? category.description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : "";
  const base = wooSummary
    ? `${category.name}: ${wooSummary}`
    : `Compra ${category.name} en ${SITE_NAME}: pijamas para mujer con ${styles}.`;
  const description = clampDescription(`${base} Envíos a toda Colombia.`);
  // Cada página de la paginación es indexable y canónica de sí misma (guía de Google).
  const canonical = `${SITE_URL}/categorias/${slug}${page > 1 ? `?page=${page}` : ""}`;
  const ogImages = category.image
    ? [{ url: category.image.src, alt: category.name, width: 800, height: 800 }]
    : [DEFAULT_OG_IMAGE];

  return {
    title: page > 1 ? `${category.name} — Página ${page}` : category.name,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${category.name} | ${SITE_NAME}`,
      description,
      url: canonical,
      type: "website",
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: `${category.name} | ${SITE_NAME}`,
      description,
      images: ogImages.slice(0, 1).map((i) => ({ url: i.url, alt: i.alt })),
    },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { page: pageParam, orderby = "date", talla } = await searchParams;
  const page = Math.max(1, Number(pageParam || 1));

  const [category, allCategories] = await Promise.all([
    getCategoryBySlug(slug),
    getCategories({ parent: 0 }),
  ]);

  if (!category) notFound();

  const sortMap: Record<string, { orderby: string; order: string }> = {
    popularity: { orderby: "popularity", order: "desc" },
    date: { orderby: "date", order: "desc" },
    price: { orderby: "price", order: "asc" },
    "price-desc": { orderby: "price", order: "desc" },
  };

  const sortParams = sortMap[orderby] || sortMap.date;

  const { data: rawProducts, totalPages } = await getProducts({
    category: String(category.id),
    page,
    // Cuando hay filtro de talla traemos más para compensar el filtrado client
    per_page: talla ? 100 : 16,
    ...sortParams,
  });

  // Filtrar por talla sobre los resultados (atributo local de WooCommerce)
  const products = talla
    ? rawProducts.filter((p) =>
        p.attributes.some(
          (a) =>
            a.name.toLowerCase() === "talla" &&
            a.options.some((o) => o.toLowerCase() === talla.toLowerCase())
        )
      )
    : rawProducts;

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: "Inicio", href: "/" },
          { name: category.name, href: `/categorias/${slug}` },
        ]}
      />
      {products.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "ItemList",
              name: category.name,
              numberOfItems: products.length,
              itemListElement: products.map((p, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: `${SITE_URL}/producto/${p.slug}`,
                name: p.name,
              })),
            }),
          }}
        />
      )}

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb */}
        <nav className="text-sm text-warm-400 mb-6" aria-label="Ruta de navegación">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-burgundy-500 transition-colors">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li className="text-warm-700 font-medium">{category.name}</li>
          </ol>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-heading text-3xl sm:text-4xl text-warm-900">
              {category.name}
            </h1>
            <p className="mt-1 text-warm-500 text-sm">
              {category.count} productos
            </p>
          </div>

          {/* Category links */}
          <div className="flex flex-wrap gap-2">
            {allCategories
              .filter((c) => c.count > 0 && c.slug !== "uncategorized")
              .slice(0, 6)
              .map((c) => (
                <Link
                  key={c.id}
                  href={`/categorias/${c.slug}`}
                  prefetch={false}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                    c.slug === slug
                      ? "bg-burgundy-500 text-white border-burgundy-500"
                      : "border-warm-200 text-warm-600 hover:border-burgundy-300 hover:text-burgundy-500"
                  }`}
                >
                  {c.name}
                </Link>
              ))}
          </div>
        </div>

        {/* Descripción de categoría — contenido único indexable (SEO) */}
        {category.description && (
          <div
            className="prose-category mb-8 max-w-3xl text-sm text-warm-600 leading-relaxed [&_a]:text-burgundy-500 [&_a:hover]:underline [&_h2]:font-heading [&_h2]:text-warm-900 [&_h2]:text-lg [&_h2]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1"
            dangerouslySetInnerHTML={{ __html: sanitizeHTML(category.description) }}
          />
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <Suspense>
            <SizeFilter />
          </Suspense>
          <Suspense>
            <SortSelector />
          </Suspense>
        </div>

        {products.length === 0 ? (
          <div className="py-20 text-center text-warm-400">
            <p className="text-lg font-medium mb-2">Sin resultados</p>
            <p className="text-sm">No hay productos disponibles en talla {talla}.</p>
          </div>
        ) : (
          <ProductGrid products={products} />
        )}

        {!talla && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            basePath={`/categorias/${slug}`}
            searchParams={orderby !== "date" ? { orderby } : {}}
          />
        )}
      </div>
    </>
  );
}
