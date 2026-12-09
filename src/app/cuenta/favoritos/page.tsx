import type { Metadata } from "next";
import { WishlistPage } from "@/components/cuenta/WishlistPage";

export const metadata: Metadata = {
  title: `Mis Favoritos`,
  robots: { index: false },
};

export default function FavoritosPage() {
  return <WishlistPage />;
}
