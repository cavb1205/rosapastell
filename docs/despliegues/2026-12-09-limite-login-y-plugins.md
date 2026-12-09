# 9-dic-2026: límite de intentos de login y retiro de plugins inactivos

## Plugins inactivos retirados

autoptimize, code-snippets, ml-slider, redis-cache, wordpress-seo y wpforms-lite
estaban desactivados y desactualizados. Code Snippets, si alguien lo activaba,
permitía ejecutar PHP desde el admin.

- Antes de moverlos se comprobó que ninguno dejara un drop-in en `wp-content`
  ni lo usaran los MU-plugins, el tema o nginx. La constante
  `WP_REDIS_DISABLED` de `wp-config` se queda; es inofensiva.
- Se confirmó que no estaban en `active_plugins`. Se movieron fuera de
  `plugins/` a un directorio de respaldo del VPS, solo para root.
- Después: API, www y `wp-admin` responden normal.

## Límite de intentos de login (nginx)

Antes solo limitaba el frontend, con un contador en memoria por instancia. El
API aceptaba intentos ilimitados directos a `wp-login.php` y al token JWT.

- Archivos: `ops/rosapastell/auth-rate-limit.conf` (zonas) y
  `ops/rosapastell/api-routes.conf` (aplicación a nivel de servidor).
- Solo cuentan los `POST` de login. Las demás peticiones tienen clave vacía y
  no se limitan. El JWT queda cubierto en `/wp-json/`, `?rest_route=` y sus
  variantes codificadas o en mayúsculas.
- Calibrado con el tráfico del 25-nov al 9-dic: 194 logins JWT desde 101 IPs
  de Vercel, con pico de 4 por minuto en total; 3 POST a `wp-login.php`.
  - JWT: 20/min con ráfaga 20 por IP.
  - `wp-login.php`: 6/min con ráfaga 6.
- www distingue el 429 de WordPress: muestra "Demasiados intentos… espera un
  minuto" con estado 429, en vez de "Credenciales incorrectas".

## Comprobaciones

- `nginx -t` correcto y recarga sin cortes. Respaldo de `nginx.conf` y
  `api-routes.conf` previo en el VPS.
- Prueba desde el propio VPS con peticiones vacías, que no generan intentos
  fallidos en WordPress:
  - `wp-login.php`: 7 pasan y luego 429.
  - JWT con 30 peticiones simultáneas: 18 pasan y 12 reciben 429.
  - `index.php?rest_route=/jwt-auth/...` también queda limitado.
- `GET /wp-login.php` y `/wp-json/` no se ven afectados.
- Pruebas: `tests/operations-config.test.cjs`, que revisa claves y ubicación
  del límite, y `tests/auth-login.test.cjs`, que revisa el mensaje ante 429.
