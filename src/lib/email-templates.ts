import { SITE_NAME, SITE_URL, WHATSAPP_URL, SOCIAL_LINKS } from "@/lib/constants";
import { formatPrice } from "@/lib/formatters";

/*
 * Correos transaccionales de Rosa Pastell.
 *
 * HTML para clientes de correo: tablas, estilos en línea y botones "a prueba de
 * Outlook". Todo dato que viene del cliente o de WooCommerce (nombre, dirección,
 * productos, cupón) se escapa: un pedido no debe poder inyectar enlaces o HTML
 * en un correo enviado desde el dominio de la tienda.
 */

/* ─── Paleta y tipografía (las mismas de globals.css) ─── */
const C = {
  rosa: "#F89BBB",
  rosaSoft: "#FEF3F7",
  rosaLine: "#FBCAD8",
  berry: "#CC5688", // botones: contraste suficiente con texto blanco
  berryDark: "#A83368", // enlaces
  ink: "#252120",
  text: "#5E5550",
  muted: "#8A8078",
  line: "#F0EDEA",
  page: "#FBF4F6",
  white: "#FFFFFF",
  green: "#1E8E4E",
  whatsapp: "#1FA855",
  amber: "#B45309",
  indigo: "#4F46E5",
};
const HEADING_FONT = "'DM Serif Display',Georgia,'Times New Roman',serif";
const BODY_FONT = "'Century Gothic','CenturyGothic','Gill Sans','Trebuchet MS',Arial,sans-serif";

/** Escapa texto para HTML (contenido y atributos). */
export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Miniatura liviana (128×160, recorte centrado) servida por el CDN de imágenes de
 * WordPress. Las fotos originales pesan varios MB y algunos correos las bloquean.
 */
export function emailThumb(src?: string): string {
  if (!src) return "";
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    let host = url.host;
    let pathname = url.pathname;
    if (/^i\d\.wp\.com$/.test(host)) {
      const [origin, ...rest] = pathname.replace(/^\//, "").split("/");
      host = origin;
      pathname = "/" + rest.join("/");
    }
    if (!/(^|\.)rosapastell\.com$/.test(host) || !pathname.includes("/wp-content/uploads/")) return src;
    return `https://i0.wp.com/${host}${pathname}?resize=128,160&ssl=1`;
  } catch {
    return "";
  }
}

/* ─── Piezas reutilizables ─── */
function button(href: string, label: string, color: string = C.berry): string {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
    <tr>
      <td align="center" bgcolor="${color}" style="border-radius:999px;background:${color};">
        <a href="${esc(href)}" target="_blank"
          style="display:inline-block;padding:15px 34px;font-family:${BODY_FONT};font-size:15px;font-weight:700;
            line-height:1;color:${C.white};text-decoration:none;border-radius:999px;letter-spacing:0.2px;">
          ${esc(label)}
        </a>
      </td>
    </tr>
  </table>`;
}

function textLink(href: string, label: string): string {
  return `<a href="${esc(href)}" target="_blank" style="color:${C.berryDark};font-weight:700;text-decoration:underline;text-underline-offset:3px;">${esc(label)}</a>`;
}

function eyebrow(label: string, color: string): string {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">
    <tr>
      <td style="background:${color}1A;border-radius:999px;padding:6px 14px;font-family:${BODY_FONT};
        font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${color};">
        ${esc(label)}
      </td>
    </tr>
  </table>`;
}

function heading(text: string): string {
  return `<h1 style="margin:0 0 12px;font-family:${HEADING_FONT};font-size:30px;line-height:1.2;font-weight:400;color:${C.ink};">${text}</h1>`;
}

function paragraph(html: string, extra = ""): string {
  return `<p style="margin:0 0 20px;font-family:${BODY_FONT};font-size:15px;line-height:1.65;color:${C.text};${extra}">${html}</p>`;
}

