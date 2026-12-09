"""Genera la descripción SEO de un producto de WooCommerce solo con datos reales
del producto: nombre, línea (categoría), tela (short_description) y tallas/colores
(atributos). No inventa composición, medidas ni beneficios."""
import html
import re

SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"]

FABRIC_NOTES = [
    ("piel de durazno", "La piel de durazno es una tela suave al tacto, liviana y agradable para dormir."),
    ("rib", "El rib es un tejido acanalado y elástico que se adapta al cuerpo."),
    ("satén", "El satén tiene un acabado brillante y una caída suave."),
    ("galleta", "La tela galleta tiene una textura en relieve característica."),
    ("suplex", "El suplex es una tela elástica que se ajusta al cuerpo y acompaña el movimiento."),
]


def text(value):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(value or ""))).strip()


def fabric(short_description):
    """'Pijama Toda En Piel De Durazno' -> 'toda en piel de durazno'."""
    t = text(short_description)
    t = re.sub(r"^talla única\s+", "", t, flags=re.I)
    t = re.sub(r"^(pijama|levantadora)\s+", "", t, flags=re.I).strip()
    t = re.sub(r"\bri$", "rib", t, flags=re.I)
    if not t or len(t) > 70:  # textos largos (deportivo) son descripciones, no telas
        return ""
    t = t.lower().replace("saten", "satén").replace("pie16000l", "piel")
    t = re.sub(r"\bblusa (piel|en encaje)", lambda m: "blusa en " + m.group(1) if m.group(1) == "piel" else m.group(0), t)
    if not re.search(r"durazno|rib|satén|galleta|seda|algodón|polilicra|acanalad|franela|peluche|tejido", t):
        return ""
    return t


def is_size(option):
    o = option.strip().upper()
    return o in SIZE_ORDER or o in ("ÚNICA", "UNICA") or o.isdigit()


def join_es(items):
    items = list(items)
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " y " + items[-1]


def sizes_line(options):
    opts = [o.strip() for o in options if o.strip()]
    if any(o.upper() in ("ÚNICA", "UNICA") for o in opts) and len(opts) == 1:
        return "Talla única"
    def key(o):
        u = o.upper()
        if u.isdigit():
            return (1, int(u))
        return (0, SIZE_ORDER.index(u)) if u in SIZE_ORDER else (2, 0)
    opts = sorted(dict.fromkeys(opts), key=key)
    return ("Tallas" if len(opts) > 1 else "Talla") + ": " + join_es(opts)


NO_FABRIC_LINE = {"deportivo-wiktoria", "scrunchies"}


def build(product, category, exchange=True):
    name = html.escape(text(product["name"]))
    cat_name = html.escape(text(category["name"]))
    short = text(product.get("short_description"))
    fab = "" if category["slug"] in NO_FABRIC_LINE else fabric(product.get("short_description"))

    intro = (f'<p><strong>{name}</strong> es parte de la línea '
             f'<a href="/categorias/{category["slug"]}">{cat_name}</a> de Rosa Pastell.')
    notes = [n for k, n in FABRIC_NOTES if fab and re.search(rf"\b{k}\b", fab)]
    if not fab and short and len(short) > 25:
        intro += " " + html.escape(short.rstrip(".")) + "."
    if notes:
        intro += " " + " ".join(notes)
    intro += "</p>"

    items = []
    if fab:
        items.append(f"<li><strong>Tela:</strong> {html.escape(fab)}</li>")
    for attr in product.get("attributes", []):
        opts = [o for o in attr.get("options", []) if o.strip()]
        if not opts:
            continue
        label = attr.get("name", "").strip().lower()
        if label == "talla" and all(is_size(o) for o in opts):
            line = sizes_line(opts)
            items.append(f"<li><strong>{line.split(':')[0]}:</strong>{line.split(':', 1)[1] if ':' in line else ''}</li>"
                         if ":" in line else f"<li><strong>{line}</strong></li>")
        elif label == "color":
            items.append(f"<li><strong>Colores:</strong> {html.escape(join_es(opts))}</li>")
        else:
            items.append(f"<li><strong>Diseños disponibles:</strong> {html.escape(join_es(opts))}</li>")
    body = intro + (f"<ul>{''.join(items)}</ul>" if items else "")

    outro = "<p>Hacemos envíos a toda Colombia."
    if exchange:
        outro += (" Puedes pedir el cambio por talla o color dentro de los 5 días"
                  " hábiles siguientes a recibir tu pedido, con la prenda sin uso y con sus etiquetas."
                  ' Consulta la <a href="/politica-de-devoluciones">política de cambios</a>.')
    outro += "</p>"
    return body + outro
