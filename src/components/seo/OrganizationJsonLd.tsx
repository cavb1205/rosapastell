import { SITE_NAME, SITE_URL, SOCIAL_LINKS, STORE_LOCATION } from "@/lib/constants";

export function OrganizationJsonLd() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": ["Organization", "LocalBusiness", "ClothingStore"],
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/logo-rosapastell.png`,
    image: `${SITE_URL}/logo-rosapastell.png`,
    description: "Tienda de pijamas para mujer en Ibagué, Colombia. Más de 10 años vistiendo tus sueños. Envíos a todo el país.",
    priceRange: "$$",
    telephone: STORE_LOCATION.phoneE164,
    address: {
      "@type": "PostalAddress",
      streetAddress: STORE_LOCATION.streetAddress,
      addressLocality: STORE_LOCATION.locality,
      addressRegion: STORE_LOCATION.region,
      addressCountry: STORE_LOCATION.country,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: STORE_LOCATION.latitude,
      longitude: STORE_LOCATION.longitude,
    },
    hasMap: STORE_LOCATION.mapsUrl,
    openingHoursSpecification: STORE_LOCATION.openingHoursSpecification.map((h) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: h.dayOfWeek,
      opens: h.opens,
      closes: h.closes,
    })),
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: STORE_LOCATION.phoneE164,
        contactType: "customer service",
        areaServed: "CO",
        availableLanguage: "Spanish",
      },
    ],
    sameAs: [
      SOCIAL_LINKS.facebook,
      SOCIAL_LINKS.instagram,
      SOCIAL_LINKS.tiktok,
      STORE_LOCATION.mapsUrl,
    ],
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Pijamas para Mujer",
      url: `${SITE_URL}/colecciones`,
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