function infoBox(label: string, html: string): string {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
    <tr>
      <td style="background:${C.rosaSoft};border:1px solid ${C.rosaLine};border-radius:14px;padding:16px 18px;">
        <p style="margin:0 0 6px;font-family:${BODY_FONT};font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${C.berryDark};">${esc(label)}</p>
        <p style="margin:0;font-family:${BODY_FONT};font-size:14px;line-height:1.55;color:${C.ink};">${html}</p>
      </td>
    </tr>
  </table>`;
}

/** Barra de progreso del pedido: 1 recibido · 2 pago confirmado · 3 enviado. */
function progress(step: 1 | 2 | 3): string {
  const labels = ["Pedido recibido", "Pago confirmado", "Enviado"];
  const cells = labels
    .map((label, i) => {
      const done = i < step;
      const dot = done ? C.berry : C.white;
      const border = done ? C.berry : C.rosaLine;
      const mark = done ? "✓" : String(i + 1);
      return `
      <td width="33%" align="center" valign="top" style="padding:0 4px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
          <tr>
            <td width="28" height="28" align="center" valign="middle"
              style="width:28px;height:28px;border-radius:50%;background:${dot};border:2px solid ${border};
                font-family:${BODY_FONT};font-size:13px;font-weight:700;color:${done ? C.white : C.muted};">${mark}</td>
          </tr>
        </table>
        <p style="margin:6px 0 0;font-family:${BODY_FONT};font-size:12px;line-height:1.3;color:${done ? C.ink : C.muted};font-weight:${done ? 700 : 400};">${label}</p>
      </td>`;
    })
    .join("");
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 26px;">
    <tr>${cells}</tr>
  </table>`;
}

export interface EmailOrderItem {
  name: string;
  size?: string;
  /** Texto de variante "Talla: M · Color: Negro" (si no, se usa la talla). */
  variant?: string;
  quantity: number;
  /** Precio unitario. */
  price: number;
  image?: string;
}

/** Convierte los line_items de un pedido de WooCommerce en filas del correo. */
export function emailItemsFromWooLineItems(
  lineItems: {
    name?: string;
    quantity?: number;
    total?: string;
    image?: { src?: string } | null;
    meta_data?: { key?: string; display_key?: string; display_value?: unknown }[];
  }[] = [],
): EmailOrderItem[] {
  return lineItems.map((li) => {
    const quantity = Number(li.quantity) || 1;
    const variant = (li.meta_data ?? [])
      .filter((m) => m.key && !m.key.startsWith("_") && m.display_key && typeof m.display_value === "string")
      .map((m) => `${m.display_key}: ${String(m.display_value).replace(/<[^>]+>/g, "")}`)
      .join(" · ");
    return {
      name: li.name || "Producto",
      variant: variant || undefined,
      quantity,
      price: (Number(li.total) || 0) / quantity,
      image: li.image?.src || undefined,
    };
  });
}

