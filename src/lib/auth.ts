import { cookies } from "next/headers";
import type { WPUser } from "@/types/auth";
import { WHOLESALE_ROLES } from "@/types/auth";

const WP_URL = process.env.WOOCOMMERCE_URL!;
const AUTH_COOKIE = "rp_auth_token";

/** WordPress (nginx) rejected the login for too many attempts from this IP. */
export class LoginThrottledError extends Error {
  constructor() {
    super("Demasiados intentos de inicio de sesión. Espera un minuto e inténtalo de nuevo.");
    this.name = "LoginThrottledError";
  }
}

export const LOGIN_FAILED_MESSAGE =
  "El correo o la contraseña no son correctos. Revísalos o usa «¿Olvidaste tu contraseña?».";
export const LOGIN_UNAVAILABLE_MESSAGE =
  "No pudimos iniciar sesión en este momento. Inténtalo de nuevo en unos minutos.";
export const REGISTER_FAILED_MESSAGE =
  "No pudimos crear la cuenta. Revisa los datos e inténtalo de nuevo.";

export async function wpLogin(
  username: string,
  password: string
): Promise<{ token: string; user: WPUser }> {
  const res = await fetch(`${WP_URL}/wp-json/jwt-auth/v1/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (res.status === 429) throw new LoginThrottledError();
  if (!res.ok) {
    // WordPress responde en inglés y con HTML ("<strong>Error:</strong> Unknown
    // email address…"), y distinguir "correo desconocido" de "contraseña
    // incorrecta" revela qué correos tienen cuenta. Se muestra un único mensaje.
    const err = await res.json().catch(() => ({}));
    const code = String(err?.code || "");
    throw new Error(
      res.status >= 500 || !/invalid_email|invalid_username|incorrect_password|empty_/.test(code)
        ? LOGIN_UNAVAILABLE_MESSAGE
        : LOGIN_FAILED_MESSAGE
    );
  }

  const data = await res.json();
  const token: string = data.token;

  // Obtener datos completos del usuario (incluyendo roles)
  const meRes = await fetch(`${WP_URL}/wp-json/wp/v2/users/me?context=edit`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!meRes.ok) throw new Error("No se pudo obtener el perfil del usuario");

  const meData = await meRes.json();

  const roles: string[] = meData.roles || [];
  const isWholesale = roles.some((r) =>
    WHOLESALE_ROLES.includes(r as (typeof WHOLESALE_ROLES)[number])
  );

  const user: WPUser = {
    id: meData.id,
    name: meData.name || data.user_display_name,
    email: meData.email || data.user_email,
    roles,
    isWholesale,
  };

  return { token, user };
}

export async function wpRegister(payload: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
}): Promise<{ token: string; user: WPUser }> {
  // Crear cliente en WooCommerce (crea usuario de WordPress al mismo tiempo)
  const { getWooAuthHeader } = await import("@/lib/woocommerce");
  const res = await fetch(
    `${WP_URL}/wp-json/wc/v3/customers`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: getWooAuthHeader() },
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
        first_name: payload.firstName,
        last_name: payload.lastName,
        username: payload.email,
        billing: {
          first_name: payload.firstName,
          last_name: payload.lastName,
          email: payload.email,
          phone: payload.phone || "",
        },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    // WooCommerce puede responder en inglés y con HTML: nunca se muestra tal cual.
    const code = String(err?.code || "");
    const msg = String(err?.message || "").replace(/<[^>]+>/g, "").trim();

    if (
      /email-exists|username-exists/.test(code) ||
      msg.includes("already registered") ||
      msg.includes("ya hay una cuenta") ||
      msg.includes("ya existe") ||
      msg.includes("registrada con")
    ) {
      throw new Error("EMAIL_ALREADY_REGISTERED");
    }
    if (/invalid.?email/i.test(code)) throw new Error("El correo electrónico no es válido.");
    throw new Error(REGISTER_FAILED_MESSAGE);
  }

  // Hacer login automáticamente después del registro
  return wpLogin(payload.email, payload.password);
}

export async function getUserFromCookie(): Promise<WPUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE)?.value;
    if (!token) return null;

    const res = await fetch(`${WP_URL}/wp-json/wp/v2/users/me?context=edit`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (!res.ok) return null;

    const meData = await res.json();
    const roles: string[] = meData.roles || [];

    return {
      id: meData.id,
      name: meData.name,
      email: meData.email,
      roles,
      isWholesale: roles.some((r) =>
        WHOLESALE_ROLES.includes(r as (typeof WHOLESALE_ROLES)[number])
      ),
    };
  } catch {
    return null;
  }
}

export const AUTH_COOKIE_NAME = AUTH_COOKIE;
export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7, // 7 días
};
