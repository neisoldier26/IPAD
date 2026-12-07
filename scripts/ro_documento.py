"""Convierte en documento de la app (data/docs/<id>.json) una norma publicada en el Registro Oficial.

Las ediciones del Registro Oficial no cambian: cada norma se procesa una sola vez. La vigencia
(reformas, derogatorias) la vigila el robot con el patrón «alertaReforma» de data/fuentes.json.

Uso (requiere poppler-utils; para ediciones escaneadas, además tesseract-ocr con idioma español):
    python3 scripts/ro_documento.py config.json

config.json:
    {"pdf": "edicion.pdf", "paginas": [4, 40], "modo": "texto" | "ocr", "salida": "data/docs/x.json",
     "id": "x", "titulo": "...", "instrumento": "...", "fecha": "AAAA-MM-DD", "fuente": "<url del PDF>",
     "inicio": "texto que marca el inicio (opcional)", "fin": "texto que marca el final (opcional)",
     "ocr_cache": "carpeta con el texto ya reconocido por página (opcional)"}
"""
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

_ORD1 = r"PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|S[ÉE]PTIMA|OCTAVA|NOVENA"
ORD = rf"((?:D[ÉE]CIMA|VIG[ÉE]SIMA|TRIG[ÉE]SIMA)(?:\s*(?:{_ORD1}))?|{_ORD1}|[ÚU]NICA)"
ABREV = {"GENERAL": "DG", "GENERALES": "DG", "TRANSITORIA": "DT", "TRANSITORIAS": "DT", "DEROGATORIA": "DD",
         "DEROGATORIAS": "DD", "FINAL": "DF", "FINALES": "DF", "REFORMATORIA": "DR", "REFORMATORIAS": "DR"}
DIAS = r"(Lunes|Martes|Mi[ée]rcoles|Jueves|Viernes|S[áa]bado|Domingo)"
RUIDO = [
    r"Documento firmado electr[óo]nicamente", r"^\d{1,3}(\s*/\s*\d{1,3})?$", rf"^{DIAS}\s+\d{{1,2}}\s+de\s+\w+\s+de\s+\d{{4}}$",
    r"(Suplemento|Registro Oficial|Edici[óo]n (Especial|Constitucional|Jur[íi]dica))\s+N[º°o]?\.?\s*\d+\s*-\s*Registro Oficial",
    r"^Registro Oficial\s*-\s*\S+.*N[º°o]\.?\s*\d+$", r"^Registro Oficial N[º°o]\.?\s*\d+$", r"^www\.registroficial\.gob\.ec",
    r"^Firmado electr[óo]nicamente por",
    # cabeceras de página reconocidas por OCR (N?, N*, N” en lugar de Nº; guiones largos)
    rf"^(?=.{{0,130}}$)(\d{{1,3}}\s*[—–-]\s*)?(.*Registro Oficial.*{DIAS}\s+\d{{1,2}}\s+de\s+\w+\s+de\s+\d{{4}}|{DIAS}\s+\d{{1,2}}\s+de\s+\w+\s+de\s+\d{{4}}.*Registro Oficial)(\s*[—–-]\s*\d{{1,3}})?\s*$",
    rf"^(?=.{{0,80}}$)\d{{1,3}}\s*[—–-]\s*{DIAS}\s+\d{{1,2}}\s+de\s+\w+\s+de\s+\d{{4}}$", r"ZZZ\S*JREHF|\(FXDGRU|7HOpIRQR|4XLWR|,QIUDHVWUXFWXUD|7HFQRORJtD|7UDQVSRUWH|/HyQ 0HUD|2UHOODQD",
]
RUIDO_RE = [re.compile(p, re.I) for p in RUIDO]