function itemsTable(items: EmailOrderItem[]): string {
  if (!items.length) return "";
  const rows = items
    .map((item) => {
      const thumb = emailThumb(item.image);
      const variant = item.variant || (item.size ? `Talla ${item.size}` : "");
      return `
      <tr>
        <td style="padding:14px 0;border-bottom:1px solid ${C.line};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="64" valign="top" style="width:64px;">
                ${
                  thumb
                    ? `<img src="${esc(thumb)}" alt="${esc(item.name)}" width="64" height="80"
                        style="display:block;width:64px;height:80px;border-radius:10px;border:0;object-fit:cover;background:${C.rosaSoft};" />`
                    : `<div style="width:64px;height:80px;border-radius:10px;background:${C.rosaSoft};"></div>`
                }
              </td>
              <td valign="top" style="padding-left:14px;font-family:${BODY_FONT};">
                <p style="margin:0 0 4px;font-size:14px;line-height:1.4;font-weight:700;color:${C.ink};">${esc(item.name)}</p>
                <p style="margin:0;font-size:13px;line-height:1.4;color:${C.muted};">
                  ${variant ? `${esc(variant)} · ` : ""}Cantidad: ${esc(item.quantity)}
                </p>
              </td>
              <td valign="top" align="right" style="padding-left:10px;white-space:nowrap;font-family:${BODY_FONT};
                font-size:14px;font-weight:700;color:${C.ink};">
                ${esc(formatPrice(item.price * item.quantity))}
              </td>
            </tr>
          </table>
        </td>
      </tr>`;
    })
    .join("");
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.line};margin:0 0 16px;">
    ${rows}
  </table>`;
}

function totalRow(label: string, value: string, opts: { color?: string; strong?: boolean } = {}): string {
  const size = opts.strong ? 17 : 14;
  const weight = opts.strong ? 700 : 400;
  const color = opts.color || (opts.strong ? C.ink : C.text);
  const border = opts.strong ? `border-top:1px solid ${C.line};` : "";
  const pad = opts.strong ? "12px 0 0" : "4px 0";
  return `
  <tr>
    <td style="padding:${pad};${border}font-family:${BODY_FONT};font-size:${size}px;font-weight:${weight};color:${color};">${label}</td>
    <td align="right" style="padding:${pad};${border}font-family:${BODY_FONT};font-size:${size}px;font-weight:${weight};color:${opts.strong ? C.berryDark : color};">${value}</td>
  </tr>`;
}

function orderHeader(orderNumber: string | number): string {
  return `
  <p style="margin:0 0 4px;font-family:${BODY_FONT};font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${C.muted};">
    Pedido #${esc(orderNumber)}
  </p>`;
}

function whatsappLink(message: string): string {
  return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}

/* ─── Plantilla base ─── */
interface LayoutOptions {
  /** <title> del documento. */
  title: string;
  /** Texto que el buzón muestra junto al asunto (no se ve dentro del correo). */
  preheader: string;
  body: string;
}

function layout({ title, preheader, body }: LayoutOptions): string {
  const logoUrl = `${SITE_URL}/logo-rosapastell.png`;
  const host = SITE_URL.replace(/^https?:\/\//, "");
  const footerLinks = [
    { href: `${SITE_URL}/colecciones`, label: "Colecciones" },
    { href: `${SITE_URL}/como-comprar`, label: "Cómo comprar" },
    { href: `${SITE_URL}/politica-de-devoluciones`, label: "Cambios" },
    { href: `${SITE_URL}/cuenta`, label: "Mi cuenta" },
  ]
    .map((l) => `<a href="${esc(l.href)}" target="_blank" style="color:${C.berryDark};text-decoration:none;font-weight:700;">${l.label}</a>`)
    .join(`<span style="color:${C.rosaLine};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`);
  const social = [
    { href: SOCIAL_LINKS.instagram, label: "Instagram" },
    { href: SOCIAL_LINKS.facebook, label: "Facebook" },
    { href: SOCIAL_LINKS.tiktok, label: "TikTok" },
    { href: WHATSAPP_URL, label: "WhatsApp" },
  ]
    .map((l) => `<a href="${esc(l.href)}" target="_blank" style="color:${C.muted};text-decoration:underline;">${l.label}</a>`)
    .join("&nbsp;&nbsp;·&nbsp;&nbsp;");
  const perks = [
    ["🚚", "Envíos a toda Colombia"],
    ["🔄", "Cambios en 5 días hábiles"],
    ["💬", "Atención por WhatsApp"],
  ]
    .map(
      ([icon, label]) => `
      <td width="33%" align="center" valign="top" style="padding:0 6px;font-family:${BODY_FONT};font-size:12px;line-height:1.4;color:${C.text};">
        <div style="font-size:20px;line-height:1;margin-bottom:6px;">${icon}</div>${label}
      </td>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${esc(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&display=swap" rel="stylesheet" />
  <style>
    @media only screen and (max-width:600px) {
      .rp-card { padding:28px 20px !important; }
      .rp-outer { padding:16px 10px !important; }
      h1 { font-size:26px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">
    <tr>
      <td align="center" class="rp-outer" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

          <!-- Cabecera -->
          <tr>
            <td bgcolor="${C.white}" style="background:${C.white};border-radius:22px 22px 0 0;border-top:6px solid ${C.rosa};padding:26px 24px 10px;" align="center">
              <a href="${esc(SITE_URL)}" target="_blank" style="text-decoration:none;">
                <img src="${esc(logoUrl)}" alt="${esc(SITE_NAME)} · Pijamas" width="220"
                  style="display:block;width:220px;max-width:70%;height:auto;border:0;" />
              </a>
              <p style="margin:10px 0 0;font-family:${BODY_FONT};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${C.muted};">
                <span style="color:${C.rosa};">♥</span>&nbsp; Más de 10 años vistiendo tus sueños &nbsp;<span style="color:${C.rosa};">♥</span>
              </p>
            </td>
          </tr>

          <!-- Contenido -->
          <tr>
            <td class="rp-card" bgcolor="${C.white}" style="background:${C.white};padding:28px 36px 34px;border-radius:0 0 22px 22px;">
              ${body}
            </td>
          </tr>

          <!-- Beneficios -->
          <tr>
            <td style="padding:26px 8px 6px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${perks}</tr></table>
            </td>
          </tr>

          <!-- Pie -->
          <tr>
            <td align="center" style="padding:18px 16px 0;font-family:${BODY_FONT};">
              <p style="margin:0 0 10px;font-size:13px;line-height:1.6;">${footerLinks}</p>
              <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:${C.muted};">${social}</p>
              <p style="margin:0;font-size:11px;line-height:1.6;color:${C.muted};">
                ${esc(SITE_NAME)} · Ibagué, Colombia ·
                <a href="${esc(SITE_URL)}" target="_blank" style="color:${C.muted};text-decoration:none;">${esc(host)}</a><br />
                Recibes este correo por tu cuenta o tu pedido en ${esc(SITE_NAME)}.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* ─── Bienvenida ─── */
interface WelcomeEmailParams {
  firstName: string;
}

export function welcomeEmailHtml({ firstName }: WelcomeEmailParams): string {
  const body = `
    ${eyebrow("Bienvenida", C.berry)}
    ${heading(`¡Hola, ${esc(firstName)}!`)}
    ${paragraph(`Tu cuenta en <strong style="color:${C.ink};">${esc(SITE_NAME)}</strong> ya está lista. Ahora puedes guardar tus favoritos, revisar tus pedidos y comprar más rápido.`)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
      <tr>
        <td style="background:${C.rosaSoft};border-radius:14px;padding:18px 20px;font-family:${BODY_FONT};font-size:14px;line-height:1.9;color:${C.ink};">
          <span style="color:${C.berry};">♥</span>&nbsp; Pijamas en piel de durazno, rib y satén<br />
          <span style="color:${C.berry};">♥</span>&nbsp; Tallas de S a XL y talla única<br />
          <span style="color:${C.berry};">♥</span>&nbsp; Envíos a toda Colombia
        </td>
      </tr>
    </table>
    ${button(`${SITE_URL}/colecciones`, "Ver colecciones")}
    ${paragraph(`¿Tienes preguntas? Escríbenos por ${textLink(WHATSAPP_URL, "WhatsApp")}.`, "margin:24px 0 0;text-align:center;font-size:14px;")}`;

  return layout({
    title: `Bienvenida a ${SITE_NAME}`,
    preheader: "Tu cuenta está lista: guarda favoritos y compra más rápido.",
    body,
  });
}

/* ─── Recuperar contraseña ─── */
interface PasswordResetEmailParams {
  firstName: string;
  resetUrl: string;
}

export function passwordResetEmailHtml({ firstName, resetUrl }: PasswordResetEmailParams): string {
  const body = `
    ${eyebrow("Recuperar contraseña", C.berry)}
    ${heading(`Hola, ${esc(firstName)}`)}
    ${paragraph(`Recibimos una solicitud para cambiar la contraseña de tu cuenta en <strong style="color:${C.ink};">${esc(SITE_NAME)}</strong>. Usa el botón para crear una nueva.`)}
    ${button(resetUrl, "Crear nueva contraseña")}
    ${paragraph(`El enlace vence en <strong style="color:${C.ink};">1 hora</strong>. Si no pediste este cambio, ignora este correo: tu contraseña actual sigue funcionando.`, "margin:24px 0 16px;text-align:center;font-size:13px;")}
    <p style="margin:0;font-family:${BODY_FONT};font-size:11px;line-height:1.5;color:${C.muted};text-align:center;word-break:break-all;">
      Si el botón no funciona, copia este enlace en tu navegador:<br />
      <a href="${esc(resetUrl)}" target="_blank" style="color:${C.berryDark};">${esc(resetUrl)}</a>
    </p>`;

  return layout({
    title: "Restablecer contraseña",
    preheader: "Crea una nueva contraseña. El enlace vence en 1 hora.",
    body,
  });
}

/* ─── Pedido enviado (WooCommerce "completed") ─── */
interface OrderShippedParams {
  orderNumber: string | number;
  firstName: string;
  total: string;
  city: string;
  address: string;
  items?: EmailOrderItem[];
}

export function orderShippedEmailHtml(p: OrderShippedParams): string {
  const where = [p.address, p.city].filter(Boolean).map(esc).join(", ");
  const body = `
    ${eyebrow("Pedido enviado", C.green)}
    ${heading("¡Tu pedido va en camino!")}
    ${paragraph(`${esc(p.firstName)}, ya despachamos tu pedido <strong style="color:${C.ink};">#${esc(p.orderNumber)}</strong> por <strong style="color:${C.ink};">${esc(p.total)}</strong>. Pronto lo tendrás en casa.`)}
    ${progress(3)}
    ${p.items?.length ? orderHeader(p.orderNumber) + itemsTable(p.items) : ""}
    ${where ? infoBox("Dirección de envío", `${where}, Colombia`) : ""}
    ${infoBox("¿No te quedó la talla?", `Tienes <strong>5 días hábiles</strong> desde que recibas tu pedido para pedir el cambio por talla o color, con la prenda sin uso y con sus etiquetas. ${textLink(`${SITE_URL}/politica-de-devoluciones`, "Ver política de cambios")}`)}
    ${button(whatsappLink(`Hola, tengo una consulta sobre mi pedido #${p.orderNumber}`), "Preguntar por WhatsApp", C.whatsapp)}`;

  return layout({
    title: `Pedido #${p.orderNumber} enviado`,
    preheader: `Tu pedido #${p.orderNumber} ya fue despachado.`,
    body,
  });
}

