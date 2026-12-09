# 9-dic-2026: registro nativo cerrado y clave API sin uso revocada

Primer punto de la auditoría del 7-dic.

## Registro nativo de WordPress

`users_can_register` estaba activo con `default_role` mayorista, así que
`/wp-login.php?action=register` creaba cuentas con precios mayoristas. Solo
no era explotable porque WordPress no envía correos y el usuario nunca recibía
el enlace para fijar contraseña.

Commit `9149b6e`: `wordpress/000-production-policy.php` fuerza
`users_can_register=0` y `default_role=customer` con `pre_option_*`. La prueba
aislada, ejecutada con PHP 8.4 del VPS, pasa e incluye un control negativo. El
registro de www crea clientes por `wc/v3/customers` con rol `customer` y no
cambia.

Se aplicó el 9-dic a las 12:31 UTC, sin recargar PHP: opcache revalida los
archivos cada 2 s. El SHA-256 instalado coincide con el repositorio.
`/wp-login.php?action=register` ahora redirige a `registration=disabled`.

## Claves API de WooCommerce

- Se revocó la clave de lectura y escritura "api rosapastell", sin uso desde
  el 27-feb-2025. El respaldo de su fila quedó en el VPS, solo legible por root.
- Se renombró la clave que usa el frontend, antes llamada "n8n", a
  "www frontend (Vercel)". Es la única que aparece en el registro de accesos.

Comprobado después del cambio: el API, www, `/colecciones`, `/api/search` y
`/api/products` responden 200, y las solicitudes del frontend autenticadas con
su clave responden 200.

Un primer intento del script de claves abortó en su guardia, antes de escribir
nada, porque `open_basedir` impedía la ruta del respaldo. Ese error solo afectó
a la solicitud del script; el sitio no se vio afectado.

## Reversión

En `/var/backups/rosapastell-updates/20261209T123149Z-registration-keys/` están
la política anterior y la fila de la clave revocada. Para revertir el registro,
restaurar el archivo. Para restaurar la clave, reinsertar la fila.
