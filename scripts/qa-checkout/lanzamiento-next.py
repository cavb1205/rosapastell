#!/usr/bin/env python3
"""Lanzamiento simulado de punta a punta: clientes -> Next local (/api/orders)
-> copia AISLADA de WordPress. Imita al checkout: misma clave y reintento ante
503 o caída de conexión (hasta 5, con 3–6 s). Solo datos sintéticos.

Requiere Next local en :3100 apuntado a 127.0.0.1:8089 (ver README.md).
Uso: QA_DIR=... python3 -I lanzamiento-next.py [mayoristas] [lineas] [minoristas]
"""
import base64, json, os, random, sys, threading, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor

NEXT = "http://localhost:3100"
WP = "http://127.0.0.1:8089/wp-json/wc/v3"
QA_DIR = os.environ["QA_DIR"]
SEED = json.load(open(os.path.join(QA_DIR, "qa-seed.json")))
LINES = json.load(open(os.path.join(QA_DIR, "qa-lanzamiento.json")))
AUTH = "Basic " + base64.b64encode(f"{SEED['ck']}:{SEED['cs']}".encode()).decode()
args = [int(a) for a in sys.argv[1:4]]
wholesale, lines_per, retail = (args + [6, 34, 6][len(args):])


def http(url, method="GET", body=None, headers=None, timeout=180):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"null")
        except ValueError: return e.code, None


# Seguridad: Next debe estar leyendo la copia, no producción.
status, data = http(f"{NEXT}/api/stock/{SEED['products']['last_unit']}")
assert status == 200 and data and data.get("id") == SEED["products"]["last_unit"], "Next no apunta a la copia aislada"


def payload(lines, n):
    b = {"first_name": "QA", "last_name": "Lanzamiento", "email": f"qa-n{n}@example.invalid", "phone": "3000000000",
         "address_1": "Calle QA 1", "city": "Ibague", "state": "TOL", "country": "CO"}
    return {"payment_method": "whatsapp", "payment_method_title": "Transferencia / WhatsApp", "set_paid": False, "status": "on-hold",
            "billing": b, "shipping": {k: v for k, v in b.items() if k != "email"},
            "line_items": [{"product_id": p, "variation_id": v, "quantity": q} for p, v, q in lines]}


def stock_total():
    total = 0
    for parent in sorted({p for p, _ in LINES}):
        _, d = http(f"{WP}/products/{parent}/variations?per_page=100&_fields=stock_quantity", headers={"Authorization": AUTH})
        total += sum(v["stock_quantity"] for v in d)
    return total


rng = random.Random(11)
jobs = [("mayorista", payload([(p, v, rng.randint(1, 3)) for p, v in rng.sample(LINES, lines_per)], i)) for i in range(wholesale)]
jobs += [("minorista", payload([(*rng.choice(LINES), 1)], 100 + i)) for i in range(retail)]
rng.shuffle(jobs)
before = stock_total()
barrier = threading.Barrier(len(jobs) + 1)
done = threading.Event()


def client(i_job):
    i, (kind, body) = i_job
    key = str(uuid.uuid4())
    headers = {"Content-Type": "application/json", "Idempotency-Key": key, "X-Forwarded-For": f"10.0.0.{i + 1}"}
    barrier.wait()
    t, tries = time.monotonic(), 0
    while True:
        tries += 1
        try:
            s, d = http(f"{NEXT}/api/orders", "POST", body, headers)
        except Exception:
            s, d = 599, None
        if s not in (503, 599) or tries > 5:
            return kind, body, s, d, time.monotonic() - t, tries
        time.sleep(random.uniform(3, 6))


reads = []
def reader():
    barrier.wait()
    while not done.is_set():
        t = time.monotonic()
        http(f"{WP}/products/{LINES[0][0]}/variations?per_page=100&_fields=id,stock_quantity", headers={"Authorization": AUTH}, timeout=60)
        reads.append(time.monotonic() - t)
        time.sleep(1)

rt = threading.Thread(target=reader); rt.start()
t0 = time.monotonic()
with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
    results = list(pool.map(client, enumerate(jobs)))
done.set(); rt.join()

print(f"De punta a punta (Next → WP): {wholesale} mayoristas de {lines_per} líneas + {retail} minoristas, a la vez")
ok_units = 0
for kind in ("mayorista", "minorista"):
    rs = [r for r in results if r[0] == kind]
    if not rs: continue
    codes = {}
    for _, _, s, d, _, _ in rs:
        codes[s] = codes.get(s, 0) + 1
    times = sorted(r[4] for r in rs); tries = max(r[5] for r in rs)
    print(f"  {kind}s: {codes} · espera mín {times[0]:.0f} s, máx {times[-1]:.0f} s · intentos máx {tries}")
for _, body, s, *_ in results:
    if s == 201: ok_units += sum(li["quantity"] for li in body["line_items"])
after = stock_total()
print(f"  lectura de stock durante el pico: máx {max(reads):.1f} s ({len(reads)} lecturas)")
print(f"  duración {time.monotonic() - t0:.0f} s · stock {before} → {after} · aceptadas {ok_units}")
print("  inventario cuadra" if before - after == ok_units else "  ¡NO CUADRA!")
sys.exit(0 if all(r[2] == 201 for r in results) and before - after == ok_units else 1)
