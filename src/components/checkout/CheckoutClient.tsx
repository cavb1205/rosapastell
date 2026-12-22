"use client";

import { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Tag, X, Loader2, CheckCircle2, LogIn, AlertCircle, CreditCard, MessageCircle } from "lucide-react";
import { useCartStore } from "@/store/cart";
import { useAuthStore } from "@/store/auth";
import { formatPrice } from "@/lib/formatters";
import { variantText, variantSummary } from "@/lib/variations";
import { COLOMBIAN_DEPARTMENTS } from "@/lib/constants";
import { isWompiCheckoutEnabled } from "@/lib/payment-methods";
import { useHydration } from "@/hooks/useHydration";
import Link from "next/link";
import type { CreateOrderPayload, WooCoupon } from "@/types/order";
import { orderSchema } from "@/lib/validations";
import { orderValidationMessage } from "@/lib/order-validation";
import { attemptKeyFor, attemptOutcome, attemptStorage, forgetAttempt, sendWithRetry } from "@/lib/checkout-attempt";

const schema = z.object({
  firstName: z.string().trim().min(2, "Nombre requerido").max(100, "El nombre admite máximo 100 caracteres"),
  lastName: z.string().trim().min(2, "Apellido requerido").max(100, "El apellido admite máximo 100 caracteres"),
  email: z.string().trim().email("Email inválido").max(255, "El correo admite máximo 255 caracteres"),
  phone: z.string().trim().min(7, "Teléfono requerido").max(30, "El teléfono admite máximo 30 caracteres"),
  department: z.string().trim().min(1, "Selecciona tu departamento").max(100, "Revisa el departamento"),
  city: z.string().trim().min(2, "Ciudad requerida").max(100, "La ciudad admite máximo 100 caracteres"),
  address: z.string().trim().min(5, "Dirección requerida").max(255, "La dirección admite máximo 255 caracteres"),
  paymentMethod: z.enum(["whatsapp", "wompi"]),
  notes: z.string().max(500, "Las observaciones admiten máximo 500 caracteres").optional(),
});

type FormData = z.infer<typeof schema>;

type AppliedCoupon = Pick<WooCoupon, "code" | "discount_type" | "amount" | "minimum_amount">;

function calcDiscount(coupon: AppliedCoupon, subtotal: number): number {
  const amount = parseFloat(coupon.amount);
  if (coupon.discount_type === "percent") return (subtotal * amount) / 100;
  if (coupon.discount_type === "fixed_cart") return Math.min(amount, subtotal);
  return 0;
}

const WOMPI_ENABLED = isWompiCheckoutEnabled();