/* ─── Pedido cancelado ─── */
interface OrderCancelledParams {
  orderNumber: string | number;
  firstName: string;
  total: string;
  items?: EmailOrderItem[];
}

export function orderCancelledEmailHtml(p: OrderCancelledParams): string {
  const body = `
    ${eyebrow("Pedido cancelado", C.amber)}
    ${heading("Tu pedido fue cancelado")}
    ${paragraph(`${esc(p.firstName)}, tu pedido <strong style="color:${C.ink};">#${esc(p.orderNumber)}</strong> por <strong style="color:${C.ink};">${esc(p.total)}</strong> fue cancelado. Si crees que es un error o quieres hacerlo de nuevo, escríbenos y te ayudamos.`)}
    ${p.items?.length ? orderHeader(p.orderNumber) + itemsTable(p.items) : ""}
    ${button(whatsappLink(`Hola, tengo una consulta sobre mi pedido cancelado #${p.orderNumber}`), "Hablar por WhatsApp", C.whatsapp)}
    ${paragraph(textLink(`${SITE_URL}/colecciones`, "Seguir comprando"), "margin:22px 0 0;text-align:center;font-size:14px;")}`;

  return layout({
    title: `Pedido #${p.orderNumber} cancelado`,
    preheader: `Tu pedido #${p.orderNumber} fue cancelado. Escríbenos si necesitas ayuda.`,
    body,
  });
}

