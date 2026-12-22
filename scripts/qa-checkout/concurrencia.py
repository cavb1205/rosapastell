#!/usr/bin/env python3
"""Prueba de concurrencia de RP_Stock_Guard contra la copia AISLADA (127.0.0.1).

Solo datos sintéticos de seed.php. Nunca apuntar a producción: la URL está fija.
Uso: QA_DIR=~/Documents/dev/rosapastell-qa python3 -I concurrencia.py
"""
import base64
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor

BASE = "http://127.0.0.1:8089/wp-json/wc/v3"  # fija a propósito: nunca producción
QA_DIR = os.environ["QA_DIR"]
SEED = json.load(open(os.path.join(QA_DIR, "qa-seed.json")))
AUTH = "Basic " + base64.b64encode(f"{SEED['ck']}:{SEED['cs']}".encode()).decode()
P = SEED["products"]
failures = []


def call(method, path, body=None, key=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Authorization", AUTH)
    req.add_header("Content-Type", "application/json")
    if key:
        req.add_header("X-RP-Checkout-Key", key)
    start = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, json.loads(res.read() or b"null"), time.monotonic() - start
    except urllib.error.HTTPError as e:
        try:
            data = json.loads(e.read() or b"null")
        except ValueError:
            data = None
        return e.code, data, time.monotonic() - start


def order(lines, n=0):
    billing = {"first_name": "QA", "last_name": "Sintetico", "email": f"qa{n}@example.invalid", "phone": "3000000000",
               "address_1": "Calle QA 1", "city": "Ibague", "state": "TOL", "country": "CO"}
    return {"payment_method": "whatsapp", "payment_method_title": "Transferencia / WhatsApp", "set_paid": False,
            "billing": billing, "shipping": {k: v for k, v in billing.items() if k not in ("email", "phone")},
            "line_items": [{"product_id": p, "variation_id": v, "quantity": q} for p, v, q in lines]}


def stock(product_id, variation_id=0):
    path = f"/products/{product_id}/variations/{variation_id}" if variation_id else f"/products/{product_id}"
    status, data, _ = call("GET", path + "?_fields=stock_quantity")
    assert status == 200, (status, data)
    return data["stock_quantity"]


def burst(payloads_keys):
    """Dispara todos los pedidos a la vez (barrera) y devuelve (status, data, segundos)."""
    barrier = threading.Barrier(len(payloads_keys))

    def run(args):
        payload, key = args
        barrier.wait()
        return call("POST", "/rp-checkout/orders", payload, key)

    with ThreadPoolExecutor(max_workers=len(payloads_keys)) as pool:
        return list(pool.map(run, payloads_keys))


def check(name, condition, detail=""):
    print(("  OK   " if condition else "  FALLA ") + name + (f" — {detail}" if detail else ""))
    if not condition:
        failures.append(name)


def summary(results):
    codes = {}
    for status, data, _ in results:
        code = f"{status}:{(data or {}).get('code', 'pedido') if isinstance(data, dict) else '?'}"
        codes[code] = codes.get(code, 0) + 1
    slowest = max(r[2] for r in results)
    return codes, slowest


def last_unit(title, lines, stocks, n=20):
    print(f"\n{title} ({n} pedidos simultáneos)")
    results = burst([(order(lines, i), str(uuid.uuid4())) for i in range(n)])
    codes, slowest = summary(results)
    created = [r for r in results if r[0] == 201]
    check("exactamente 1 pedido aceptado", len(created) == 1, f"{codes}, el más lento {slowest:.1f} s")
    check("los rechazos son por stock (409), no errores", all(r[0] == 409 and r[1].get("code") == "rp_insufficient_stock" for r in results if r[0] != 201))
    check("el pedido aceptado queda en espera (on-hold)", all(r[1].get("status") == "on-hold" for r in created))
    for (pid, vid), expected in stocks.items():
        got = stock(pid, vid)
        check(f"stock final de {pid}/{vid} = {expected}", got == expected, f"quedó {got}")
    return created


print("Copia aislada:", BASE)

last_unit("1. Producto simple, última unidad", [(P["last_unit"], 0, 1)], {(P["last_unit"], 0): 0})
v = P["variable_last"]
last_unit("2. Variación, última talla", [(v["id"], v["variations"]["S"], 1)], {(v["id"], v["variations"]["S"]): 0})

ps = P["parent_stock"]
print("\n3. Stock compartido en el padre: tallas distintas compiten por 1 unidad (20 simultáneos)")
results = burst([(order([(ps["id"], ps["variations"]["S" if i % 2 else "M"], 1)], i), str(uuid.uuid4())) for i in range(20)])
codes, slowest = summary(results)
check("exactamente 1 pedido aceptado", sum(r[0] == 201 for r in results) == 1, f"{codes}, el más lento {slowest:.1f} s")
check("stock del padre = 0", stock(ps["id"]) == 0, f"quedó {stock(ps['id'])}")

print("\n4. Reintento con la MISMA clave (5 simultáneos, como un cliente que recarga)")
key = str(uuid.uuid4())
payload = order([(P["replay"], 0, 1)], 99)
results = burst([(payload, key)] * 5)
ids = {r[1].get("id") for r in results if r[0] == 201}
check("todos responden 201 con el mismo pedido", all(r[0] == 201 for r in results) and len(ids) == 1, f"{summary(results)[0]}, ids {ids}")
check("solo uno es nuevo, el resto recuperado", sum(bool(r[1].get("rp_checkout_replayed")) for r in results) == 4)
check("el stock se descontó una sola vez (5 → 4)", stock(P["replay"]) == 4, f"quedó {stock(P['replay'])}")
order_id = ids.pop() if ids else None

print("\n5. Misma clave con otro carrito")
status, data, _ = call("POST", "/rp-checkout/orders", order([(P["replay"], 0, 2)], 99), key)
check("se rechaza con 409 rp_checkout_conflict", status == 409 and data.get("code") == "rp_checkout_conflict", f"{status} {data and data.get('code')}")
check("no se descontó nada más", stock(P["replay"]) == 4)

print("\n6. Clave de un pedido cancelado")
status, data, _ = call("PUT", f"/orders/{order_id}", {"status": "cancelled"})
check("cancelar el pedido devuelve las unidades (4 → 5)", status == 200 and stock(P["replay"]) == 5, f"{status}, stock {stock(P['replay'])}")
status, data, _ = call("POST", "/rp-checkout/orders", payload, key)
check("reintentar con esa clave da 409 (no revive ni duplica)", status == 409 and data.get("code") == "rp_checkout_conflict", f"{status} {data and data.get('code')}")
check("el stock sigue en 5", stock(P["replay"]) == 5)

print("\n7. Mayorista: pide 40 con 30 disponibles, luego 30")
status, data, _ = call("POST", "/rp-checkout/orders", order([(P["wholesale"], 0, 40)], 7), str(uuid.uuid4()))
check("40 se rechaza por stock", status == 409 and data.get("code") == "rp_insufficient_stock", f"{status} {data and data.get('code')}")
status, data, _ = call("POST", "/rp-checkout/orders", order([(P["wholesale"], 0, 30)], 7), str(uuid.uuid4()))
check("30 se acepta", status == 201, f"{status}")
check("stock final 0", stock(P["wholesale"]) == 0)

print("\n8. Carrito mixto: 10 pedidos con A (hay 5) y B (hay 1)")
results = burst([(order([(P["mixed_a"], 0, 1), (P["mixed_b"], 0, 1)], i), str(uuid.uuid4())) for i in range(10)])
check("solo 1 pedido completo", sum(r[0] == 201 for r in results) == 1, str(summary(results)[0]))
check("A no se descuenta en los pedidos rechazados (5 → 4)", stock(P["mixed_a"]) == 4, f"quedó {stock(P['mixed_a'])}")
check("B = 0", stock(P["mixed_b"]) == 0)

print("\n9. Orden cruzado sin bloqueo mutuo: 30 pedidos A+B y B+A (hay 100 de cada uno)")
results = burst([(order([(P["cross_a"], 0, 1), (P["cross_b"], 0, 1)] if i % 2 else [(P["cross_b"], 0, 1), (P["cross_a"], 0, 1)], i), str(uuid.uuid4())) for i in range(30)])
codes, slowest = summary(results)
check("los 30 se aceptan, sin 503 por candado", all(r[0] == 201 for r in results), f"{codes}, el más lento {slowest:.1f} s")
check("A = 70 y B = 70", stock(P["cross_a"]) == 70 and stock(P["cross_b"]) == 70, f"A {stock(P['cross_a'])}, B {stock(P['cross_b'])}")

print("\n10. Sin pedidos huérfanos")
status, data, _ = call("GET", "/orders?status=pending&per_page=100&_fields=id")
check("no quedan pedidos pendientes reteniendo stock", status == 200 and len(data) == 0, f"{len(data or [])} pendientes")

print("\nResultado:", "TODO OK" if not failures else f"{len(failures)} FALLAS: {failures}")
sys.exit(1 if failures else 0)