export function CheckoutClient() {
  const [loading, setLoading] = useState(false);
  // Reintento automático en curso (servidor ocupado en un lanzamiento).
  const [busyRetry, setBusyRetry] = useState(false);
  const [error, setError] = useState("");
  const [stockError, setStockError] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  // 409: el intento ya se usó; el pedido puede existir. Ver `attemptOutcome`.
  const [attemptConflict, setAttemptConflict] = useState(false);
  // Aviso temprano: nombres de ítems del carrito que ya están agotados (G5).
  const [unavailable, setUnavailable] = useState<string[]>([]);

  // Cupón
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);

  const { items, getTotal, clearCart, setStockLimit } = useCartStore();
  const { user, isLoading: authLoading } = useAuthStore();
  const hydrated = useHydration();
  const router = useRouter();

  const isWholesale = user?.isWholesale ?? false;

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { paymentMethod: "whatsapp" },
  });

  const paymentMethod = watch("paymentMethod");

  const watchedCity = watch("city") ?? "";
  const isIbague = watchedCity.trim().toLowerCase().replace(/[áàä]/g, "a") === "ibague";
  const shippingType: "local" | "national" | null =
    watchedCity.trim().length >= 2 ? (isIbague ? "local" : "national") : null;

  const subtotal = getTotal();
  const discount = appliedCoupon ? calcDiscount(appliedCoupon, subtotal) : 0;
  const total = subtotal - discount;

  // Pre-llenado desde el perfil
  useEffect(() => {
    if (!user || prefilled) return;

    fetch("/api/cuenta/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((customer) => {
        if (!customer) return;
        const s = customer.shipping;
        const b = customer.billing;

        reset({
          paymentMethod: "whatsapp",
          firstName: s?.first_name || b?.first_name || "",
          lastName: s?.last_name || b?.last_name || "",
          email: b?.email || user.email || "",
          phone: b?.phone || s?.phone || "",
          department: s?.state || b?.state || "",
          city: s?.city || b?.city || "",
          address: s?.address_1 || b?.address_1 || "",
        });
        setPrefilled(true);
      })
      .catch(() => {});
  }, [user, prefilled, reset]);

  // Aviso de stock: dice qué líneas ya no alcanzan y cuántas unidades quedan.
  // Es un aviso "suave"; la validación dura sigue en POST /api/orders.
  const refreshStockWarning = useCallback((signal?: AbortSignal) => {
    if (items.length === 0) {
      setUnavailable([]);
      return;
    }
    fetch("/api/checkout/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.map((i) => ({
          product_id: i.productId,
          variation_id: i.variationId,
          quantity: i.quantity,
        })),
      }),
      signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { outOfStock?: number[]; available?: number[] } | null) => {
        if (!data?.outOfStock) return;
        const short = data.outOfStock
          .map((idx, pos) => ({ it: items[idx], left: data.available?.[pos] ?? 0 }))
          .filter(({ it }) => Boolean(it));
        // El tope del carrito queda en lo que realmente hay.
        for (const { it, left } of short) setStockLimit(it.productId, it.variationId, left);
        setUnavailable(short.map(({ it, left }) =>
          `${it.name} (${variantSummary(it.attributes, it.size)})` +
          (left > 0 ? `: pediste ${it.quantity}, quedan ${left}` : ": agotado")
        ));
      })
      .catch(() => {});
  }, [items, setStockLimit]);

  // Al entrar al checkout (y si cambia el carrito), avisar antes de llenar el formulario.
  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    refreshStockWarning(controller.signal);
    return () => controller.abort();
  }, [hydrated, refreshStockWarning]);

  // Aplicar cupón
  async function handleApplyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    setCouponLoading(true);
    setCouponError("");
    setAppliedCoupon(null);

    try {
      const res = await fetch(`/api/checkout/coupon?code=${encodeURIComponent(code)}`);
      const data = await res.json();

      if (!res.ok) {
        setCouponError(data.error || "Cupón no válido");
        return;
      }

      // Validar monto mínimo
      if (data.minimum_amount && parseFloat(data.minimum_amount) > subtotal) {
        setCouponError(
          `Este cupón requiere un mínimo de ${formatPrice(parseFloat(data.minimum_amount))}`
        );
        return;
      }

      setAppliedCoupon(data);
      setCouponInput("");
    } catch {
      setCouponError("Error al validar el cupón");
    } finally {
      setCouponLoading(false);
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponError("");
  }

  async function onSubmit(data: FormData) {
    setLoading(true);
    setError("");
    setStockError(false);
    setAttemptConflict(false);

    const isWompi = data.paymentMethod === "wompi";

    try {
      const orderPayload: CreateOrderPayload = {
        payment_method: isWompi ? "wompi" : "whatsapp",
        payment_method_title: isWompi ? "Tarjeta / PSE / Nequi (Wompi)" : "Transferencia / WhatsApp",
        set_paid: false,
        status: isWompi ? "pending" : "on-hold",
        billing: {
          first_name: data.firstName,
          last_name: data.lastName,
          email: data.email,
          phone: data.phone,
          address_1: data.address,
          city: data.city,
          state: data.department,
          country: "CO",
        },
        shipping: {
          first_name: data.firstName,
          last_name: data.lastName,
          address_1: data.address,
          city: data.city,
          state: data.department,
          country: "CO",
          phone: data.phone,
        },
        line_items: items.map((item) => ({
          product_id: item.productId,
          variation_id: item.variationId,
          quantity: item.quantity,
        })),
        ...(appliedCoupon && { coupon_lines: [{ code: appliedCoupon.code }] }),
        customer_note: data.notes,
      };

      const requestPayload = {
        ...orderPayload,
        _emailMeta: {
          items: items.map((i) => ({ name: i.name, size: i.size, variant: variantText(i.attributes, i.size), quantity: i.quantity, price: i.price, image: i.image })),
          subtotal,
          discount: discount > 0 ? discount : undefined,
          couponCode: appliedCoupon?.code,
          total,
        },
      };
      const validation = orderSchema.safeParse(requestPayload);
      if (!validation.success) {
        setError(orderValidationMessage(validation.error));
        return;
      }

      const storage = attemptStorage();
      const attemptKey = await attemptKeyFor(JSON.stringify(orderPayload), storage);
      const res = await sendWithRetry(
        async () => {
          const r = await fetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Idempotency-Key": attemptKey },
            body: JSON.stringify(validation.data),
          });
          return { status: r.status, body: await r.json().catch(() => ({})) };
        },
        { onRetry: () => setBusyRetry(true) },
      );

      if (res.status < 200 || res.status >= 300) {
        const errData = (res.body ?? {}) as { error?: unknown; stockError?: boolean };
        const outcome = attemptOutcome(res.status, errData);
        if (outcome === "forget") forgetAttempt(storage);
        if (outcome === "conflict") setAttemptConflict(true);
        if (errData.stockError) {
          setStockError(true);
          setError(typeof errData.error === "string" ? errData.error : "Uno o más productos se agotaron justo antes de confirmar tu pedido.");
          // Decir qué línea falló y cuántas quedan («pediste 40, quedan 30»).
          refreshStockWarning();
        } else {
          setError(typeof errData.error === "string" ? errData.error : "Ocurrió un error al procesar tu pedido. Por favor intenta de nuevo.");
        }
        return;
      }

      const order = res.body as { id: number; number: string; total: string; payment_method: string };
      forgetAttempt(storage);
      clearCart();

      if (order.payment_method === "wompi") {
        const amountInCents = Math.round(Number(order.total) * 100);
        const params = new URLSearchParams({
          orderId: String(order.id),
          order: order.number,
          amount: String(amountInCents),
          email: data.email,
          name: `${data.firstName} ${data.lastName}`,
          phone: data.phone,
        });
        router.push(`/checkout/wompi?${params.toString()}`);
        return;
      }

      const guestParams = !user
        ? `&guestEmail=${encodeURIComponent(data.email)}&guestName=${encodeURIComponent(data.firstName)}&guestLastName=${encodeURIComponent(data.lastName)}`
        : "";
      router.push(`/checkout/whatsapp?order=${order.number}&total=${Number(order.total)}${guestParams}`);
    } catch {
      setError("Ocurrió un error de conexión. Por favor intenta de nuevo.");
    } finally {
      setLoading(false);
      setBusyRetry(false);
    }
  }

  if (!hydrated) {
    return <div className="animate-pulse h-96 bg-warm-100 rounded-xl" />;
  }

  if (items.length === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-warm-500 mb-4">Tu carrito está vacío.</p>
        <Link
          href="/colecciones"
          className="inline-flex rounded-full bg-burgundy-500 px-6 py-3 text-sm font-semibold text-white hover:bg-burgundy-600 transition-colors"
        >
          Ver Colecciones
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">

        {/* ── Formulario ── */}
        <div className="lg:col-span-2 space-y-6">

          {/* Aviso temprano de stock (G5) */}
          {unavailable.length > 0 && (
            <div className="flex gap-3 items-start bg-amber-50 border border-amber-200 rounded-xl px-5 py-4">
              <AlertCircle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-amber-800">
                  {unavailable.length === 1
                    ? "Un producto de tu carrito ya no tiene la cantidad que pediste"
                    : "Algunos productos de tu carrito ya no tienen la cantidad que pediste"}
                </p>
                <p className="text-sm text-amber-700">{unavailable.join("; ")}.</p>
                <Link
                  href="/carrito"
                  className="inline-block text-xs font-semibold text-amber-800 underline underline-offset-2 hover:text-amber-900 transition-colors"
                >
                  Actualizar carrito →
                </Link>
              </div>
            </div>
          )}

          {/* Banner de login para invitados */}
          {!authLoading && !user && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-warm-200 bg-white px-5 py-4 shadow-sm">
              <div className="flex items-center gap-3 min-w-0">
                <LogIn className="h-4 w-4 text-rose-400 shrink-0" />
                <p className="text-sm text-warm-700">
                  ¿Ya tienes cuenta?{" "}
                  <Link
                    href={`/cuenta/ingresar?redirect=/checkout`}
                    className="font-semibold text-burgundy-500 hover:text-burgundy-700 underline underline-offset-2 transition-colors"
                  >
                    Inicia sesión
                  </Link>{" "}
                  para autocompletar tus datos.
                </p>
              </div>
              <Link
                href={`/cuenta/registro?redirect=/checkout`}
                className="shrink-0 text-xs font-semibold text-warm-400 hover:text-warm-600 transition-colors whitespace-nowrap"
              >
                Crear cuenta
              </Link>
            </div>
          )}

          {/* Aviso pre-llenado */}
          {prefilled && (
            <div className="flex items-center gap-3 rounded-xl bg-sage-50 border border-sage-200 px-5 py-3.5">
              <CheckCircle2 className="h-4 w-4 text-sage-500 shrink-0" />
              <p className="text-sm text-sage-700">
                Datos pre-llenados desde tu perfil. Revisa y ajusta si es necesario.
              </p>
            </div>
          )}

          {/* Información de envío */}
          <section className="bg-white rounded-2xl border border-warm-200 shadow-sm overflow-hidden">
            <div className="px-7 py-5 bg-warm-50 border-b border-warm-100">
              <h2 className="font-heading text-xl text-warm-900">Información de Envío</h2>
            </div>
            <div className="px-7 py-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Nombre" error={errors.firstName?.message}>
                <input {...register("firstName")} placeholder="Tu nombre" className={inputClass(!!errors.firstName)} />
              </Field>
              <Field label="Apellido" error={errors.lastName?.message}>
                <input {...register("lastName")} placeholder="Tu apellido" className={inputClass(!!errors.lastName)} />
              </Field>
              <Field label="Email" error={errors.email?.message}>
                <input {...register("email")} type="email" placeholder="tu@email.com" className={inputClass(!!errors.email)} />
              </Field>
              <Field label="Teléfono / WhatsApp" error={errors.phone?.message}>
                <input {...register("phone")} placeholder="+57 300 000 0000" className={inputClass(!!errors.phone)} />
              </Field>
              <Field label="Departamento" error={errors.department?.message}>
                <select {...register("department")} className={inputClass(!!errors.department)}>
                  <option value="">Selecciona...</option>
                  {COLOMBIAN_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </Field>
              <Field label="Ciudad" error={errors.city?.message}>
                <input {...register("city")} placeholder="Tu ciudad" className={inputClass(!!errors.city)} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Dirección" error={errors.address?.message}>
                  <input {...register("address")} placeholder="Calle, número, barrio..." className={inputClass(!!errors.address)} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Notas adicionales (opcional)">
                  <textarea {...register("notes")} rows={2} placeholder="Instrucciones de entrega..." className={inputClass(!!errors.notes)} />
                  {errors.notes && <p className="mt-1 text-xs text-red-600" role="alert">{errors.notes.message}</p>}
                </Field>
              </div>
            </div>
          </section>

          {/* Info de envío */}
          {shippingType && (
            <div className={`flex gap-3 rounded-xl border px-5 py-4 ${
              shippingType === "local"
                ? "bg-sage-50 border-sage-200"
                : "bg-blue-50 border-blue-200"
            }`}>
              <span className="text-xl shrink-0">
                {shippingType === "local" ? "🛵" : "📦"}
              </span>
              <div>
                {shippingType === "local" ? (
                  <>
                    <p className="text-sm font-semibold text-sage-800">Envío local — Ibagué</p>
                    <p className="text-sm text-sage-700 mt-0.5">
                      Entregamos en tu dirección dentro de Ibagué. El costo del envío lo pagas al recibir tu pedido.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-semibold text-blue-800">Envío nacional — Transportadora Envía</p>
                    <p className="text-sm text-blue-700 mt-0.5">
                      Tu pedido llega a cualquier ciudad de Colombia vía Envía. El flete lo pagas directamente a la transportadora al recibir.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Método de pago */}
          {!isWholesale && WOMPI_ENABLED ? (
            <section className="bg-white rounded-2xl border border-warm-200 shadow-sm overflow-hidden">
              <div className="px-7 py-5 bg-warm-50 border-b border-warm-100">
                <h2 className="font-heading text-xl text-warm-900">Método de Pago</h2>
              </div>
              <div className="px-7 py-6 space-y-3">
                {/* Wompi */}
                <label
                  className={`flex items-center gap-4 cursor-pointer rounded-xl border p-4 transition-all ${
                    paymentMethod === "wompi"
                      ? "border-burgundy-400 bg-rose-50"
                      : "border-warm-200 hover:border-warm-300 bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    value="wompi"
                    {...register("paymentMethod")}
                    className="accent-burgundy-500"
                  />
                  <CreditCard className={`h-5 w-5 shrink-0 ${paymentMethod === "wompi" ? "text-burgundy-500" : "text-warm-400"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-warm-800">Tarjeta / PSE / Nequi</p>
                    <p className="text-xs text-warm-400 mt-0.5">Pago en línea seguro con Wompi · Bancolombia</p>
                  </div>
                  <span className="text-xs font-bold text-sage-600 bg-sage-50 border border-sage-200 rounded-full px-2.5 py-0.5 shrink-0">
                    Recomendado
                  </span>
                </label>

                {/* WhatsApp */}
                <label
                  className={`flex items-center gap-4 cursor-pointer rounded-xl border p-4 transition-all ${
                    paymentMethod === "whatsapp"
                      ? "border-burgundy-400 bg-rose-50"
                      : "border-warm-200 hover:border-warm-300 bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    value="whatsapp"
                    {...register("paymentMethod")}
                    className="accent-burgundy-500"
                  />
                  <MessageCircle className={`h-5 w-5 shrink-0 ${paymentMethod === "whatsapp" ? "text-burgundy-500" : "text-warm-400"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-warm-800">Transferencia / WhatsApp</p>
                    <p className="text-xs text-warm-400 mt-0.5">Te enviaremos los datos de pago por WhatsApp</p>
                  </div>
                </label>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-warm-200 bg-white px-7 py-6">
              <input type="hidden" {...register("paymentMethod")} value="whatsapp" />
              <h2 className="font-heading text-xl text-warm-900">Transferencia / WhatsApp</h2>
              <p className="mt-2 text-sm text-warm-500">Al registrar tu pedido, continúa a WhatsApp para solicitar los datos de pago por transferencia. Los pagos en línea no están disponibles por ahora.</p>
            </section>
          )}
        </div>

        {/* ── Resumen del pedido ── */}
        <div className="lg:col-span-1">
          <div className="lg:sticky lg:top-24 bg-white rounded-2xl border border-warm-200 shadow-sm overflow-hidden">
            <div className="px-4 sm:px-6 py-5 bg-warm-50 border-b border-warm-100">
              <h2 className="font-heading text-xl text-warm-900">Tu Pedido</h2>
            </div>

            {/* Productos */}
            <div className="px-4 sm:px-6 py-4 space-y-3 border-b border-warm-100">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.variationId}`}
                  className="flex gap-3 items-center"
                >
                  <div className="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden bg-cream-100">
                    {item.image && (
                      <Image src={item.image} alt={item.name} fill sizes="48px" className="object-cover" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-warm-700 line-clamp-1">{item.name}</p>
                    <p className="text-xs text-warm-400">{variantSummary(item.attributes, item.size)} × {item.quantity}</p>
                  </div>
                  <p className="text-xs font-semibold text-warm-800 shrink-0">
                    {formatPrice(item.price * item.quantity)}
                  </p>
                </div>
              ))}
            </div>

            {/* Cupón */}
            <div className="px-4 sm:px-6 py-4 border-b border-warm-100">
              {appliedCoupon ? (
                <div className="flex items-center justify-between rounded-xl bg-sage-50 border border-sage-200 px-3 sm:px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-sage-500" />
                    <span className="text-sm font-semibold text-sage-700 uppercase">
                      {appliedCoupon.code}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="text-sage-400 hover:text-sage-700 transition-colors"
                    aria-label="Quitar cupón"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError("");
                      }}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleApplyCoupon())}
                      placeholder="Cupón"
                      className="flex-1 min-w-0 rounded-xl border border-warm-300 bg-warm-50 px-3 sm:px-3.5 py-2.5 text-base text-warm-800 placeholder:text-warm-300 focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-300 transition-all"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      disabled={couponLoading || !couponInput.trim()}
                      className="flex items-center gap-1.5 rounded-xl bg-warm-800 px-3 sm:px-4 py-2.5 text-sm font-semibold text-white hover:bg-warm-900 disabled:opacity-40 transition-all shrink-0"
                    >
                      {couponLoading
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Tag className="h-3.5 w-3.5" />}
                      Aplicar
                    </button>
                  </div>
                  {couponError && (
                    <p className="text-xs text-red-500">{couponError}</p>
                  )}
                </div>
              )}
            </div>

            {/* Totales */}
            <div className="px-4 sm:px-6 py-4 space-y-2.5">
              <div className="flex justify-between text-sm">
                <span className="text-warm-500">Subtotal</span>
                <span className="text-warm-800">{formatPrice(subtotal)}</span>
              </div>
              {appliedCoupon && discount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-sage-600">
                    Descuento{" "}
                    {appliedCoupon.discount_type === "percent" &&
                      `(${appliedCoupon.amount}%)`}
                  </span>
                  <span className="text-sage-600 font-medium">−{formatPrice(discount)}</span>
                </div>
              )}
              <div className="h-px bg-warm-100" />
              <div className="flex justify-between font-bold text-warm-900 text-lg">
                <span>Total</span>
                <span>{formatPrice(total)}</span>
              </div>
            </div>

            {/* Error y botón */}
            <div className="px-4 sm:px-6 pb-6 space-y-3">
              {error && (
                <div className="flex gap-3 items-start bg-red-50 border border-red-100 rounded-xl px-4 py-3">
                  <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="text-sm text-red-600">{error}</p>
                    {stockError && (
                      <Link
                        href="/carrito"
                        className="inline-block text-xs font-semibold text-red-600 underline underline-offset-2 hover:text-red-800 transition-colors"
                      >
                        Revisar carrito →
                      </Link>
                    )}
                    {attemptConflict && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <Link
                          href="/cuenta/pedidos"
                          className="inline-block text-xs font-semibold text-red-600 underline underline-offset-2 hover:text-red-800 transition-colors"
                        >
                          Ver mis pedidos →
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            forgetAttempt(attemptStorage());
                            setAttemptConflict(false);
                            setError("");
                          }}
                          className="inline-block text-xs font-semibold text-red-600 underline underline-offset-2 hover:text-red-800 transition-colors"
                        >
                          Ya revisé: hacer un pedido nuevo
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-full bg-burgundy-500 px-6 py-4 text-sm font-semibold text-white hover:bg-burgundy-600 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? (busyRetry ? "Asegurando tu pedido..." : "Procesando...") : "Confirmar Pedido"}
              </button>
              {loading && busyRetry && (
                <p className="text-xs text-warm-500 text-center" role="status">
                  Hay mucha demanda en este momento. Estamos asegurando tu pedido; no cierres ni recargues esta página.
                </p>
              )}
            </div>
          </div>
        </div>

      </div>
    </form>
  );
}

function Field({
  label,
  error,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-xs font-semibold uppercase tracking-widest text-warm-500 mb-2">
        {label}
      </label>
      {children}
      {error && <p className="mt-1.5 text-xs text-red-500">{error}</p>}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return `w-full rounded-xl border px-4 py-3.5 text-base text-warm-800 bg-warm-50 focus:outline-none focus:ring-2 focus:ring-rose-200 focus:bg-white transition-all ${
    hasError
      ? "border-red-300 focus:border-red-300"
      : "border-warm-300 hover:border-warm-400 focus:border-rose-300"
  }`;
}
