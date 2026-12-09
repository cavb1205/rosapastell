# 9-dic-2026: recuperación de contraseña para cuentas mayoristas

## Problema

"Olvidé mi contraseña" en www no funcionaba para mayoristas, y nadie lo había
notado porque la respuesta siempre es "revisa tu correo":

1. **Búsqueda:** www buscaba la cuenta con `wc/v3/customers?email=`.
   WooCommerce filtra ese listado por `role=customer` si no se indica otro rol,
   así que nunca encontraba una cuenta con rol `mayorista` y no enviaba correo.
2. **Cambio de contraseña:** aunque la encontrara, el API de clientes de
   WooCommerce solo permite cambiar email y contraseña a los roles `customer` y
   `subscriber`, así que el restablecimiento habría fallado.

## Cambio

- **www:** `src/lib/customer-account.ts` busca con `role=all` y devuelve la
  cuenta solo si el email coincide exactamente y el rol es de cliente
  (`customer`, `subscriber` o un rol mayorista de `WHOLESALE_ROLES`). Nunca
  devuelve personal: administrador, gestor, POS o trabajador. Lo usan
  recuperar y restablecer. Recuperar ahora también falla si no pudo guardar el
  token, en vez de enviar un enlace que no funcionaría.
- **WordPress:** `000-production-policy.php` añade los roles mayoristas a
  `woocommerce_rest_customer_allowed_roles`, pero solo si el rol existe y no
  concede nada más que `read`/`level_0`. Hoy eso es `mayorista`. Si algún día se
  le dan permisos de tienda, sale solo del filtro.
- **Pruebas:** `tests/customer-account.test.cjs` y
  `tests/production-policy.test.php`. Esta última también se ejecutó en el VPS
  con PHP 8.4 antes de instalar.

## Despliegue

1. **MU-plugin primero**, para que www nunca encontrara una cuenta que no
   pudiera actualizar. Se instaló con escritura atómica y respaldo previo en
   el VPS, sin recargar PHP.
   - Comprobación en producción: roles efectivos `customer`, `subscriber` y
     `mayorista`. API 200 y sin errores.
2. **Después www**, con este commit.
