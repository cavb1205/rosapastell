# 11-dic-2026: contacto y ubicación (SEO local)

## Antes

- **Google Maps:** el Perfil de Empresa de Google ("RosaPastell") ya tenía
  dirección, horario, teléfono y web.
- **La web:** solo decía "Ibagué, Tolima". No tenía:
  - dirección;
  - horario;
  - mapa;
  - página de contacto.
- **Datos estructurados:** `LocalBusiness` no tenía calle, horario ni enlace a
  Maps, y sus coordenadas eran aproximadas.

## Cambios

- **`STORE_LOCATION` en `src/lib/constants.ts`:** es la única fuente de los
  datos de la tienda (dirección, coordenadas, teléfono, horario y enlaces de
  Maps). Deben coincidir con el Perfil de Empresa.
- **`/contacto`:** muestra la dirección, un botón "Cómo llegar", el horario, el
  WhatsApp, un botón para llamar y el mapa embebido. La CSP `frame-src` ahora
  permite `maps.google.com` y `www.google.com`.
- **Pie de página:** muestra la dirección, que enlaza al perfil de Maps, el
  horario y un enlace "Cómo llegar".
- **Menú:** se añadió "Contacto" al menú principal.
- **JSON-LD `Organization`/`LocalBusiness`:** ahora incluye:
  - `streetAddress`;
  - `geo` exacto;
  - `telephone`;
  - `openingHoursSpecification`;
  - `hasMap`;
  - el perfil de Maps en `sameAs`.
- **Sitemap:** se añadió `/contacto`.

## Comprobaciones

- 70 pruebas correctas, además de `tsc` y `eslint`.
- **Revisión en preview:**
  - el mapa muestra el marcador en la dirección correcta;
  - el JSON-LD de la portada contiene la dirección, el horario y las
    coordenadas.
