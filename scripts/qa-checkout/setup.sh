#!/usr/bin/env bash
# Monta la copia aislada. Uso: QA_DIR=~/Documents/dev/rosapastell-qa ./setup.sh
# QA_DIR (fuera del repo) debe contener plugins-prod.tgz: copia de wp-content/plugins
# de producción (solo código, sin Jetpack ni Smush). Nunca datos de clientes.
set -euo pipefail
cd "$(dirname "$0")"
REPO="$(cd ../.. && pwd)"
: "${QA_DIR:?define QA_DIR fuera del repo}"
mkdir -p "$QA_DIR/mu-plugins"
ENV="$QA_DIR/qa.env"
if [ ! -f "$ENV" ]; then
  umask 077
  { echo "QA_DIR=$QA_DIR"
    echo "QA_DB_PASSWORD=$(openssl rand -hex 16)"
    echo "QA_DB_ROOT_PASSWORD=$(openssl rand -hex 16)"
    echo "QA_JWT_SECRET=$(openssl rand -hex 32)"
    echo "QA_ADMIN_PASSWORD=$(openssl rand -hex 16)"; } > "$ENV"
fi
set -a; . "$ENV"; set +a
[ -d "$QA_DIR/plugins/woocommerce" ] || tar -C "$QA_DIR" -xzf "$QA_DIR/plugins-prod.tgz"
grep -q "Version: 11.3.2" "$QA_DIR/plugins/woocommerce/woocommerce.php" || { echo "WooCommerce no es 11.3.2"; exit 1; }
# Los mismos 8 MU-plugins de producción (hash verificado contra el VPS).
for f in 000-production-policy rosapastell-admin-performance rosapastell-checkout-performance \
         rosapastell-pdf-compat rosapastell-size-index rosapastell-stock-guard rosapastell-store-pause rosapastell-user-privacy; do
  cp "$REPO/wordpress/$f.php" "$QA_DIR/mu-plugins/"
done
# Procesos PHP simultáneos (QA_PHP_WORKERS en qa.env; por defecto 6).
cat > "$QA_DIR/apache-workers.conf" <<CONF
<IfModule mpm_prefork_module>
    StartServers ${QA_PHP_WORKERS:-6}
    MinSpareServers 1
    MaxSpareServers ${QA_PHP_WORKERS:-6}
    ServerLimit ${QA_PHP_WORKERS:-6}
    MaxRequestWorkers ${QA_PHP_WORKERS:-6}
</IfModule>
CONF
# QA_LATENCY=1 agrega la demora de qa.env (QA_LOCK_BASE_S, QA_LOCK_PER_LINE_S) dentro del candado.
if [ "${QA_LATENCY:-0}" = 1 ]; then cp qa-latencia.php "$QA_DIR/mu-plugins/"; else rm -f "$QA_DIR/mu-plugins/qa-latencia.php"; fi
DC=(docker compose --env-file "$ENV" -f compose.yml)
"${DC[@]}" up -d db wp
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8089/wp-includes/images/blank.gif && break; sleep 2; done
WP=("${DC[@]}" run --rm -T cli wp)
if ! "${WP[@]}" core is-installed 2>/dev/null; then
  "${WP[@]}" core install --url=http://localhost:8089 --title="Rosa Pastell QA" --admin_user=qa-admin \
    --admin_password="$QA_ADMIN_PASSWORD" --admin_email=qa@example.invalid --skip-email
  "${WP[@]}" plugin activate woocommerce rosapastell-role-pricing jwt-authentication-for-wp-rest-api \
    woo-checkout-field-editor-pro woocommerce-pdf-invoices-packing-slips user-role-editor
fi
# Igual que producción: pedidos en el almacenamiento clásico (HPOS apagado).
"${WP[@]}" option update woocommerce_custom_orders_table_enabled no >/dev/null
"${WP[@]}" option update woocommerce_custom_orders_table_data_sync_enabled no >/dev/null
"${WP[@]}" eval 'exit(Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled() ? 1 : 0);' || { echo "HPOS quedó activo: no representa producción"; exit 1; }
[ -n "$("${WP[@]}" option get permalink_structure 2>/dev/null)" ] || "${WP[@]}" rewrite structure '/%postname%/'
"${WP[@]}" rewrite flush
if [ ! -s "$QA_DIR/qa-seed.json" ]; then
  cp seed.php "$QA_DIR/plugins/qa-seed.php"
  ( umask 077; "${DC[@]}" run --rm -T cli wp eval-file wp-content/plugins/qa-seed.php > "$QA_DIR/qa-seed.json" )
  rm -f "$QA_DIR/plugins/qa-seed.php"
fi
if [ ! -s "$QA_DIR/qa-lanzamiento.json" ]; then
  cp seed-lanzamiento.php "$QA_DIR/plugins/qa-seed-l.php"
  ( umask 077; "${DC[@]}" run --rm -T cli wp eval-file wp-content/plugins/qa-seed-l.php > "$QA_DIR/qa-lanzamiento.json" )
  rm -f "$QA_DIR/plugins/qa-seed-l.php"
fi
# Reglas estándar de WordPress (WP-CLI no escribe .htaccess) para /wp-json/.
"${DC[@]}" exec -T wp sh -c 'cat > /var/www/html/.htaccess' <<'HT'
<IfModule mod_rewrite.c>
RewriteEngine On
RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]
RewriteBase /
RewriteRule ^index\.php$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.php [L]
</IfModule>
HT
"${WP[@]}" eval 'echo "WP ".get_bloginfo("version")." · WC ".WC_VERSION." · guarda ".(class_exists("RP_Stock_Guard")?"sí":"NO").PHP_EOL;'
