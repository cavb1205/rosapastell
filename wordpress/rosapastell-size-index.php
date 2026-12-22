<?php
/**
 * Plugin Name: Rosa Pastell — Índice de tallas disponibles
 * Description: Solo lectura. Qué tallas tiene en existencia cada prenda publicada, en una sola respuesta para el filtro del catálogo.
 * Version: 0.1.0
 * Requires PHP: 8.4
 *
 * GET /wp-json/wc/v3/rp-catalog/sizes (llave REST de WooCommerce)
 *
 * La API de productos solo informa las tallas que la prenda TUVO alguna vez y
 * el estado general; saber cuáles quedan exige leer cada variación (unos 30 s
 * para toda la tienda). Aquí son dos consultas sobre la tabla de inventario
 * que WooCommerce actualiza con cada venta. No se usa
 * wc_product_attributes_lookup porque se actualiza en diferido.
 */
defined('ABSPATH') || exit;

final class RP_Size_Index {
    public static function permission() {
        return wc_rest_check_post_permissions('product', 'read');
    }

    /** Variación publicada y con existencias, de una prenda publicada y a la venta. */
    private static function sizes_sql(string $prefix): string {
        return "SELECT DISTINCT p.ID AS id, a.meta_value AS size
            FROM {$prefix}wc_product_meta_lookup l
            JOIN {$prefix}posts v ON v.ID = l.product_id AND v.post_type = 'product_variation' AND v.post_status = 'publish'
            JOIN {$prefix}posts p ON p.ID = v.post_parent AND p.post_type = 'product' AND p.post_status = 'publish'
            JOIN {$prefix}wc_product_meta_lookup pl ON pl.product_id = p.ID AND pl.stock_status = 'instock'
            JOIN {$prefix}postmeta a ON a.post_id = v.ID AND a.meta_key = 'attribute_pa_talla' AND a.meta_value <> ''
            WHERE l.stock_status = 'instock'
            ORDER BY p.ID";
    }

    private static function categories_sql(string $prefix): string {
        return "SELECT tr.object_id AS id, tt.term_id AS category
            FROM {$prefix}wc_product_meta_lookup pl
            JOIN {$prefix}posts p ON p.ID = pl.product_id AND p.post_type = 'product' AND p.post_status = 'publish'
            JOIN {$prefix}term_relationships tr ON tr.object_id = p.ID
            JOIN {$prefix}term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id AND tt.taxonomy = 'product_cat'
            WHERE pl.stock_status = 'instock'";
    }

    public static function read() {
        global $wpdb;
        $sizes = $wpdb->get_results(self::sizes_sql($wpdb->prefix), ARRAY_A);
        $failed = !is_array($sizes) || $wpdb->last_error !== '';
        $categories = $failed ? [] : $wpdb->get_results(self::categories_sql($wpdb->prefix), ARRAY_A);
        // Un fallo nunca debe verse como "no hay existencias".
        if ($failed || !is_array($categories) || $wpdb->last_error !== '') {
            return new WP_Error('rp_size_index_unavailable', 'No se pudo leer el inventario por talla.', ['status' => 503]);
        }

        $products = [];
        $used = [];
        foreach ($sizes as $row) {
            $id = (int) $row['id'];
            $products[$id] ??= ['id' => $id, 'categories' => [], 'sizes' => []];
            $products[$id]['sizes'][] = (string) $row['size'];
            $used[(string) $row['size']] = true;
        }
        $parents = [];
        foreach ($categories as $row) {
            $id = (int) $row['id'];
            if (!isset($products[$id])) { continue; }
            $category = (int) $row['category'];
            // La API de productos incluye las subcategorías al pedir una categoría.
            $parents[$category] ??= array_map('intval', get_ancestors($category, 'product_cat', 'taxonomy'));
            foreach ([$category, ...$parents[$category]] as $term) { $products[$id]['categories'][$term] = $term; }
        }
        foreach ($products as &$product) { $product['categories'] = array_values($product['categories']); }
        unset($product);

        $names = [];
        $terms = $used ? get_terms(['taxonomy' => 'pa_talla', 'slug' => array_map('strval', array_keys($used)), 'hide_empty' => false]) : [];
        if (is_wp_error($terms)) {
            return new WP_Error('rp_size_index_unavailable', 'No se pudieron leer los nombres de las tallas.', ['status' => 503]);
        }
        foreach ($terms as $term) { $names[] = ['slug' => $term->slug, 'name' => $term->name]; }

        return rest_ensure_response(['sizes' => $names, 'products' => array_values($products)]);
    }
}

add_action('rest_api_init', function () {
    register_rest_route('wc/v3', '/rp-catalog/sizes', [
        'methods' => 'GET',
        'callback' => ['RP_Size_Index', 'read'],
        'permission_callback' => ['RP_Size_Index', 'permission'],
    ]);
}, 20);