def paginas_texto(pdf: str, ini: int, fin: int) -> list[str]:
    """Texto con la disposición de la página: conserva las filas de las tablas. Las celdas
    (separadas por varios espacios) se unen con « | » y cada fila queda como un párrafo."""
    salida = []
    for p in range(ini, fin + 1):
        r = subprocess.run(["pdftotext", "-layout", "-f", str(p), "-l", str(p), pdf, "-"], capture_output=True, text=True, check=True)
        lineas = []
        for l in r.stdout.splitlines():
            t = re.sub(r"[\x00-\x08\x0b-\x1f]", "", l).strip()
            if re.search(r"\S\s{3,}\S", t):
                t = "⟦" + re.sub(r"\s{3,}", " | ", t) + "⟧"
            lineas.append(t)
        salida.append("\n".join(lineas))
    return salida


def paginas_ocr(pdf: str, ini: int, fin: int, cache: str | None) -> list[str]:
    salida = []
    with tempfile.TemporaryDirectory() as tmp:
        for p in range(ini, fin + 1):
            previo = Path(cache) / f"p-{p:02d}.txt" if cache else None
            if previo and not previo.exists():
                previo = next(iter(Path(cache).glob(f"p-*{p}.txt")), None) if cache else None
                if previo and int(re.sub(r"\D", "", previo.stem)) != p:
                    previo = None
            if previo and previo.exists():
                salida.append(previo.read_text(encoding="utf-8"))
                continue
            subprocess.run(["pdftoppm", "-f", str(p), "-l", str(p), "-r", "300", "-gray", pdf, f"{tmp}/p"], check=True)
            img = next(Path(tmp).glob("p-*.pgm"))
            subprocess.run(["tesseract", str(img), str(img.with_suffix("")), "-l", "spa", "--psm", "1"], check=True, capture_output=True)
            salida.append(img.with_suffix(".txt").read_text(encoding="utf-8"))
            for f in Path(tmp).iterdir():
                f.unlink()
    return salida


def es_ruido(l: str) -> bool:
    celdas = [c.strip() for c in l.strip("⟦⟧").split(" | ")] if l.startswith("⟦") else [l]
    if len(celdas) > 1 and all(re.fullmatch(r"\d{1,3}([.,]\d+)?", c) for c in celdas if c):
        return False  # fila numérica de una tabla (no es número de página)
    return all(any(r.search(c) for r in RUIDO_RE) for c in celdas if c) or any(
        re.search(r"Registro Oficial|Documento firmado", c) and len(celdas) > 1 for c in celdas)


def parrafos(lineas: list[str]) -> str:
    """Une líneas en párrafos: cierra al terminar en punto, dos puntos o punto y coma,
    y abre uno nuevo en numerales y literales."""
    out, buf = [], ""
    for l in lineas:
        if not l:
            continue
        if l.startswith("⟦"):  # fila de tabla: párrafo propio
            if buf:
                out.append(buf)
                buf = ""
            out.append(l.strip("⟦⟧"))
            continue
        nuevo = re.match(r"^(\d{1,2}(\.\d+)*[.)]|[a-zñ]{1,2}[.)]|[•●▪\-–]\s)\s*\S", l)
        if buf and nuevo:
            out.append(buf)
            buf = ""
        buf = (buf[:-1] + l) if re.search(r"[^\W\d_]-$", buf) else (buf + " " + l if buf else l)
        if re.search(r"[.:;]$|[.:;][”\"»)]$", l):
            out.append(buf)
            buf = ""
    if buf:
        out.append(buf)
    return "\n".join(re.sub(r"\s{2,}", " ", p).strip() for p in out)


RE_ART = re.compile(r"^Art(?:[íi]culo|\.)\s*(\d+(?:[.\-]\d+)?)\s*\.?\s*[-–—]*\s*(.*)$", re.I)
RE_TIT = re.compile(r"^[-–—\s]*([^.]{3,170}?)\s*\.\s*[-–—]+\s*(.*)$", re.S)


