# Gorrito en el logo, luces grandes y nieve — 22 de diciembre de 2026 (12:48 UTC)

- **Commit:** `5d874d9`.
- **Rama:** `feat/navidad-logo-nieve`, fusionada en `main` por avance rápido.
- **Despliegue de producción:** `new-rosapastell-gloln0d7x` con alias
  `www.rosapastell.com`. Si hay que revertir, se vuelve al despliegue del
  commit `19a6078`.

## Cambio

- **`ChristmasDecor.tsx`** reemplaza a `ChristmasLights.tsx`: gorrito sobre el
  corazón del logo, bombillos más grandes y nieve solo en el encabezado.
  - Se muestra del 1 de diciembre al 6 de enero.
  - La nieve cae cuatro veces y se detiene; no aparece en el checkout.
  - Solo anima `transform` y `opacity`, y respeta `prefers-reduced-motion`.
- **`SiteHeader.tsx`:** 16 px más de espacio sobre el logo en escritorio. Es
  permanente.

## Verificación

- **Pruebas:** 96/96. Tipos, lint de los archivos tocados y build sin errores.
- **Producción:** inicio, checkout, carrito y ficha responden 200; las capturas
  de escritorio y de pantalla angosta muestran la decoración; sin errores 5xx.
- No se midió la velocidad de carga antes y después.
