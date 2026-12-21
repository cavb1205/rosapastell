"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem, CartState } from "@/types/cart";

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      drawerOpen: false,

      openDrawer: () => set({ drawerOpen: true }),
      closeDrawer: () => set({ drawerOpen: false }),

      addItem: (item: CartItem) => {
        set((state) => {
          const existingIndex = state.items.findIndex(
            (i) =>
              i.productId === item.productId &&
              i.variationId === item.variationId
          );

          if (existingIndex >= 0) {
            const existing = state.items[existingIndex];
            const max = item.stockQuantity ?? existing.stockQuantity ?? 99;
            const updated = [...state.items];
            updated[existingIndex] = {
              ...existing,
              quantity: Math.min(existing.quantity + item.quantity, max),
              stockQuantity: item.stockQuantity ?? existing.stockQuantity,
            };
            return { items: updated };
          }

          return { items: [...state.items, item] };
        });
      },

      removeItem: (productId: number, variationId?: number) => {
        set((state) => ({
          items: state.items.filter(
            (i) =>
              !(
                i.productId === productId &&
                i.variationId === (variationId ?? i.variationId)
              )
          ),
        }));
      },

      updateQuantity: (
        productId: number,
        quantity: number,
        variationId?: number
      ) => {
        if (quantity <= 0) {
          get().removeItem(productId, variationId);
          return;
        }

        set((state) => ({
          items: state.items.map((i) => {
            if (
              i.productId !== productId ||
              i.variationId !== (variationId ?? i.variationId)
            )
              return i;
            const max = i.stockQuantity ?? 99;
            return { ...i, quantity: Math.min(quantity, max) };
          }),
        }));
      },

      // Tope real informado por el servidor (no cambia la cantidad elegida:
      // el cliente ve el aviso y decide).
      setStockLimit: (productId: number, variationId: number | undefined, available: number) => {
        const limit = Math.max(0, available);
        const changes = get().items.some(
          (i) => i.productId === productId && i.variationId === variationId && i.stockQuantity !== limit
        );
        // Sin cambio no se toca el estado: el checkout vuelve a consultar al cambiar el carrito.
        if (!changes) return;
        set((state) => ({
          items: state.items.map((i) =>
            i.productId === productId && i.variationId === variationId ? { ...i, stockQuantity: limit } : i
          ),
        }));
      },

      clearCart: () => set({ items: [] }),

      getTotal: () => {
        return get().items.reduce(
          (sum, item) => sum + item.price * item.quantity,
          0
        );
      },

      getItemCount: () => {
        return get().items.reduce((sum, item) => sum + item.quantity, 0);
      },
    }),
    {
      name: "rosa-pastell-cart",
    }
  )
);