def dividir(texto: str) -> tuple[str, list[dict]]:
    lineas = [l.strip() for l in texto.splitlines()]
    lineas = [l for l in lineas if not es_ruido(l)]
    unidades, actual, preambulo = [], None, []
    grupo, disp, titulo_mayor = "", None, ""
    i = 0
    while i < len(lineas):
        l = lineas[i]
        mt = re.match(r"^(T[ÍI]TULO|CAP[ÍI]TULO|SECCI[ÓO]N)\s+([IVXLC\d]+|PRIMER[OA]?|SEGUND[OA]|TERCER[OA]?|[ÚU]NIC[OA])\b\.?\s*(.*)$", l)
        if mt and (l.isupper() or len(l) < 40):
            nombre = [mt.group(3)] if mt.group(3) else []
            while i + 1 < len(lineas) and lineas[i + 1] and lineas[i + 1].isupper() and not re.match(r"^(T[ÍI]TULO|CAP[ÍI]TULO|SECCI|DISPOSICI|ART)", lineas[i + 1]):
                nombre.append(lineas[i + 1])
                i += 1
            etiqueta = f"{mt.group(1).capitalize()} {mt.group(2)}" + (" · " + " ".join(nombre).capitalize() if nombre else "")
            if mt.group(1).upper().startswith("T"):
                titulo_mayor, grupo = etiqueta, etiqueta
            else:
                grupo = etiqueta
            disp = None
            i += 1
            continue
        md = re.match(r"^DISPOSICI[OÓ]N(?:ES)?\s+(GENERAL(?:ES)?|TRANSITORIA(?:S)?|DEROGATORIA(?:S)?|FINAL(?:ES)?|REFORMATORIA(?:S)?)\b", l, re.I)
        if md:
            disp = ABREV[md.group(1).upper()]
            grupo = l.capitalize()
            resto = l[md.end():].strip(" .:-–")
            if disp in ("DD", "DF") and re.match(r"^DISPOSICI[OÓ]N\s", l, re.I) and not re.match(rf"^{ORD}", resto, re.I):
                # Disposición única sin ordinal: el texto que sigue es su contenido.
                if actual:
                    unidades.append(actual)
                actual = {"id": f"{disp}-unica".lower(), "num": f"{disp} Única", "titulo": "", "grupo": grupo, "lineas": [resto] if resto else []}
            elif re.match(r"^[ÚU]NICA\b", resto, re.I):
                # «DISPOSICIÓN REFORMATORIA ÚNICA:» en la misma línea que el encabezado
                if actual:
                    unidades.append(actual)
                cuerpo = re.sub(r"^[ÚU]NICA\s*[.:\-–—]*\s*", "", resto, flags=re.I)
                actual = {"id": f"{disp}-unica".lower(), "num": f"{disp} Única", "titulo": "", "grupo": grupo, "lineas": [cuerpo] if cuerpo else []}
            i += 1
            continue
        ma = RE_ART.match(l)
        mo = re.match(rf"^{ORD}\s*\.?\s*[-–—]*\s*(.*)$", l, re.I) if disp else None
        g2 = ma.group(2) if ma else ""
        siguiente = lineas[i + 1] if i + 1 < len(lineas) else ""
        anterior = next((x for x in reversed(lineas[:i]) if x), "")
        es_cabecera = ma and (not g2 or g2[:1] in "-–—" or bool(RE_TIT.match((g2 + " " + siguiente)[:240]))
                              or (g2[:1].isupper() and (bool(re.search(r"[.:;”\"»]$", anterior)) or anterior.isupper())))
        if es_cabecera:
            if actual:
                unidades.append(actual)
            disp = None
            n = ma.group(1)
            actual = {"id": f"art-{n}", "num": f"Art. {n}", "titulo": "", "grupo": grupo, "lineas": [ma.group(2)]}
            i += 1
            continue
        if mo and l[:1].isupper():
            if actual:
                unidades.append(actual)
            o = re.sub(r"\s+", " ", mo.group(1)).capitalize()
            for a, b in (("Septima", "Séptima"), ("Decima", "Décima"), ("Unica", "Única"), ("Vigesima", "Vigésima")):
                o = o.replace(a, b)
            ident = unicodedata.normalize("NFD", f"{disp}-{o}".lower()).encode("ascii", "ignore").decode().replace(" ", "-")
            actual = {"id": ident, "num": f"{disp} {o}", "titulo": "", "grupo": grupo, "lineas": [mo.group(2)]}
            i += 1
            continue
        (actual["lineas"] if actual else preambulo).append(l)
        i += 1
    if actual:
        unidades.append(actual)
    vistos = {}
    for u in unidades:
        texto = parrafos(u.pop("lineas"))
        texto = re.split(r"\n(?:Dado en |Comun[íi]quese y publ[íi]quese|Documento firmado|Firmado electr)", texto)[0].strip()
        if u["num"].startswith("Art."):
            m = RE_TIT.match(texto)
            if m and len(m.group(1)) <= 170:
                u["titulo"] = re.sub(r"\s+", " ", m.group(1)).strip()
                texto = m.group(2).strip()
            else:
                m = re.match(r"^((?:De|Del|Definici|Objeto|[ÁA]mbito)[^.]{2,140})\.\s+(.*)$", texto, re.S)
                if m:
                    u["titulo"], texto = m.group(1).strip(), m.group(2).strip()
        u["texto"] = texto
        if not texto:
            continue
        # Artículos con el mismo número (p. ej. errores de numeración): se distinguen.
        if u["id"] in vistos:
            vistos[u["id"]] += 1
            u["id"] += f"-{vistos[u['id']]}"
        else:
            vistos[u["id"]] = 1
    unidades = [u for u in unidades if u["texto"]]
    return parrafos(preambulo), unidades


