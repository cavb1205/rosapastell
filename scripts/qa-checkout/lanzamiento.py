#!/usr/bin/env python3
"""Simula un lanzamiento contra la copia AISLADA: pedidos mayoristas grandes y
minoristas, todos a la vez, sobre la misma colección. Solo datos sintéticos.

Uso: QA_DIR=... python3 -I lanzamiento.py [mayoristas] [lineas] [minoristas]
Para reproducir un servidor más lento: QA_LATENCY=1 ./setup.sh (valores en qa.env).
"""
import base64, json, os, random, sys, threading, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor

BASE = "http://127.0.0.1:8089/wp-json/wc/v3"  # fija: nunca producción
QA_DIR = os.environ["QA_DIR"]
SEED = json.load(open(os.path.join(QA_DIR, "qa-seed.json")))
LINES = json.load(open(os.path.join(QA_DIR, "qa-lanzamiento.json")))
AUTH = "Basic " + base64.b64encode(f"{SEED['ck']}:{SEED['cs']}".encode()).decode()
args = [a for a in sys.argv[1:] if not a.startswith("--")]
wholesale, lines_per, retail = (int(a) for a in (args[:3] + ["6", "34", "6"][len(args[:3]):]))
# --reintentos=N imita al checkout: ante un 503 reintenta con la MISMA clave tras 3–6 s.
RETRIES = next((int(a.split("=")[1]) for a in sys.argv[1:] if a.startswith("--reintentos=")), 0)


def call(method, path, body=None, key=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Authorization", AUTH); req.add_header("Content-Type", "application/json")
    if key: req.add_header("X-RP-Checkout-Key", key)
    t = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read() or b"null"), time.monotonic() - t
    except urllib.error.HTTPError as e:
        try: data = json.loads(e.read() or b"null")
        except ValueError: data = None
        return e.code, data, time.monotonic() - t


def order(lines, n):
    b = {"first_name": "QA", "last_name": "Lanzamiento", "email": f"qa-l{n}@example.invalid", "phone": "3000000000",
         "address_1": "Calle QA 1", "city": "Ibague", "state": "TOL", "country": "CO"}
    return {"payment_method": "whatsapp", "payment_method_title": "Transferencia / WhatsApp", "set_paid": False, "billing": b,
            "shipping": {k: v for k, v in b.items() if k not in ("email", "phone")},
            "line_items": [{"product_id": p, "variation_id": v, "quantity": q} for p, v, q in lines]}


def stock_total():
    total = 0
    for parent in sorted({p for p, _ in LINES}):
        s, data, _ = call("GET", f"/products/{parent}/variations?per_page=100&_fields=stock_quantity")
        total += sum(v["stock_quantity"] for v in data)
    return total


rng = random.Random(7)
jobs = []
for i in range(wholesale):
    picked = rng.sample(LINES, min(lines_per, len(LINES)))
    jobs.append(("mayorista", order([(p, v, rng.randint(1, 3)) for p, v in picked], i)))
for i in range(retail):
    p, v = rng.choice(LINES)
    jobs.append(("minorista", order([(p, v, 1)], 100 + i)))
rng.shuffle(jobs)

before = stock_total()
barrier = threading.Barrier(len(jobs))
def run(job):
    kind, payload = job
    key = str(uuid.uuid4())
    barrier.wait()
    t = time.monotonic()
    for attempt in range(RETRIES + 1):
        s, d, _ = call("POST", "/rp-checkout/orders", payload, key)
        if s != 503 or attempt == RETRIES:
            break
        time.sleep(random.uniform(3, 6))
    return kind, payload, (s, d, time.monotonic() - t)

t0 = time.monotonic()
with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
    results = list(pool.map(run, jobs))
elapsed = time.monotonic() - t0

ok_units = 0
print(f"Lanzamiento simulado: {wholesale} mayoristas de {lines_per} líneas + {retail} minoristas, a la vez · reintentos {RETRIES}")
for kind in ("mayorista", "minorista"):
    rs = [r for r in results if r[0] == kind]
    codes = {}
    for _, payload, (s, d, t) in rs:
        c = f"{s} {(d or {}).get('code', 'pedido') if isinstance(d, dict) else '?'}"
        codes[c] = codes.get(c, 0) + 1
    times = sorted(t for *_, (s, d, t) in rs)
    if times:
        print(f"  {kind}s: {codes} · tiempo mín {times[0]:.1f} s, máx {times[-1]:.1f} s")
for _, payload, (s, d, t) in results:
    if s == 201: ok_units += sum(li["quantity"] for li in payload["line_items"])
after = stock_total()
print(f"  duración total {elapsed:.1f} s · unidades aceptadas {ok_units} · stock {before} → {after}")
print("  inventario cuadra" if before - after == ok_units else f"  ¡NO CUADRA! descontado {before - after} ≠ aceptado {ok_units}")
failed = sum(1 for *_, (s, d, t) in results if s != 201)
sys.exit(1 if failed or before - after != ok_units else 0)
