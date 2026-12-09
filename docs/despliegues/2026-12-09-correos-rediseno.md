# 9-dic-2026: rediseño de los correos a clientes

## Antes

Los 6 correos que envía la tienda por Resend se veían muy básicos:
- el logo aparecía como una caja blanca sobre fondo rosa;
- el texto era claro, con poco contraste (#9C7C7C);
- los correos de enviado, cancelado y reembolso no mostraban los productos;
- no había texto de vista previa en el buzón ni versión de texto plano.

Los correos son:
- bienvenida;
- recuperar contraseña;
- confirmación de pedido;
- pedido enviado;
- pedido cancelado;
- reembolso.

Además, los datos del cliente (nombre, dirección, productos, cupón) se
insertaban sin escapar. Un pedido podía incluir HTML o enlaces dentro de un
correo enviado desde el dominio de la tienda.

## Cambios (`src/lib/email-templates.ts`, `src/lib/email.ts`)

- **Plantilla común:**
  - colores y tipografías del sitio (DM Serif Display / Century Gothic);
  - cabecera con logo y lema;
  - texto de vista previa;
  - botones compatibles con Outlook;
  - beneficios de la tienda (envíos, cambios, WhatsApp), enlaces y redes.
- **Correos de pedido:**
  - barra de progreso (recibido → pago confirmado → enviado);
  - productos con miniatura liviana del CDN (`emailThumb`, 128×160).
- **Productos en enviado, cancelado y reembolso:** se toman de `line_items`
  del webhook (`emailItemsFromWooLineItems`). El correo de enviado recuerda
  además la política de cambios.
- **Escape:** todo valor dinámico se escapa con `esc()`. Las imágenes solo
  aceptan http(s).
- **Texto plano:** Resend recibe también `text`, generado con `htmlToText`.
- Se mantiene el texto "pendiente de pago" en los pedidos con Wompi.

## Comprobaciones

- `tests/order-email.test.cjs` cubre:
  - inyección;
  - miniaturas;
  - `line_items`;
  - texto plano;
  - el texto de pago pendiente.
- 70 pruebas, `tsc` y `eslint` correctos.
- Revisión visual en escritorio y en ancho móvil (390 px) con datos de
  ejemplo.
