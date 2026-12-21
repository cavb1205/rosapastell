"use client";

import { useMemo, useState } from "react";
import type { WooProduct, WooVariation } from "@/types/product";
import { ProductGallery } from "./ProductGallery";
import { ProductDetail } from "./ProductDetail";
import { getVariationAxes, findVariation } from "@/lib/variations";
import { useLiveStock } from "@/hooks/useLiveStock";
import { withLiveProduct, withLiveVariations } from "@/lib/live-stock-merge";

interface ProductViewProps {
  product: WooProduct;
  variations: WooVariation[];
}

/**
 * Envuelve galería + detalle para compartir la selección de variantes: al elegir
 * un color, la galería salta a la imagen de esa variación (si tiene una propia).
 */
export function ProductView({ product: cachedProduct, variations: cachedVariations }: ProductViewProps) {
  // La ficha llega de caché (hasta 24 h); el stock se superpone al día para que
  // tallas, "últimas unidades" y el tope del carrito reflejen el inventario real.
  const live = useLiveStock(cachedProduct.id);
  const product = useMemo(() => withLiveProduct(cachedProduct, live), [cachedProduct, live]);
  const variations = useMemo(
    () => withLiveVariations(cachedVariations, live, cachedProduct.id),
    [cachedVariations, live, cachedProduct.id]
  );
  const axes = useMemo(() => getVariationAxes(cachedProduct), [cachedProduct]);
  const [selection, setSelection] = useState<Record<string, string>>({});

  const selectedVariation = useMemo(
    () => findVariation(axes, variations, selection),
    [axes, variations, selection]
  );

  function handleChange(axisName: string, option: string) {
    setSelection((prev) => ({ ...prev, [axisName.trim().toLowerCase()]: option }));
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
      <ProductGallery
        images={product.images}
        productName={product.name}
        activeImageId={selectedVariation?.image?.id ?? null}
      />
      <ProductDetail
        product={product}
        axes={axes}
        variations={variations}
        selection={selection}
        selectedVariation={selectedVariation}
        onChange={handleChange}
      />
    </div>
  );
}
