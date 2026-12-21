"use client";

import { useEffect, useState } from "react";
import type { LiveStock } from "@/lib/live-stock-merge";

const REFRESH_MS = 30_000;

/**
 * Stock al día de la prenda: al abrir la ficha, al volver a la pestaña y cada
 * 30 s mientras está visible. Si una consulta falla se conserva el último dato
 * (o el de la página); nunca se marca "agotado" por un error de red.
 */
export function useLiveStock(productId: number): LiveStock | null {
  const [stock, setStock] = useState<LiveStock | null>(null);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;

    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      controller?.abort();
      controller = new AbortController();
      fetch(`/api/stock/${productId}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: LiveStock | null) => {
          if (active && data && data.id === productId && Array.isArray(data.variations)) setStock(data);
        })
        .catch(() => {});
    };

    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [productId]);

  return stock;
}
