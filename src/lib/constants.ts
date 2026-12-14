export const SITE_NAME = "Rosa Pastell";
export const SITE_DESCRIPTION =
  "Tienda de pijamas para mujer en Ibagué, Colombia. Envíos a todo el país. Más de 10 años vistiendo tus sueños con estilo y comodidad.";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.rosapastell.com";
export const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "573156082381";
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;

export const SIZES = ["XS", "S", "M", "L", "XL", "Única"] as const;

export const COLOMBIAN_DEPARTMENTS = [
  "Amazonas",
  "Antioquia",
  "Arauca",
  "Atlántico",
  "Bolívar",
  "Boyacá",
  "Caldas",
  "Caquetá",
  "Casanare",
  "Cauca",
  "Cesar",
  "Chocó",
  "Córdoba",
  "Cundinamarca",
  "Guainía",
  "Guaviare",
  "Huila",
  "La Guajira",
  "Magdalena",
  "Meta",
  "Nariño",
  "Norte de Santander",
  "Putumayo",
  "Quindío",
  "Risaralda",
  "San Andrés y Providencia",
  "Santander",
  "Sucre",
  "Tolima",
  "Valle del Cauca",
  "Vaupés",
  "Vichada",
] as const;

export const SORT_OPTIONS = [
  { value: "date", label: "Más recientes" },
  { value: "popularity", label: "Más populares" },
  { value: "price", label: "Precio: menor a mayor" },
  { value: "price-desc", label: "Precio: mayor a menor" },
] as const;

export const NAV_LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/colecciones", label: "Colecciones" },
  { href: "/nosotros", label: "Nosotros" },
  { href: "/como-comprar", label: "Cómo Comprar" },
  { href: "/contacto", label: "Contacto" },
] as const;

export const SOCIAL_LINKS = {
  facebook: "https://www.facebook.com/tiendarosapastell",
  instagram: "https://www.instagram.com/rosapastell_/",
  tiktok: "https://www.tiktok.com/@rosapastell1",
} as const;

/** Imagen social por defecto (ruta generada por src/app/opengraph-image.tsx). */
export const DEFAULT_OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Rosa Pastell — Pijamas para Mujer en Colombia",
};

/**
 * Punto de venta físico: los mismos datos del Perfil de Empresa de Google
 * (Maps "RosaPastell", cid 11175362690378420074). Si cambian allá, cambiarlos aquí.
 */
export const STORE_LOCATION = {
  streetAddress: "Carrera 21 #63-19, barrio Ambalá",
  locality: "Ibagué",
  region: "Tolima",
  country: "CO",
  latitude: 4.4488735,
  longitude: -75.2019173,
  phoneDisplay: "+57 315 608 2381",
  phoneE164: "+573156082381",
  /** Código de tienda del Perfil de Empresa (Administrador de Perfiles → "Código de tienda"). Lo usa /local-inventory.xml. */
  googleStoreCode: "12704351363620126183",
  mapsUrl: "https://maps.google.com/?cid=11175362690378420074",
  directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=4.4488735%2C-75.2019173",
  embedUrl: "https://maps.google.com/maps?q=4.4488735,-75.2019173&z=17&output=embed",
  hours: [
    { label: "Lunes a viernes", value: "8:00 a. m. – 6:00 p. m." },
    { label: "Sábado", value: "8:00 a. m. – 12:00 m." },
    { label: "Domingo", value: "Cerrado" },
  ],
  openingHoursSpecification: [
    { dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], opens: "08:00", closes: "18:00" },
    { dayOfWeek: ["Saturday"], opens: "08:00", closes: "12:00" },
  ],
} as const;
