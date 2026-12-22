<?php
// Colección SINTÉTICA de lanzamiento: 10 pijamas × 4 tallas, 200 unidades por talla.
$out = [];
for ($i = 1; $i <= 10; $i++) {
    $attr = new WC_Product_Attribute();
    $attr->set_name('Talla'); $attr->set_options(['S', 'M', 'L', 'XL']); $attr->set_visible(true); $attr->set_variation(true);
    $p = new WC_Product_Variable();
    $p->set_name("QA Lanzamiento $i"); $p->set_status('publish'); $p->set_attributes([$attr]);
    $id = $p->save();
    foreach (['S', 'M', 'L', 'XL'] as $size) {
        $v = new WC_Product_Variation();
        $v->set_parent_id($id); $v->set_attributes(['talla' => $size]); $v->set_regular_price('45000'); $v->set_status('publish');
        $v->set_manage_stock(true); $v->set_stock_quantity(200); $v->set_backorders('no');
        $out[] = [$id, $v->save()];
    }
    WC_Product_Variable::sync($id);
}
echo wp_json_encode($out);
