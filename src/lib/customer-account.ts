import { getWooAuthHeader } from "@/lib/woocommerce";
import { WHOLESALE_ROLES } from "@/types/auth";

const WP_URL = process.env.WOOCOMMERCE_URL!;

/** Roles whose accounts www may recover. Staff roles are never returned. */
export const SELF_SERVICE_ROLES: readonly string[] = ["customer", "subscriber", ...WHOLESALE_ROLES];

export interface StoreAccount {
  id: number;
  email: string;
  role: string;
  first_name?: string;
  meta_data?: { key: string; value: unknown }[];
}

export class AccountLookupError extends Error {}

/**
 * Finds a retail or wholesale account by exact email. WooCommerce's customers
 * endpoint only lists the `customer` role by default, which hid every mayorista.
 */
export async function findStoreAccountByEmail(email: string): Promise<StoreAccount | null> {
  const res = await fetch(
    `${WP_URL}/wp-json/wc/v3/customers?role=all&email=${encodeURIComponent(email)}`,
    { headers: { Authorization: getWooAuthHeader() } },
  );
  if (!res.ok) throw new AccountLookupError(`customers lookup failed: ${res.status}`);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new AccountLookupError("customers lookup returned an invalid shape");
  const wanted = email.trim().toLowerCase();
  return (
    (rows as StoreAccount[]).find(
      (row) =>
        typeof row?.id === "number" &&
        typeof row.email === "string" &&
        row.email.toLowerCase() === wanted &&
        SELF_SERVICE_ROLES.includes(row.role),
    ) ?? null
  );
}
