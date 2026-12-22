# Luces de Navidad en el encabezado — 22 de diciembre de 2026 (04:40 UTC)

- **Commit:** `245caa3`.
- **Rama:** `feat/luces-navidad`, fusionada en `main` por avance rápido.
- **Despliegue de producción:** `new-rosapastell-le7ljuohq` con alias
  `www.rosapastell.com`. Si hay que revertir, se vuelve al despliegue anterior
  de producción (commit `b23122b`).

## Cambio

- **`src/components/layout/ChristmasLights.tsx`:** guirnalda de bombillos con la
  paleta de la marca sobre el encabezado.
  - Se muestra del 1 de diciembre al 6 de enero según la fecha del navegador.
    Fuera de temporada no renderiza nada.
  - Solo se dibuja en el cliente: una página en caché no la muestra fuera de
    temporada.
  - Va en posición absoluta y sin eventos de puntero: no desplaza el contenido
    y no tapa ningún control.
- **`src/app/globals.css`:** parpadeo y aparición suave, desactivados con
  `prefers-reduced-motion`.

## Verificación

- **Pruebas:** `node --test tests/*.cjs` da 96/96. Tipos, lint y build sin
  errores.
- **Local y vista previa `new-rosapastell-lf5bj8wak`:** se revisó en escritorio
  y en celular. En celular cabe sobre el menú y los íconos sin taparlos.
- **Producción:**
  - inicio, checkout, carrito y ficha responden 200;
  - el JavaScript publicado contiene la guirnalda;
  - la captura de la portada la muestra.
