/**
 * Clave anti-duplicado del checkout (cabecera `Idempotency-Key`).
 *
 * Si la respuesta del pedido se pierde (servidor lento en un lanzamiento) y el
 * cliente recarga y confirma el mismo carrito con los mismos datos, se reutiliza
 * la clave: el backend devuelve el pedido ya creado en vez de crear otro. Se
 * guarda por pestaña (sessionStorage) durante 30 min, el plazo de la reserva.
 *
 * Solo se guarda un resumen SHA-256 del pedido, nunca nombre, correo, teléfono
 * ni dirección.
 */

export interface AttemptStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const ATTEMPT_STORAGE_KEY = "rp-checkout-attempt";
export const ATTEMPT_TTL_MS = 30 * 60 * 1000;

interface SavedAttempt {
  digest: string;
  key: string;
  at: number;
}

/** Respaldo en memoria si el navegador no permite sessionStorage. */
const memory = new Map<string, string>();
const memoryStorage: AttemptStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

export function attemptStorage(): AttemptStorage {
  try {
    const probe = "rp-checkout-probe";
    sessionStorage.setItem(probe, "1");
    sessionStorage.removeItem(probe);
    return sessionStorage;
  } catch {
    return memoryStorage;
  }
}

export async function payloadDigest(payload: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function read(storage: AttemptStorage, now: number): SavedAttempt | null {
  try {
    const raw = JSON.parse(storage.getItem(ATTEMPT_STORAGE_KEY) ?? "null");
    if (!raw || typeof raw.digest !== "string" || typeof raw.key !== "string" || typeof raw.at !== "number") return null;
    if (now - raw.at > ATTEMPT_TTL_MS) return null;
    return raw;
  } catch {
    return null;
  }
}

/** Misma clave para el mismo pedido dentro del plazo; nueva si cambió algo. */
export async function attemptKeyFor(
  payload: string,
  storage: AttemptStorage,
  now = Date.now(),
  newKey: () => string = () => crypto.randomUUID(),
): Promise<string> {
  const digest = await payloadDigest(payload);
  const saved = read(storage, now);
  const attempt = saved?.digest === digest ? saved : { digest, key: newKey(), at: now };
  try {
    storage.setItem(ATTEMPT_STORAGE_KEY, JSON.stringify(attempt));
  } catch {
    // Sin espacio: la clave sirve igual para este envío.
  }
  return attempt.key;
}

export function forgetAttempt(storage: AttemptStorage): void {
  try {
    storage.removeItem(ATTEMPT_STORAGE_KEY);
  } catch {}
}

/**
 * Qué hacer con la clave según la respuesta de `POST /api/orders`:
 * - `forget`: el pedido se creó, o se rechazó por stock (el backend lo canceló).
 * - `conflict` (409): el intento ya se usó. Puede que el pedido SÍ exista; no se
 *   olvida sola: el cliente debe revisar y pedir explícitamente uno nuevo.
 * - `keep`: error de red o del servidor. Reintentar con la misma clave es lo
 *   seguro: si el pedido se alcanzó a crear, se recupera en vez de duplicarse.
 */
export function attemptOutcome(status: number, body: { stockError?: unknown } | null): "forget" | "conflict" | "keep" {
  if (status >= 200 && status < 300) return "forget";
  if (status === 409) return "conflict";
  if (status === 400 && body?.stockError) return "forget";
  return "keep";
}
