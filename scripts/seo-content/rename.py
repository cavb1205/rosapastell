"""Corrige nombres y textos cortos de productos de WooCommerce desde un JSON {id: {campo: valor}}.

Uso: python3 rename.py <env-file> <out-dir> <cambios.json> [--dry-run]
     python3 rename.py <env-file> <out-dir> --rollback
Guarda en <out-dir>/renames-log.jsonl el valor previo de cada campo para poder revertir.
Solo se permiten los campos name y short_description.
"""
import base64, json, os, ssl, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from product_description import text

env_file, out_dir = sys.argv[1:3]
env = {k: v.strip().strip("'\"") for k, v in (l.strip().split("=", 1) for l in open(env_file) if "=" in l)}
ctx = ssl.create_default_context(cafile="/etc/ssl/cert.pem")
auth = base64.b64encode(f"{env['WOOCOMMERCE_CONSUMER_KEY']}:{env['WOOCOMMERCE_CONSUMER_SECRET']}".encode()).decode()
base = env["WOOCOMMERCE_URL"].rstrip("/") + "/wp-json/wc/v3/products/"
log_path = os.path.join(out_dir, "renames-log.jsonl")
FIELDS = {"name", "short_description"}


def call(method, pid, body=None):
    req = urllib.request.Request(base + str(pid), method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/json",
                                          "User-Agent": "RosaContent"})
    with urllib.request.urlopen(req, context=ctx, timeout=120) as r:
        return json.load(r)


if sys.argv[3] == "--rollback":
    rows = [json.loads(l) for l in open(log_path)]
    for row in reversed([r for r in rows if not r["dry"]]):
        call("PUT", row["id"], row["before"]); time.sleep(0.3)
    print("revertidos:", len([r for r in rows if not r["dry"]]))
    sys.exit()

changes = json.load(open(sys.argv[3]))
dry = "--dry-run" in sys.argv
os.makedirs(out_dir, exist_ok=True)
log = open(log_path, "a")
for pid, new in changes.items():
    assert set(new) <= FIELDS, new
    cur = call("GET", pid)
    before = {k: cur[k] for k in new}
    diff = {k: v for k, v in new.items() if text(cur[k]) != text(v)}
    if not diff:
        print("ya aplicado:", pid); continue
    print(pid, before, "->", diff)
    if not dry:
        res = call("PUT", pid, diff)
        assert all(text(res[k]) == text(v) for k, v in diff.items()), pid
        time.sleep(0.3)
    log.write(json.dumps({"id": int(pid), "before": {k: before[k] for k in diff}, "dry": dry}, ensure_ascii=False) + "\n")
    log.flush()
