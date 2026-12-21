import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import {
  getProductBySlug,
  getProductVariations,
  getUnavailableProductRedirect,
  getProducts,
} from "@/lib/woocommerce";
import { ProductView } from "@/components/product/ProductView";
import { ProductGrid } from "@/components/product/ProductGrid";
import { ProductReviews } from "@/components/product/ProductReviews";
import { ProductJsonLd } from "@/components/seo/ProductJsonLd";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { RecentlyViewed } from "@/components/product/RecentlyViewed";
import { formatPrice } from "@/lib/formatters";
import { productMetaDescription } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { getProductReviews } from "@/lib/reviews";
import { PRODUCT_EXTRAS_REVALIDATE } from "@/lib/catalog-cache";
import type { WooProduct } from "@/types/product";

// La ruta se genera en cada visita (sin generateStaticParams). A WordPress lo
// protege la caché de datos de cada lectura: una hora y etiquetas propias de la
// prenda, que los webhooks invalidan solo cuando esa prenda cambia (stock,
// precio, edición). Así un rastreador que recorre todo el catálogo no dispara
// cientos de consultas. Debe ser un literal (Next lo lee de forma estática):
// igual a PRODUCT_PAGE_REVALIDATE en src/lib/catalog-cache.ts.
export const revalidate = 86400;
export const dynamicParams = true;
interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return {};

  // Descripción única basada en el short_description real del producto (mejor
  // CTR en resultados). Cae a una plantilla si el producto no tiene resumen.
  const summary = product.short_description
    ? product.short_description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : "";
  const description = productMetaDescription(product.name, summary, formatPrice(product.price));
  const canonical = `${SITE_URL}/producto/${slug}`;
  const ogImages = product.images.map((img) => ({
    url: img.src,
    alt: img.alt || product.name,
    width: 800,
    height: 800,
  }));

  return {
    title: product.name,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${product.name} | ${SITE_NAME}`,
      description,
      url: canonical,
      type: "website",
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: `${product.name} | ${SITE_NAME}`,
      description,
      images: ogImages.slice(0, 1).map((i) => ({ url: i.url, alt: i.alt })),
    },
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    // Un producto agotado no se muestra (no se puede comprar): se envía a su línea,
    // donde hay prendas parecidas disponibles. Google lo trata como redirección
    // permanente y pasa el posicionamiento a la categoría. Si vuelve a haber
    // existencias, la página reaparece sola.
    const destination = await getUnavailableProductRedirect(slug);
    if (destination) permanentRedirect(destination);
    notFound();
  }

  const category = product.categories[0];

  const variations = product.type === "variable"
    ? await getProductVariations(product.id)
    : [];

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: "Inicio", href: "/" },
          ...(category
            ? [{ name: category.name, href: `/categorias/${category.slug}` }]
            : []),
          { name: product.name, href: `/producto/${slug}` },
        ]}
      />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb */}
        <nav className="text-sm text-warm-400 mb-6" aria-label="Ruta de navegación">
          <ol className="flex items-center gap-2 flex-wrap">
            <li><Link href="/" className="hover:text-burgundy-500 transition-colors">Inicio</Link></li>
            {category && (
              <>
                <li aria-hidden>/</li>
                <li>
                  <Link
                    href={`/categorias/${category.slug}`}
                    className="hover:text-burgundy-500 transition-colors"
                  >
                    {category.name}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>/</li>
            <li className="text-warm-700 font-medium truncate max-w-50">
              {product.name}
            </li>
          </ol>
        </nav>

        <ProductView product={product} variations={variations} />

        <Suspense fallback={null}>
          <ProductReviewsSection product={product} />
        </Suspense>

        <RecentlyViewed
          current={{
            id: product.id,
            name: product.name,
            slug: product.slug,
            price: product.price,
            image: product.images[0]?.src ?? "",
          }}
        />

        <Suspense fallback={null}>
          <RelatedProducts product={product} />
        </Suspense>
      </div>
    </>
  );
}

async function ProductReviewsSection({ product }: { product: WooProduct }) {
  const reviews = await getProductReviews(product.id);
  return (
    <>
      <ProductJsonLd product={product} reviews={reviews} />
      <ProductReviews productId={product.id} reviews={reviews} />
    </>
  );
}

// Sin etiqueta de listados: los webhooks la invalidan con cada pedido y eso
// marcaría como viejas todas las fichas. Una recomendación con días de
// retraso no vende nada agotado (la ficha redirige y el checkout verifica).
const RELATED_CACHE = { revalidate: PRODUCT_EXTRAS_REVALIDATE, tags: [] };

async function RelatedProducts({ product }: { product: WooProduct }) {
  const category = product.categories[0];
  let relatedProducts: WooProduct[];
  try {
    const result = product.related_ids.length > 0
      ? await getProducts({ include: product.related_ids.slice(0, 4).join(","), per_page: 4 }, RELATED_CACHE)
      : category
        ? await getProducts({ category: String(category.id), per_page: 5, exclude: String(product.id) }, RELATED_CACHE)
        : { data: [] };
    relatedProducts = result.data.slice(0, 4);
  } catch {
    // Un fallo en recomendaciones no debe impedir seleccionar/comprar la prenda.
    console.error("[Catalog] No se pudieron cargar los productos relacionados");
    return null;
  }

  if (relatedProducts.length === 0) return null;
  return (
    <section className="mt-16 pt-14 border-t border-warm-100">
      <div className="flex items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-rose-400 mb-1.5">
            También te puede gustar
          </p>
          <h2 className="font-heading text-2xl sm:text-3xl text-warm-900">
            {product.related_ids.length > 0
              ? "Productos Relacionados"
              : category
                ? `Más de ${category.name}`
                : "Más Productos"}
          </h2>
        </div>
        {category && (
          <Link
            href={`/categorias/${category.slug}`}
            className="shrink-0 text-sm font-medium text-burgundy-500 hover:text-burgundy-700 transition-colors underline underline-offset-4"
          >
            Ver colección →
          </Link>
        )}
      </div>
      <ProductGrid products={relatedProducts} />
    </section>
  );
}
