# Copia aislada para probar la guarda de inventario

Prueba `RP_Stock_Guard` con las mismas versiones que producción: WordPress
7.1.5, WooCommerce 11.3.2, los 8 MU-plugins de `wordpress/` y el
almacenamiento clásico de pedidos (HPOS apagado). Usa **solo datos
sintéticos** y escucha únicamente en `127.0.0.1:8089`.

## Qué no se sube al repositorio

Todo va en `QA_DIR`, una carpeta fuera del repo:

- `plugins-prod.tgz`: copia de `wp-content/plugins` de producción. Es solo
  código, sin Jetpack ni Smush y sin datos de clientes.
- `qa.env`: contraseñas aleatorias de la copia y valores de calibración.
- `qa-seed.json`: llaves REST locales e ids de los productos de prueba.

## Uso

```bash
export QA_DIR=~/Documents/dev/rosapastell-qa
./setup.sh                                 # monta la copia y siembra datos
python3 -I concurrencia.py                 # 10 escenarios: última unidad, reintentos, cruces
QA_LATENCY=1 ./setup.sh                    # agrega la demora de qa.env dentro del candado
python3 -I lanzamiento.py 6 34 6 --reintentos=5   # directo a WordPress
docker compose --env-file "$QA_DIR/qa.env" -f compose.yml down -v   # apagar y borrar
```

## Prueba de punta a punta

`lanzamiento-next.py` envía los pedidos a través de `/api/orders`, con el
mismo reintento que el checkout. Para correrla, levanta Next en el puerto
3100 con **todas** las variables de servidor puestas en la línea de comandos:

- `WOOCOMMERCE_URL=http://127.0.0.1:8089`, más las llaves de
  `qa-seed.json`;
- `RESEND_API_KEY`, las llaves de Wompi y el secreto del webhook, vacíos o
  falsos.

Las variables de la línea de comandos tienen prioridad sobre `.env.local`. El
script se niega a seguir si `/api/stock/<id>` no devuelve el producto de
prueba.

## Índice de tallas

`tallas.php` prueba la ruta que alimenta el filtro de tallas: crea prendas
sintéticas, comprueba qué tallas salen y las borra.

```bash
cp tallas.php "$QA_DIR/plugins/qa-tallas.php"
docker compose --env-file "$QA_DIR/qa.env" -f compose.yml run --rm -T cli wp eval-file wp-content/plugins/qa-tallas.php
rm "$QA_DIR/plugins/qa-tallas.php"
```

## Variables de calibración (`qa.env`)

- `QA_LOCK_BASE_S`
- `QA_LOCK_PER_LINE_S`
- `QA_PHP_WORKERS`

Los tiempos reales con los que se calibran son privados.
