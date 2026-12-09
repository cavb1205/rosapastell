# Configuración operativa reproducible de Rosa

Estos archivos representan la instrumentación privada y el ejecutor cron del
VPS productivo. No son una configuración completa del servidor ni incluyen
secretos, respaldos, certificados, formularios o registros reales.

## Correspondencia

| Archivo del repositorio | Aplicación |
| --- | --- |
| `observability-nginx.conf` | `/etc/rosapastell-production/observability-nginx.conf`, incluido una vez desde el bloque `http` de `/etc/nginx/nginx.conf` |
| `nginx-server-observability.inc` | Directivas equivalentes integradas en `/etc/rosapastell-production/api-routes.conf`, solo HTTPS de Rosa |
| `nginx-fastcgi-observability.inc` | Parámetros integrados dentro del `location` PHP de ese mismo archivo |
| `php-fpm-observability.inc` | Directivas equivalentes dentro de `[rosa-stage]` en `/etc/rosa-stage/php-fpm.conf` |
| `observability.logrotate` | `/etc/logrotate.d/rosapastell-observability` |
| `production-cron.php` | `/etc/rosa-stage/production-cron.php`; lo ejecuta el temporizador existente, no una ruta pública |
| `licores-isolation-paths.tmpfiles.conf` | `/etc/tmpfiles.d/licores-isolation-paths.conf`. Crea en cada arranque, vacías y solo para root, las rutas de `/run` que los servicios `licores-prod-*` declaran inaccesibles. Sin ellas, systemd no arranca esos servicios. VPS compartido; añadido el 20-nov-2026. |
| `api-routes.conf` | `/etc/rosapastell-production/api-routes.conf`, copia completa del archivo incluido en el bloque HTTPS de `api.rosapastell.com`. Desde el 24-nov-2026 la raíz `/` deja pasar `?rest_route=` a WordPress y, si no, sirve una página mínima no indexable con el enlace de descubrimiento REST antes de enviar a `www`. Desde el 9-dic-2026 aplica a nivel de servidor los límites de intentos de login. |
| `auth-rate-limit.conf` | `/etc/rosapastell-production/auth-rate-limit.conf`, incluido una vez desde el bloque `http` de `/etc/nginx/nginx.conf`, justo después de `observability-nginx.conf`. Define las zonas: `POST /wp-login.php` 6/min (ráfaga 6) y `POST` a `jwt-auth` en cualquier forma de URL 20/min (ráfaga 20), por IP; el exceso recibe 429. |
| `../../wordpress/000-production-policy.php` | `wp-content/mu-plugins/000-production-policy.php`: política productiva (sin correo local, salida HTTP restringida, Jetpack en staging, checkout nativo cerrado). Desde el 24-nov-2026 permite contraseñas de aplicación solo a administradores. Desde el 9-dic-2026 cierra el registro nativo y deja que el API de clientes gestione los roles mayoristas de solo lectura. También apaga Jetpack Sync, que no puede llegar a WordPress.com. |

Los `.inc` documentan fragmentos: no añadir includes a ciegas si las directivas
ya están integradas. Conservar las rutas, el socket, permisos y controles de
seguridad del pool original. No reemplazar todo Nginx/FPM por estos fragmentos.

## Privacidad y límites conservados

- El formato Nginx solo registra etiquetas cerradas, tiempo, HTTP y bytes.
  `$request_uri` se usa para elegir una etiqueta; nunca se escribe su valor.
- FPM registra tiempo, CPU y pico de memoria de la petición, no PSS total.
- El estado FPM se consulta por Unix socket y sin `full`. La ruta pública
  `/__rosa_fpm_status` debe devolver 404. No crear un endpoint de estado público.
- La carpeta de tiempos Nginx es `root:www-data` 0710 para que el trabajador
  pueda recorrerla al reabrir logs sin listar su contenido. Archivos 0640,
  `www-data:adm`. Log FPM 0640, `rp_rosa_stage:rp_rosa_stage`, en su carpeta
  privada existente. No colocar logs en el document root.
- Rotación diaria, siete históricos, compresión diferida; `maxsize 10M` se
  evalúa al ejecutar logrotate, no es un límite instantáneo de disco.
- No cambiar `pm.max_children=6`, memoria PHP de 256M ni techo del servicio
  de 1400M como parte de esta instrumentación. No tocar el pool de Licores.

## Cron

El wrapper conserva HTTPS, host, puerto, URI, validación del entorno/base y
la llamada nativa a `wp-cron.php`. Define `SCRIPT_NAME` antes de cargar
WordPress porque el núcleo lo consulta durante el arranque. No añade tareas,
no cambia horarios ni borra eventos. No ejecutarlo manualmente como prueba:
la siguiente ejecución normal del temporizador sirve para validar el cambio.

## Aplicación segura

1. Verificar commit/push, correspondencia con el host y hashes actuales.
2. Guardar respaldo privado de cada archivo antes de cambiarlo. Conservar
   secretos exclusivamente en el servidor y en respaldos cifrados.
