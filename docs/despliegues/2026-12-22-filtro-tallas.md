# Filtro de tallas con existencias reales — 22 de diciembre de 2026 (13:19 UTC)

- **Commit:** `ccda673`.
- **Rama:** `fix/filtro-tallas-disponibles`, fusionada en `main` por avance
  rápido.
- **Despliegue de producción:** `new-rosapastell-7okhw239r` con alias
  `www.rosapastell.com`.
- **Plugin nuevo en WordPress:** `rosapastell-size-index.php` 0.1.0, instalado a
  las 13:17 UTC como `root:rp_rosa_stage` 0640 con ACL de lectura para
  `www-data`. SHA-256 igual al del repositorio:
  `edbd4e87a5b8e1d3b9a82ea14d4b496f51395d27becc3f9010da8d740dc45c9f`.

## Motivo

El filtro usaba el atributo «Talla», que lista también las tallas agotadas. En
toda la tienda, 409 prendas tienen talla M creada y solo 230 la tenían
disponible. Además pedía 100 prendas completas por visita y no paginaba, así
que en las categorías con más de 100 algunas nunca salían.

## Cambio

Detalle en `docs/inventario-y-pagos.md`, sección «Filtro de tallas del
catálogo».

## Verificación

- **Pruebas:** `node --test tests/*.cjs` da 101/101. Tipos y build sin errores.
- **Copia aislada:** `scripts/qa-checkout/tallas.php` pasa sus 12
  comprobaciones, incluidas reposición, última venta y fallo de la base.
- **Sitio local con datos reales:** las 78 combinaciones de categoría y talla
  coinciden con las variaciones leídas una por una.
- **Producción, plugin:** 401 sin llave y 200 con llave. Las 655 prendas
  coinciden con el inventario leído aparte. Tarda cerca de 0,9 s y el registro
  de errores de PHP no creció.
- **Producción, sitio:**
  - 12 combinaciones, con todas sus páginas, coinciden con el inventario;
  - inicio, colecciones, categorías, ficha, carrito, checkout, sitemap y feed
    responden 200, y un pedido inválido responde 400;
  - sin errores en los registros de Vercel ni en la consola del navegador.
- **Rendimiento con filtro M en Pijama Victoria:** la página pasa de 609 KB a
  203 KB, y la consulta de prendas a WordPress, de 3,3–3,8 s a 0,7–1,1 s.

## Reversión

Primero el sitio: volver a `new-rosapastell-k3lxzbogt` (commit `6eacabf`).
Después, si hace falta, sacar solo `rosapastell-size-index.php` de
`mu-plugins/`. No cambia datos ni requiere recargar servicios.
