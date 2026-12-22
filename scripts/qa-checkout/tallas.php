<?php
// Prueba del índice de tallas (wordpress/rosapastell-size-index.php) en la copia
// aislada: wp eval-file. Crea productos SINTÉTICOS, consulta la ruta y los borra.
if (!class_exists('RP_Size_Index') || wp_get_environment_type() !== 'staging') { fwrite(STDERR, "Solo en la copia aislada, con el plugin instalado\n"); exit(1); }
// wp eval-file corre dentro de una función: sin esto las variables no son globales.
global $made, $fails, $child;
$made = []; $fails = 0;
function check($ok, $what) { global $fails; echo ($ok ? 'OK    ' : 'FALLA ') . $what . PHP_EOL; if (!$ok) { $fails++; } }

$tax = wc_attribute_taxonomy_id_by_name('pa_talla');
if (!$tax) { wc_create_attribute(['name' => 'Talla', 'slug' => 'pa_talla']); delete_transient('wc_attribute_taxonomies'); }
if (!taxonomy_exists('pa_talla')) { register_taxonomy('pa_talla', ['product'], ['hierarchical' => false]); }
foreach (['S', 'M', 'L', 'Única', '10'] as $name) { if (!term_exists($name, 'pa_talla')) { wp_insert_term($name, 'pa_talla'); } }
$parent = wp_insert_term('QA padre ' . uniqid(), 'product_cat')['term_id'];
$child = wp_insert_term('QA hija ' . uniqid(), 'product_cat', ['parent' => $parent])['term_id'];

function talla($name, $stocks, $status = 'publish', $off = []) {
    global $child, $made;
    $slugs = array_map('sanitize_title', array_keys($stocks));
    $a = new WC_Product_Attribute();
    $a->set_id(wc_attribute_taxonomy_id_by_name('pa_talla')); $a->set_name('pa_talla'); $a->set_visible(true); $a->set_variation(true);
    $a->set_options(array_map(fn($s) => get_term_by('slug', $s, 'pa_talla')->term_id, $slugs));
    $p = new WC_Product_Variable();
    $p->set_name($name); $p->set_status($status); $p->set_attributes([$a]); $p->set_category_ids([$child]);
    $made[] = $id = $p->save(); $vars = [];
    foreach ($stocks as $size => $stock) {
        $v = new WC_Product_Variation();
        $v->set_parent_id($id); $v->set_attributes(['pa_talla' => sanitize_title($size)]); $v->set_regular_price('50000');
        $v->set_status(in_array($size, $off, true) ? 'private' : 'publish'); $v->set_manage_stock(true); $v->set_stock_quantity($stock);
        $vars[$size] = $v->save();
    }
    WC_Product_Variable::sync($id);
    return [$id, $vars];
}
function index_get() {
    $r = rest_do_request(new WP_REST_Request('GET', '/wc/v3/rp-catalog/sizes'));
    $d = $r->get_data();
    return [$r->get_status(), $d, array_column($d['products'] ?? [], null, 'id')];
}

try {
    [$a, $va] = talla('QA tallas', ['S' => 2, 'M' => 0, 'Única' => 1, '10' => 3]);
    [$sold] = talla('QA agotada', ['M' => 0]);
    [$draft] = talla('QA borrador', ['M' => 5], 'draft');
    [$off] = talla('QA variación oculta', ['S' => 1, 'L' => 4], 'publish', ['L']);

    wp_set_current_user(0);
    check(in_array(index_get()[0], [401, 403], true), 'sin llave REST no responde');
    wp_set_current_user(get_user_by('login', 'qa-admin')->ID);
    [$status, $data, $by] = index_get();
    check($status === 200, 'con permiso responde 200');
    $got = $by[$a]['sizes'] ?? []; sort($got, SORT_STRING);
    check($got === ['10', 's', 'unica'], 'solo tallas con existencias (M agotada no sale)');
    check(!isset($by[$sold]), 'prenda agotada no sale');
    check(!isset($by[$draft]), 'borrador no sale');
    check(($by[$off]['sizes'] ?? null) === ['s'], 'variación oculta no cuenta');
    $cats = $by[$a]['categories']; sort($cats);
    check($cats === [$parent, $child], 'incluye la categoría y su categoría padre');
    check(in_array(['slug' => 'unica', 'name' => 'Única'], $data['sizes'], true), 'trae el nombre visible de la talla');
    check(in_array(['slug' => '10', 'name' => '10'], $data['sizes'], true), 'tallas numéricas como texto');

    wc_update_product_stock(wc_get_product($va['M']), 1, 'increase');
    check(in_array('m', index_get()[2][$a]['sizes'], true), 'al reponer M aparece de inmediato');
    wc_update_product_stock(wc_get_product($va['S']), 2, 'decrease');
    check(!in_array('s', index_get()[2][$a]['sizes'], true), 'al vender la última S desaparece de inmediato');

    global $wpdb; $real = $wpdb->prefix; $wpdb->suppress_errors(true); $wpdb->prefix = 'no_existe_';
    [$status] = index_get(); $wpdb->prefix = $real; $wpdb->suppress_errors(false);
    check($status === 503, 'un fallo de la base responde 503, no una lista vacía');
} finally {
    foreach ($made as $id) { wc_get_product($id)?->delete(true); }
    foreach ([$child, $parent] as $id) { wp_delete_term($id, 'product_cat'); }
}
exit($fails ? 1 : 0);
