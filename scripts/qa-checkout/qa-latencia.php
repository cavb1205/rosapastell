<?php
/**
 * Plugin Name: QA — demora dentro del candado
 * Description: SOLO para la copia aislada. Agrega, durante el descuento de stock
 * (dentro del candado de la guarda), QA_LOCK_BASE_S + QA_LOCK_PER_LINE_S × líneas
 * segundos, para reproducir un servidor más lento. Los valores van en qa.env
 * (fuera del repo); se calibran con los tiempos reales, que son privados.
 */
defined('ABSPATH') || exit;
add_action('woocommerce_reduce_order_stock', function ($order) {
    $base = (float) getenv('QA_LOCK_BASE_S');
    $per_line = (float) getenv('QA_LOCK_PER_LINE_S');
    $seconds = $base + $per_line * count($order->get_items());
    if ($seconds > 0) usleep((int) (min(60, $seconds) * 1e6));
});