3. Integrar solo las directivas necesarias, sin duplicarlas ni quitar guardas.
4. Validar `nginx -t`, FPM como el usuario del servicio, `php8.4 -l` del cron
   y `logrotate --debug /etc/logrotate.conf` según lo modificado.
5. Para Nginx/FPM, recarga gradual y verificación de escritura, rotación y
   bloqueo público del estado. Cambiar solo el wrapper cron no requiere
   reiniciar PHP ni ejecutar manualmente WordPress.
6. Confirmar la siguiente ejecución programada, ausencia del aviso y salud
   HTTP de la tienda. No crear pedidos ni restaurar bases para estas pruebas.

Para revertir, revisar cambios posteriores y restaurar únicamente los archivos
de esta intervención; no revertir inventario, pedidos, base o credenciales.

## Plugin de precios

El código en `wordpress/rosapastell-role-pricing.php` se contrastó con el activo
el 27/10: SHA-256
`7b9c07e81bd8d13cb226d29a6c0021b13af17d641b0542918519a9700edb684a`.
Se versiona sin cambiarlo ni reinstalarlo. Los metadatos de precios permanecen
en WordPress; no están ni deben estar en estos archivos operativos.

## Minigráfica administrativa de Jetpack

`wordpress/rosapastell-admin-performance.php` es un MU-plugin independiente:
retira únicamente el callback `Admin_Bar::maybe_add_chart` de `admin_head`
antes de que genere solicitudes automáticas. No desactiva Jetpack ni módulos,
no cambia sus opciones, no toca el CDN o la página principal de estadísticas,
y no modifica la política de salida del servidor. Si la clase no está cargada,
no hace nada. Debe revisarse al actualizar Jetpack, pues depende de ese callback.
Desde la versión 0.2.0 (20-nov-2026) también retira `Admin_Bar::maybe_add_chart_node`
de `admin_bar_menu`: Jetpack 16.4 movió la gráfica a un nodo de la barra cuya
imagen pide el backend a WordPress.com. Se comprobó con el `WP_Hook` real de
WordPress 7.1.5 que el retiro funciona aunque ocurra durante el propio hook, y
que se conserva el enlace a Stats del menú del sitio.

Instalar solo después de validar y subir su commit en
`wp-content/mu-plugins/rosapastell-admin-performance.php`. No sobrescribir los
MU-plugins de stock, pausa o seguridad. Revertir retirando únicamente este
archivo a un respaldo privado, sin modificar datos. Las pestañas del admin
abiertas antes del cambio pueden seguir solicitando la gráfica hasta recargar.
No equivale a habilitar ni reparar el servicio remoto de estadísticas.

## Método de archivos PDF

`wordpress/rosapastell-pdf-compat.php` se instala como MU-plugin independiente.
Usa el filtro soportado del plugin PDF para seleccionar explícitamente `php`,
sin modificar `FS_METHOD` global ni las opciones guardadas. Evita que el
diagnóstico adopte un fallback WordPress/FTP distinto del método PHP real.
No habilita acceso remoto, oculta advertencias, genera documentos ni cambia
facturas automáticas o numeración. Detalles en
`docs/despliegues/2026-10-27-pdf-compat.md`.

## Trabajo diferido y observador de checkout

`wordpress/rosapastell-checkout-performance.php` usa el diferimiento nativo
de WooCommerce autorizado por el propietario. Es código gestionado: no cambia
el valor guardado de la casilla de funciones de WooCommerce. Mantiene las
facturas automáticas y el bloqueo de envío nativo, sin cambiar Resend.

El mismo archivo mide únicamente la ruta POST de checkout y escribe agregados
sin datos personales en `/var/log/rosa-stage/checkout-timing.jsonl`. Preparar
el archivo con 0640/usuario PHP y aplicar el rotador versionado, con respaldo
previo. No se necesita recargar servicios. Las fases son inclusivas, no aditivas.

La sonda `verify-checkout-performance.php` solo puede instalarse fuera del
document root, dentro del directorio privado de configuración permitido por
FPM. Consultarla por FastCGI local y retirar/mover al respaldo al terminar.
No invoca rutas de pedido, no crea documentos ni procesa tareas.
Detalles, límites y reversión en `docs/despliegues/2026-10-27-checkout-diferido.md`.

## App móvil de WooCommerce

La app se conecta directo a `https://api.rosapastell.com` con "credenciales del
sitio": inicia sesión en `wp-login.php` y crea una contraseña de aplicación por
dispositivo. Solo los administradores pueden crearlas; se revocan en Usuarios →
Perfil. XML-RPC sigue bloqueado y la salida hacia WordPress.com sigue cerrada, por
lo que el ingreso con cuenta de WordPress.com (proxy de Jetpack) no funciona: esa
ruta llega por `http`, y la firma no valida tras la redirección a HTTPS.
Comprobación: `https://public-api.wordpress.com/rest/v1.1/connect/site-info?url=api.rosapastell.com`
debe responder `isWordPress: true` y `urlAfterRedirects` en `api.rosapastell.com`.
WordPress no envía correos, así que "olvidé mi contraseña" no funciona: otro
administrador cambia la contraseña desde el escritorio.
