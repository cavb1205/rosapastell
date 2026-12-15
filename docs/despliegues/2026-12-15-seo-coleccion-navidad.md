# 2026-12-15 — SEO de la colección nueva y de Navidad

Datos en WooCommerce. No cambia el código del sitio, así que no hace falta desplegar.

## Cambios

- **Nombres** (`scripts/seo-content/renames-2026-12-15.json`, aplicado con `rename.py`):
  - "Papa Noel" pasa a "Papá Noel".
  - Las pijamas de Navidad infantiles que tenían el mismo nombre ahora lo distinguen por rango de tallas ("Tallas 4 y 6" / "Tallas 8 a 14"). Así ninguna repite título.
  - Se corrigió la tela en el texto corto de "Pijama Missy Satén Short Oso Azul": decía piel de durazno y es satén.
  - Los slugs no cambian, para que los enlaces ya enviados a Merchant Center sigan funcionando.
- **Descripciones** (`apply.py products --regenerate=pijama-navidad`): 66 productos.
  - 52 son productos nuevos del 14-dic que solo tenían el nombre como descripción.
  - Las demás son pijamas de Navidad cuya descripción ya había generado el mismo script; se rehicieron con el nombre nuevo.
  - En Navidad se añade para quién es la pijama (mujer, hombre o niños) y enlaces al mismo diseño en las otras versiones de la serie.
  - Los modelos con "Short" o "Pantalón" en el nombre no se emparejan.
- **Categorías**: se actualizaron los textos de `pijama-navidad` (diseños y tallas actuales) y `pijama-senorera` (ahora incluye short y blusa sin mangas).

## Verificación

- Títulos, meta descripción y texto revisados en producción en 3 productos y 2 categorías.

## Reversión

- Los valores anteriores están en los logs de `docs/privado/seo-contenido-2026-12/`, que no se suben al repositorio. Para revertir:
  - nombres: `rename.py <env> <dir> --rollback`;
  - descripciones: `rollback.py`.
