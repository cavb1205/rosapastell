# Incidente 9-dic-2026: respuestas grandes del API truncadas (13:22–15:14 UTC)

## Síntoma

El panel de WordPress cargaba en blanco y sin datos. Algunas respuestas grandes
del API (listados de productos y "mis pedidos" de www) llegaban incompletas.

## Causa

Durante la depuración del límite de intentos de login se arrancaron en el VPS
dos instancias nginx de prueba, en otro puerto y como `root`. Al iniciar, nginx
crea sus rutas temporales por defecto (`/var/lib/nginx/fastcgi`, `proxy`,
`body`…) y les cambia el dueño al usuario de sus workers. Esas carpetas son las
mismas del nginx de producción, que corre como `www-data`, y quedaron a nombre
de `root`. Desde entonces, toda respuesta de PHP que no cabía en los búferes
de memoria (más de unos 32 KB) se cortaba (`open() … failed (13: Permission
denied) while reading upstream`).

## Resolución

A las 15:14 UTC un `nginx -T` del nginx de producción devolvió las carpetas a
`www-data`, y no hubo más errores. Se verificó que:

- todo `/var/lib/nginx` pertenece a `www-data`;
- las respuestas grandes llegan completas (`/wp-json/` de 1,7 MB);
- www renderiza inicio, categoría, producto y sitemap.

## Impacto

Unas 80 peticiones:

| Petición | Cantidad |
|---|---|
| Listados de productos del API | 35 |
| Páginas del panel | 30 |
| "Mis pedidos" de clientes | 14 |
| Sitemap de imágenes | 1 |

No hubo creación de pedidos afectada: esas respuestas son pequeñas. La caché
ISR de www se renueva sola en 60 s.

## Prevención

- No arrancar instancias nginx de prueba en el host de producción.
- Si es imprescindible, declarar todas las `*_temp_path` dentro del directorio
  temporal de la prueba y no usar `user root`.
- Al terminar, comprobar `stat -c %U /var/lib/nginx/*`.