def main() -> None:
    cfg = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    ini, fin = cfg["paginas"]
    pags = paginas_ocr(cfg["pdf"], ini, fin, cfg.get("ocr_cache")) if cfg.get("modo") == "ocr" else paginas_texto(cfg["pdf"], ini, fin)
    texto = "\n".join(pags)
    if cfg.get("inicio"):
        k = texto.find(cfg["inicio"])
        if k < 0:
            sys.exit(f"No se encontró el inicio: {cfg['inicio']}")
        texto = texto[k:]
    if cfg.get("fin"):
        k = texto.find(cfg["fin"])
        if k >= 0:
            texto = texto[:k]
    texto = re.sub(r"(\*?\s*Documento\s+)?\S*ado electr[óo]nicamente por Quipux[ \t]*", "", texto)
    texto = re.sub(r"(Documento\s*)?⟦\d{1,3} \| \d{1,3}/\d{1,3}⟧", "", texto)
    texto = re.sub(r"(?m)^\s*(Documento|firmado|electr[óo]nicamente|por Quipux)\s*$", "", texto)
    if cfg.get("modo") == "ocr":
        # «Artículo 14,-» o «Definiciones, -» reconocidos por OCR en lugar de «.-»
        texto = re.sub(r"(?m)^Art[íi]cu[il1]o (\d+)\s*[,.]\s*-\s*", r"Artículo \1.- ", texto)
        texto = re.sub(r"(\w)\s*,\s+-\s+", r"\1.- ", texto)
        texto = re.sub(r"(?m)^(\w+)\s*,\s*-\s*", r"\1.- ", texto)
    for a, b in cfg.get("correcciones", []):
        texto = re.sub(a, b, texto)
    pre, unidades = dividir(texto)
    if pre and not cfg.get("sin_preambulo"):
        unidades.insert(0, {"id": "preambulo", "num": "Preámbulo", "titulo": "Considerandos", "grupo": "", "texto": pre})
    doc = {
        "id": cfg["id"], "titulo": cfg["titulo"], "instrumento": cfg["instrumento"], "version": cfg["fecha"],
        "fuente": cfg["fuente"], "tipoUnidad": "articulo", "paginasPDF": [ini, fin],
        "articulos": unidades, "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    if cfg.get("modo") == "ocr":
        doc["ocr"] = True
        doc["nota"] = ("Texto obtenido por reconocimiento óptico (OCR) del PDF oficial del Registro Oficial, que se publicó "
                       "como imagen. Ante cualquier duda, consulte el PDF.")
    if cfg.get("nota"):
        doc["nota"] = (doc.get("nota", "") + " " + cfg["nota"]).strip()
    Path(cfg["salida"]).write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    arts = [u for u in unidades if u["num"].startswith("Art.")]
    print(f"{len(unidades)} unidades ({len(arts)} artículos) -> {cfg['salida']}")


if __name__ == "__main__":
    main()
