/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node configuration checks. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = name => fs.readFileSync(`ops/rosapastell/${name}`, 'utf8');

test('cron defines SCRIPT_NAME before bootstrapping WordPress and retains the production guard', () => {
  const code = read('production-cron.php');
  const scriptName = code.indexOf("$_SERVER['SCRIPT_NAME']='/wp-cron.php';");
  assert.ok(scriptName >= 0);
  assert.ok(scriptName < code.indexOf("require '/srv/rosapastell-stage/rosa/site/wp-load.php';"));
  assert.match(code, /wp_get_environment_type\(\)!=='production'/);
  assert.match(code, /DB_HOST!=='localhost:\/run\/rosa-cutover\/84\/mysqld.sock'/);
  assert.match(code, /require ABSPATH\.'wp-cron.php';/);
  assert.doesNotMatch(code, /wp_schedule|wp_clear_scheduled|wp_unschedule|update_option|delete_option/);
});

test('observability logs only controlled labels and performance values', () => {
  const config = read('observability-nginx.conf');
  const format = config.slice(config.indexOf('log_format '));
  assert.match(config, /map \$request_uri \$rosa_perf_route/);
  assert.match(config, /default other;/);
  assert.doesNotMatch(format, /\$(?:request_uri|uri|args|arg_|remote_|http_|cookie_|request_body)/);
  const fpm = read('php-fpm-observability.inc');
  assert.doesNotMatch(fpm.split('access.format =')[1].split('\n')[0], /%[qrRu]|HTTP_|COOKIE|AUTHORIZATION|REQUEST_URI/);
  assert.match(fpm, /pm.status_listen = \/run\/rosa-stage-php\/fpm-status.sock/);
  assert.match(read('nginx-server-observability.inc'), /location = \/__rosa_fpm_status \{ return 404; \}/);
});

test('log rotation preserves private permissions and reopens instead of restarting services', () => {
  const config = read('observability.logrotate');
  assert.equal((config.match(/rotate 7/g) || []).length, 3);
  assert.match(config, /create 0640 www-data adm/);
  assert.match(config, /create 0640 rp_rosa_stage rp_rosa_stage/);
  assert.match(config, /nginx -s reopen/);
  assert.match(config, /--signal=USR1 rosa-stage-php.service/);
  assert.doesNotMatch(config, /restart|reload|copytruncate/);
});

test('login rate limits key only login POSTs, in every URL form, at server level', () => {
  const zones = read('auth-rate-limit.conf');
  const routes = read('api-routes.conf');
  assert.match(zones, /limit_req_zone \$rp_wplogin_key zone=rp_wplogin:1m rate=6r\/m;/);
  assert.match(zones, /limit_req_zone \$rp_jwt_key zone=rp_jwt:1m rate=20r\/m;/);
  assert.equal((zones.match(/default "";/g) || []).length, 2);
  const patterns = [...zones.matchAll(/"~\*([^"]+)" \$binary_remote_addr;/g)].map(m => new RegExp(m[1], 'i'));
  const key = (method, uri, rest = '') => `${method}:${uri}:${rest}`;
  const limited = k => patterns.slice(1).some(r => r.test(k));
  for (const k of [key('POST', '/wp-json/jwt-auth/v1/token'), key('post', '/WP-JSON/jwt-auth/v1/token/validate'),
    key('POST', '/index.php', '/jwt-auth/v1/token'), key('POST', '/', '%2Fjwt-auth%2Fv1%2Ftoken')]) assert.ok(limited(k), k);
  for (const k of [key('GET', '/wp-json/jwt-auth/v1/token'), key('POST', '/wp-json/wc/v3/orders'),
    key('POST', '/index.php', '/wc/v3/orders'), key('POST', '/wp-json/wp/v2/users/me')]) assert.ok(!limited(k), k);
  const wplogin = patterns[0];
  assert.ok(wplogin.test('POST:/wp-login.php') && !wplogin.test('GET:/wp-login.php') && !wplogin.test('POST:/wp-login.php.bak'));
  const firstLocation = routes.search(/^location /m);
  const head = routes.slice(0, firstLocation);
  assert.match(head, /limit_req zone=rp_wplogin burst=6 nodelay;/);
  assert.match(head, /limit_req zone=rp_jwt burst=20 nodelay;/);
  assert.match(head, /limit_req_status 429;/);
  assert.doesNotMatch(routes.slice(firstLocation), /limit_req/);
});