/* ─── Reembolso ─── */
interface OrderRefundedParams {
  orderNumber: string | number;
  firstName: string;
  total: string;
  items?: EmailOrderItem[];
}

export function orderRefundedEmailHtml(p: OrderRefundedParams): string {
  const body = `
    ${eyebrow("Reembolso procesado", C.indigo)}
    ${heading("Tu reembolso fue procesado")}
    ${paragraph(`${esc(p.firstName)}, procesamos el reembolso de tu pedido <strong style="color:${C.ink};">#${esc(p.orderNumber)}</strong> por <strong style="color:${C.ink};">${esc(p.total)}</strong>.`)}
    ${infoBox("¿Cuándo lo verás?", "Según tu banco, el dinero puede tardar entre <strong>3 y 10 días hábiles</strong> en reflejarse.")}
    ${p.items?.length ? orderHeader(p.orderNumber) + itemsTable(p.items) : ""}
    ${button(whatsappLink(`Hola, tengo una consulta sobre el reembolso de mi pedido #${p.orderNumber}`), "Preguntar por WhatsApp", C.whatsapp)}`;

  return layout({
    title: `Reembolso del pedido #${p.orderNumber}`,
    preheader: `Procesamos el reembolso de tu pedido #${p.orderNumber}.`,
    body,
  });
}

