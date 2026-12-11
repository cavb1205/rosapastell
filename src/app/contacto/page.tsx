import type { Metadata } from "next";
import Link from "next/link";
import { Clock, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { SITE_NAME, SITE_URL, DEFAULT_OG_IMAGE, STORE_LOCATION, WHATSAPP_URL } from "@/lib/constants";

const fullAddress = `${STORE_LOCATION.streetAddress}, ${STORE_LOCATION.locality}, ${STORE_LOCATION.region}`;
const description = `Visítanos en ${fullAddress}. Lunes a viernes de 8 a. m. a 6 p. m. y sábados de 8 a. m. a 12 m. WhatsApp ${STORE_LOCATION.phoneDisplay}.`;

export const metadata: Metadata = {
  title: "Contacto y ubicación",
  description,
  alternates: { canonical: `${SITE_URL}/contacto` },
  openGraph: {
    images: [DEFAULT_OG_IMAGE],
    title: `Contacto y ubicación | ${SITE_NAME}`,
    description,
    url: `${SITE_URL}/contacto`,
  },
  twitter: {
    card: "summary_large_image",
    title: `Contacto y ubicación | ${SITE_NAME}`,
    description,
  },
};

const contactJsonLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: `Contacto y ubicación de ${SITE_NAME}`,
  url: `${SITE_URL}/contacto`,
  description,
};

export default function ContactoPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(contactJsonLd) }}
      />
      <h1 className="font-heading text-4xl text-warm-900 mb-4">Contacto y ubicación</h1>
      <p className="text-warm-600 mb-10 max-w-2xl">
        Somos fabricantes de pijamas en Ibagué. Puedes visitarnos en nuestro punto de venta,
        escribirnos por WhatsApp o comprar en línea con envío a toda Colombia.
      </p>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="rounded-2xl border border-burgundy-100 bg-burgundy-50 p-6">
            <h2 className="flex items-center gap-2 font-heading text-xl text-warm-900 mb-3">
              <MapPin className="h-5 w-5 text-burgundy-600" aria-hidden="true" />
              Dirección
            </h2>
            <address className="not-italic text-warm-700 leading-relaxed">
              {STORE_LOCATION.streetAddress}
              <br />
              {STORE_LOCATION.locality}, {STORE_LOCATION.region}, Colombia
            </address>
            <a
              href={STORE_LOCATION.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-burgundy-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-burgundy-800 transition-colors"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Cómo llegar
            </a>
          </section>

          <section className="rounded-2xl border border-warm-100 p-6">
            <h2 className="flex items-center gap-2 font-heading text-xl text-warm-900 mb-3">
              <Clock className="h-5 w-5 text-burgundy-600" aria-hidden="true" />
              Horario de atención
            </h2>
            <dl className="divide-y divide-warm-100 text-sm">
              {STORE_LOCATION.hours.map((h) => (
                <div key={h.label} className="flex justify-between gap-4 py-2">
                  <dt className="text-warm-600">{h.label}</dt>
                  <dd className="font-semibold text-warm-800">{h.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl border border-warm-100 p-6">
            <h2 className="flex items-center gap-2 font-heading text-xl text-warm-900 mb-3">
              <Phone className="h-5 w-5 text-burgundy-600" aria-hidden="true" />
              Escríbenos o llámanos
            </h2>
            <p className="text-warm-700 mb-4">{STORE_LOCATION.phoneDisplay}</p>
            <div className="flex flex-wrap gap-3">
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#1FA855] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href={`tel:${STORE_LOCATION.phoneE164}`}
                className="inline-flex items-center gap-2 rounded-full border border-warm-200 px-5 py-2.5 text-sm font-semibold text-warm-800 hover:border-burgundy-400 transition-colors"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                Llamar
              </a>
            </div>
            <p className="mt-4 text-sm text-warm-500">
              ¿Compras al por mayor? Escríbenos por WhatsApp y te enviamos el catálogo.
            </p>
          </section>
        </div>

        <div className="overflow-hidden rounded-2xl border border-warm-100 min-h-[360px]">
          <iframe
            title={`Mapa: ${SITE_NAME}, ${fullAddress}`}
            src={STORE_LOCATION.embedUrl}
            className="h-full min-h-[360px] w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>

      <p className="mt-10 text-sm text-warm-500">
        ¿Prefieres comprar en línea? Mira nuestras{" "}
        <Link href="/colecciones" className="text-burgundy-600 underline underline-offset-2">
          colecciones
        </Link>{" "}
        o lee{" "}
        <Link href="/como-comprar" className="text-burgundy-600 underline underline-offset-2">
          cómo comprar
        </Link>
        .
      </p>
    </div>
  );
}
