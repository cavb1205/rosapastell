<?php
// Datos SINTÉTICOS para la copia aislada (wp eval-file). Crea productos de
// prueba y una llave REST local. Imprime JSON con ids y llaves.
if (!function_exists('wc_get_product')) { fwrite(STDERR, "WooCommerce no está activo\n"); exit(1); }

update_option('woocommerce_manage_stock', 'yes');
update_option('woocommerce_hold_stock_minutes', '30');
update_option('woocommerce_currency', 'COP');
update_option('woocommerce_default_country', 'CO');
update_option('rp_store_paused', 'no');
update_option('rp_wompi_enabled', 'no');

function qa_simple($name, $stock) {
    $p = new WC_Product_Simple();
    $p->set_name($name); $p->set_status('publish'); $p->set_regular_price('50000');
    $p->set_manage_stock(true); $p->set_stock_quantity($stock); $p->set_backorders('no');
    return $p->save();
}

function qa_variable($name, $stocks, $parent_stock = null) {
    $attr = new WC_Product_Attribute();
    $attr->set_name('Talla'); $attr->set_options(array_keys($stocks)); $attr->set_visible(true); $attr->set_variation(true);
    $p = new WC_Product_Variable();
    $p->set_name($name); $p->set_status('publish'); $p->set_attributes([$attr]);
    if ($parent_stock !== null) { $p->set_manage_stock(true); $p->set_stock_quantity($parent_stock); $p->set_backorders('no'); }
    $id = $p->save();
    $vars = [];
    foreach ($stocks as $size => $stock) {
        $v = new WC_Product_Variation();
        $v->set_parent_id($id); $v->set_attributes(['talla' => $size]); $v->set_regular_price('50000'); $v->set_status('publish');
        if ($stock === 'parent') { $v->set_manage_stock(false); }
        else { $v->set_manage_stock(true); $v->set_stock_quantity($stock); $v->set_backorders('no'); }
        $vars[$size] = $v->save();
    }
    WC_Product_Variable::sync($id);
    return ['id' => $id, 'variations' => $vars];
}

$user = get_user_by('login', 'qa-admin');
global $wpdb;
$ck = 'ck_' . wc_rand_hash(); $cs = 'cs_' . wc_rand_hash();
$wpdb->insert($wpdb->prefix . 'woocommerce_api_keys', [
    'user_id' => $user->ID, 'description' => 'QA local', 'permissions' => 'read_write',
    'consumer_key' => wc_api_hash($ck), 'consumer_secret' => $cs, 'truncated_key' => substr($ck, -7),
]);

echo wp_json_encode([
    'ck' => $ck, 'cs' => $cs,
    'products' => [
        'last_unit' => qa_simple('QA última unidad', 1),
        'variable_last' => qa_variable('QA variable última talla', ['S' => 1, 'M' => 0]),
        'parent_stock' => qa_variable('QA stock en el padre', ['S' => 'parent', 'M' => 'parent'], 1),
        'replay' => qa_simple('QA reintento', 5),
        'wholesale' => qa_simple('QA mayorista', 30),
        'mixed_a' => qa_simple('QA mixto A', 5),
        'mixed_b' => qa_simple('QA mixto B', 1),
        'cross_a' => qa_simple('QA cruce A', 100),
        'cross_b' => qa_simple('QA cruce B', 100),
    ],
]);
