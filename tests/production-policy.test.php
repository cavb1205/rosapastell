<?php
// Standalone: no WordPress, database, HTTP, email or production bootstrap.
// Run: php tests/production-policy.test.php wordpress/000-production-policy.php
define('ABSPATH', __DIR__);
$filters = [];
function add_filter($hook, $callback, $priority = 10, $args = 1) {
    global $filters;
    $filters[$hook][] = [$callback, $priority, $args];
}
function add_action($hook, $callback, $priority = 10, $args = 1) { add_filter($hook, $callback, $priority, $args); }
function apply($hook, ...$values) {
    global $filters;
    $value = $values[0];
    foreach ($filters[$hook] ?? [] as [$cb, , $n]) {
        $values[0] = $value;
        $value = $cb(...array_slice($values, 0, $n));
    }
    return $value;
}
function __return_false() { return false; }
function __return_true() { return true; }
function wp_parse_url($url, $component = -1) { return parse_url($url, $component); }
class WP_Error { public function __construct(public $code = '', public $message = '', public $data = []) {} }
class WP_User { public function __construct(public array $caps = []) {} }
function user_can($user, $cap) { return in_array($cap, $user->caps, true); }
class WP_Role { public function __construct(public array $capabilities = []) {} }
$roles = [
    'mayorista' => new WP_Role(['read' => true]),
    'wholesale_customer' => new WP_Role(['read' => true, 'level_0' => true, 'edit_posts' => false]),
    'wholesale' => new WP_Role(['read' => true, 'manage_woocommerce' => true]),
];
function get_role($slug) { global $roles; return $roles[$slug] ?? null; }
function check($condition, $message) {
    if (!$condition) { throw new RuntimeException($message); }
}
require $argv[1];

$admin = new WP_User(['manage_options', 'list_users']);
$manager = new WP_User(['manage_woocommerce', 'edit_posts']);
$customer = new WP_User(['read']);

check(!isset($filters['wp_is_application_passwords_available']), 'Site-wide availability must follow core (HTTPS only), not be forced');
check(apply('wp_is_application_passwords_available_for_user', true, $admin) === true, 'Administrators can create application passwords');
check(apply('wp_is_application_passwords_available_for_user', true, $manager) === false, 'Non-administrators cannot');
check(apply('wp_is_application_passwords_available_for_user', true, $customer) === false, 'Customers cannot');
check(apply('wp_is_application_passwords_available_for_user', false, $admin) === false, 'Never re-enable what core disabled (e.g. no HTTPS)');
check(apply('wp_is_application_passwords_available_for_user', true, null) === false, 'Unknown user is denied');

// Native registration is closed and never defaults to the wholesale role.
check(apply('pre_option_users_can_register', false) === '0', 'Native WordPress registration is closed');
check(apply('pre_option_default_role', false) === 'customer', 'Default role is customer, never mayorista');

// Wholesale accounts can be recovered through the customers API, staff roles never.
$allowed = apply('woocommerce_rest_customer_allowed_roles', ['customer', 'subscriber']);
check(in_array('mayorista', $allowed, true), 'Read-only mayorista role is manageable');
check(in_array('wholesale_customer', $allowed, true), 'Granted caps only count when true');
check(!in_array('wholesale', $allowed, true), 'A wholesale role with shop capabilities is never added');
check(!in_array('b2b_customer', $allowed, true), 'Missing roles are not added');
check(!array_intersect(['administrator', 'shop_manager', 'yith_pos_manager', 'trabajador_tienda'], $allowed), 'No staff role');
check(array_slice($allowed, 0, 2) === ['customer', 'subscriber'], 'Core defaults kept');

// The rest of the policy is unchanged.
check(apply('pre_wp_mail', null) === false, 'Local mail stays disabled');
check(apply('jetpack_is_staging_site', false) === true, 'Jetpack stays in staging mode');
check(apply('pre_option_jetpack_sync_settings_disable', false) === 1, 'Jetpack Sync is off (nothing can reach WordPress.com)');
check(apply('pre_http_request', false, [], 'https://public-api.wordpress.com/') instanceof WP_Error, 'Outbound to WordPress.com stays blocked');
check(apply('pre_http_request', false, [], 'https://api.wordpress.org/') === false, 'Approved outbound host still allowed');

echo json_encode(['passed' => true, 'app_passwords' => 'administrators_only', 'outbound_policy_unchanged' => true, 'wholesale_recovery' => true, 'jetpack_sync' => 'off'])."\n";