/* ─── Confirmación de pedido ─── */
interface OrderConfirmationParams {
  orderNumber: string | number;
  firstName: string;
  items: EmailOrderItem[];
  subtotal: number;
  discount?: number;
  couponCode?: string;
  total: number;
  city: string;
  address: string;
  paymentMethod?: "wompi" | "whatsapp";
}

export function orderConfirmationHtml(p: OrderConfirmationParams): string {
  const wompi = p.paymentMethod === "wompi";
  const where = [p.address, p.city].filter(Boolean).map(esc).join(", ");
  const discount =
    p.discount && p.discount > 0
      ? totalRow(`Descuento${p.couponCode ? ` (${esc(p.couponCode)})` : ""}`, `−${esc(formatPrice(p.discount))}`, { color: C.green })
      : "";

  const nextSteps = wompi
    ? infoBox(
        "Pago pendiente",
        "Tu pedido está pendiente de pago. La disponibilidad quedó reservada temporalmente; la compra se confirma cuando recibamos la aprobación del pago y asignemos el inventario.",
      )
    : infoBox(
        "Siguiente paso: el pago",
        `Escríbenos por WhatsApp con tu número de pedido <strong>#${esc(p.orderNumber)}</strong> y te enviamos los datos de pago para confirmar tu compra.`,
      );

  const body = `
    ${eyebrow("Pedido recibido", C.berry)}
    ${heading(`¡Gracias, ${esc(p.firstName)}!`)}
    ${paragraph(`Recibimos tu pedido <strong style="color:${C.ink};">#${esc(p.orderNumber)}</strong>. Aquí tienes el resumen.`)}
    ${progress(1)}
    ${nextSteps}
    ${orderHeader(p.orderNumber)}
    ${itemsTable(p.items)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
      ${totalRow("Subtotal", esc(formatPrice(p.subtotal)))}
      ${discount}
      ${totalRow("Total", esc(formatPrice(p.total)), { strong: true })}
    </table>
    ${where ? infoBox("Dirección de envío", `${where}, Colombia`) : ""}
    ${button(
      whatsappLink(wompi ? `Hola, tengo una consulta sobre mi pedido #${p.orderNumber}` : `Hola, quiero confirmar mi pedido #${p.orderNumber} y recibir los datos de pago`),
      wompi ? "Contactar por WhatsApp" : "Pedir datos de pago por WhatsApp",
      C.whatsapp,
    )}`;

  return layout({
    title: `Confirmación de pedido #${p.orderNumber}`,
    preheader: wompi
      ? `Recibimos tu pedido #${p.orderNumber}. Está pendiente de pago.`
      : `Recibimos tu pedido #${p.orderNumber}. Escríbenos por WhatsApp para pagar.`,
    body,
  });
}
