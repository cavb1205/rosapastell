"""Revierte apply.py con su log: python3 rollback.py <env-file> <log.jsonl> categories|products"""
import base64, json, ssl, sys, time, urllib.request

env_file, log_file, what = sys.argv[1:4]
env = {k: v.strip().strip("'\"") for k, v in (l.strip().split("=", 1) for l in open(env_file) if "=" in l)}
ctx = ssl.create_default_context(cafile="/etc/ssl/cert.pem")
auth = base64.b64encode(f"{env['WOOCOMMERCE_CONSUMER_KEY']}:{env['WOOCOMMERCE_CONSUMER_SECRET']}".encode()).decode()
base = env["WOOCOMMERCE_URL"].rstrip("/") + "/wp-json/wc/v3/"
path = "products/categories/{}" if what == "categories" else "products/{}"
n = 0
for line in open(log_file):
    row = json.loads(line)
    if row.get("dry"):
        continue
    req = urllib.request.Request(base + path.format(row["id"]), method="PUT",
                                 data=json.dumps({"description": row["before"]}).encode(),
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/json"})
    urllib.request.urlopen(req, context=ctx, timeout=120).read()
    n += 1
    time.sleep(0.3)
print("revertidos:", n)
