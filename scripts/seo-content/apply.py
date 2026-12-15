"""Aplica textos SEO a categorías y productos de WooCommerce (REST v3).

Uso: python3 apply.py <env-file> <out-dir> categories|products [--dry-run]
- Solo reemplaza descripciones vacías o que repiten el nombre (sin contenido real).
- Guarda en <out-dir> la descripción previa de cada elemento para poder revertir.
"""
import base64, json, os, re, ssl, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from product_description import build, christmas_family, text

env_file, out_dir, what = sys.argv[1:4]
dry = "--dry-run" in sys.argv
env = {k: v.strip().strip("'\"") for k, v in (l.strip().split("=", 1) for l in open(env_file) if "=" in l)}
ctx = ssl.create_default_context(cafile="/etc/ssl/cert.pem")
auth = base64.b64encode(f"{env['WOOCOMMERCE_CONSUMER_KEY']}:{env['WOOCOMMERCE_CONSUMER_SECRET']}".encode()).decode()
base = env["WOOCOMMERCE_URL"].rstrip("/") + "/wp-json/wc/v3/"
os.makedirs(out_dir, exist_ok=True)


def call(method, path, body=None, **q):
    url = base + path + ("?" + urllib.parse.urlencode(q) if q else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Basic " + auth, "Content-Type": "application/json", "User-Agent": "RosaContent"})
    with urllib.request.urlopen(req, context=ctx, timeout=120) as r:
        return json.load(r), r.headers


def placeholder(desc, name):
    t = text(desc)
    return len(t) <= len(text(name)) + 25


log = open(os.path.join(out_dir, f"{what}-log.jsonl"), "a")
done = skipped = 0
if what == "categories":
    texts = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "category-texts.json")))
    cats, _ = call("GET", "products/categories", per_page=100, _fields="id,slug,name,description")
    for c in cats:
        new = texts.get(c["slug"])
        if not new:
            continue
        if text(c["description"]).replace(" ", "") == text(new).replace(" ", ""):
            print("ya aplicado:", c["slug"]); continue
        if not placeholder(c["description"], c["name"]) and "--force=" + c["slug"] not in sys.argv:
            skipped += 1; print("salta (ya tiene texto):", c["slug"]); continue
        if not dry:
            res, _ = call("PUT", f"products/categories/{c['id']}", {"description": new})
            assert text(res["description"]) == text(new), c["slug"]
        log.write(json.dumps({"id": c["id"], "slug": c["slug"], "before": c["description"], "dry": dry}, ensure_ascii=False) + "\n")
        done += 1
else:
    page, products = 1, []
    while True:
        d, h = call("GET", "products", per_page=100, page=page, status="publish", stock_status="instock",
                    _fields="id,name,slug,description,short_description,categories,attributes,on_sale")
        products += d
        if page >= int(h["X-WP-TotalPages"]): break
        page += 1
    limit = next((int(a.split("=")[1]) for a in sys.argv if a.startswith("--limit=")), None)
    # --regenerate=<slug-categoría>: rehace también las descripciones que generó este
    # mismo script (p. ej. tras renombrar productos); nunca toca textos escritos a mano.
    regen = {a.split("=", 1)[1] for a in sys.argv if a.startswith("--regenerate=")}
    for p in products[:limit]:
        cat = p["categories"][0] if p["categories"] else None
        ours = cat and cat["slug"] in regen and "es parte de la línea" in p["description"]
        if not cat or not (placeholder(p["description"], p["name"]) or ours):
            skipped += 1; continue
        extra = christmas_family(p, products) if cat["slug"] == "pijama-navidad" else ""
        new = build(p, cat, exchange=not p["on_sale"] and cat["slug"] != "scrunchies", extra=extra)
        if text(new) == text(p["description"]):
            skipped += 1; continue
        if not dry:
            for attempt in range(3):
                try:
                    res, _ = call("PUT", f"products/{p['id']}", {"description": new}, _fields="id,description")
                    break
                except Exception as e:  # reintento corto ante 429/5xx transitorios
                    if attempt == 2: raise
                    time.sleep(5 * (attempt + 1))
            time.sleep(0.3)
        log.write(json.dumps({"id": p["id"], "slug": p["slug"], "before": p["description"], "dry": dry}, ensure_ascii=False) + "\n")
        log.flush(); done += 1
        if done % 50 == 0: print("productos:", done, flush=True)
print(f"{what}: actualizados={done} saltados={skipped} dry={dry}")
