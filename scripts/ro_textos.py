"""Textos de resoluciones, decretos y acuerdos publicados en el Registro Oficial, para consulta.

No son normas «fijas» de la app: son documentos del Registro Oficial tal como se publicaron, sin
consolidar. El conector de Claude los busca (buscar_documentos_ro) y los lee (leer_documento_ro) y
decide si le sirven; puede que estén reformados o derogados después, por eso cada texto lleva aviso.

El robot (scripts/actualizar.py) llama a textos_ro(novedades) en cada ejecución: descarga cada
edición una sola vez (las ediciones del Registro Oficial no cambian), ubica cada documento por el
número de página del SUMARIO y guarda data/ro-textos/<id>.json más el índice data/ro-textos/indice.json.

Prueba local con un PDF ya descargado:
    python3 scripts/ro_textos.py edicion.pdf CODIGO
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import time
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DIR = RAIZ / "data" / "ro-textos"
DESDE = "2023-01-01"          # documentos anteriores rara vez siguen sin reformar
MAX_CARACTERES = 200_000      # anexos muy largos (pliegos, formularios) se recortan
TIEMPO_MAX = 8 * 60           # por ejecución; el resto se procesa en la siguiente
TIPOS_EXCLUIDOS = re.compile(r"ordenanza|sentencia|extracto|fe de erratas|dictamen|auto\b|causa", re.I)
TIPOS_GENERALES = re.compile(r"decreto|acuerdo|resoluci", re.I)
# De las entidades «generales» solo interesan los decretos y las de rectores de la gestión pública y tributaria.
INSTITUCIONES_GENERALES = re.compile(r"presidencia|econom[ií]a y finanzas|trabajo|planificaci|servicio de rentas internas|"
                                     r"superintendencia de compa|registro social|infraestructura|desarrollo urbano|obras p[uú]blicas|"
                                     r"secretar[ií]a general de la administraci|gesti[oó]n de riesgos", re.I)

DIAS = r"(Lunes|Martes|Mi[ée]rcoles|Jueves|Viernes|S[áa]bado|Domingo)"
RUIDO = [re.compile(p, re.I) for p in [
    r"^(Registro Oficial\s*-\s*)?.{0,40}(Suplemento|Edici[óo]n|Registro Oficial)\s*N[º°o]?\.?\s*\d+(\s*-\s*Registro Oficial)?$",
    rf"^{DIAS}\s+\d{{1,2}}\s+de\s+\w+\s+de\s+\d{{4}}$",
    r"^\d{1,3}(\s*/\s*\d{1,3})?$", r"firmado electr[óo]nicamente", r"^www\.registroficial\.gob\.ec$",
]]
RE_LIDER = re.compile(r"(?:\.{4,}|…{2,}|(?:\.\s){4,})[.…\s]*(\d{1,4})\s*$")
RE_COLOFON = re.compile(r"Calle Ma[ñn]osca|Atenci[óo]n ciudadana|gratuidad de la publicaci[óo]n virtual", re.I)

AVISO = ("Documento publicado en el Registro Oficial, transcrito tal como se publicó (sin consolidar). "
         "Pudo ser reformado, sustituido o derogado después: verifica su vigencia antes de aplicarlo y "
         "prefiere siempre la ley y el reglamento vigentes de la app.")


def _plano(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").lower()


def paginas(pdf: bytes) -> list[str]:
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(pdf)
        f.flush()
        r = subprocess.run(["pdftotext", "-enc", "UTF-8", f.name, "-"], capture_output=True, timeout=180)
    return r.stdout.decode("utf-8", errors="ignore").split("\f")


def sumario(pags: list[str]) -> list[dict]:
    """Entradas del SUMARIO en orden: {'texto': ..., 'pagina': N} (página impresa = página del PDF)."""
    entradas, buf, vistos = [], [], False
    en_sumario = "SUMARIO" not in pags[0].upper()
    for k, pag in enumerate(pags[:6]):
        tiene = False
        for l in pag.split("\n"):
            l = l.strip()
            if re.fullmatch(r"SUMARIO:?", l, re.I):
                en_sumario, buf = True, []
                continue
            if not l or not en_sumario or re.fullmatch(r"P[áa]gs?\.?", l, re.I):
                continue
            m = RE_LIDER.search(l)
            if not m and re.fullmatch(r"\d{1,4}", l) and buf and buf[-1].endswith(("..", "…")):
                m = re.match(r"(\d+)", l)
                l = ""
            if m:
                buf.append(RE_LIDER.sub("", l) if l else "")
                texto = re.sub(r"[.…\s]+$", "", " ".join(x for x in buf if x)).strip()
                # quita encabezados en mayúsculas (FUNCIÓN EJECUTIVA, RESOLUCIÓN:, nombre de la entidad)
                partes = re.split(r"(?<=:)\s+", texto)
                while len(partes) > 1 and partes[0].upper() == partes[0]:
                    partes.pop(0)
                entradas.append({"texto": " ".join(partes), "pagina": int(m.group(1))})
                buf, tiene, vistos = [], True, True
            else:
                buf.append(l)
        if vistos and not tiene:
            break
        if k and not tiene and not vistos:
            break
    # la página debe crecer; descarta lecturas erróneas
    salida, ultima = [], 0
    for e in entradas:
        if ultima <= e["pagina"] <= len(pags):
            salida.append(e)
            ultima = e["pagina"]
    return salida


def _clave(texto: str) -> str:
    return re.sub(r"[^a-z0-9]", "", _plano(texto))


def _limpiar(lineas: list[str]) -> str:
    out = []
    for l in lineas:
        s = l.strip()
        if not s or any(r.search(s) for r in RUIDO):
            if out and out[-1] != "":
                out.append("")
            continue
        if out and s == out[-1]:          # capa de firma duplicada
            continue
        out.append(s)
    texto, parrafo = [], []
    for s in out:
        if s == "":
            if parrafo:
                texto.append(" ".join(parrafo))
                parrafo = []
            continue
        if parrafo and (re.match(r"^(Art[ií]culo|Art\.|Que[, ]|[a-z]\)|\d+[.)]\s|DISPOSICI|RESUELVE|ACUERDA|DECRETA|CONSIDERANDO)", s)
                        or parrafo[-1].endswith((":", ";")) or parrafo[-1].endswith(".") and s[:1].isupper() and len(parrafo[-1]) < 60):
            texto.append(" ".join(parrafo))
            parrafo = []
        parrafo.append(s)
    if parrafo:
        texto.append(" ".join(parrafo))
    t = "\n".join(texto)
    return re.sub(r"-\s(?=[a-záéíóúñ])", "", t)


def _ubicar(pags: list[str], codigo: str, desde: int, hasta: int) -> tuple[int, int] | None:
    """(página, línea) donde comienza el documento con ese código (fuera del sumario)."""
    c = _clave(codigo)
    if len(c) < 3:
        return None
    for p in range(max(1, desde), min(len(pags), hasta + 1)):
        for j, l in enumerate(pags[p].split("\n")[:40]):
            if c in _clave(l):
                return p, j
    return None


def extraer(pags: list[str], entradas: list[dict], indice: int, codigo: str) -> str:
    """Texto del documento número `indice` del sumario."""
    e = entradas[indice]
    ini_p, ini_l = e["pagina"] - 1, 0
    if codigo:
        u = _ubicar(pags, codigo, e["pagina"] - 2, e["pagina"] + 1)
        if u:
            ini_p, ini_l = u
            # el título del documento (RESOLUCIÓN Nro.) suele estar una o dos líneas antes
            ini_l = max(0, ini_l - 1) if ini_l and re.search(r"^(RESOLUCI|ACUERDO|DECRETO|No\.|Nro\.)", pags[ini_p].split("\n")[ini_l - 1].strip(), re.I) else ini_l
    if indice + 1 < len(entradas):
        sig = entradas[indice + 1]
        fin_p, fin_l = sig["pagina"] - 1, None
        cod_sig = codigo_de(sig["texto"])
        u = _ubicar(pags, cod_sig, sig["pagina"] - 2, sig["pagina"] + 1) if cod_sig else None
        if u and (u[0], u[1]) > (ini_p, ini_l):
            fin_p, fin_l = u
            if fin_l and re.search(r"^(RESOLUCI|ACUERDO|DECRETO|No\.|Nro\.)", pags[fin_p].split("\n")[fin_l - 1].strip(), re.I):
                fin_l -= 1
        elif fin_p <= ini_p:
            fin_p, fin_l = ini_p, None
        else:
            fin_p, fin_l = fin_p - 1, None   # sin ubicar el siguiente: hasta la página anterior
    else:
        fin_p, fin_l = len(pags) - 1, None
    lineas = []
    for p in range(ini_p, fin_p + 1):
        if p >= len(pags) or RE_COLOFON.search(pags[p]) and p > ini_p:
            break
        ls = pags[p].split("\n")
        a = ini_l if p == ini_p else 0
        b = fin_l if (p == fin_p and fin_l is not None) else len(ls)
        lineas += ls[a:b] + [""]
    return _limpiar(lineas)


def codigo_de(texto: str) -> str:
    m = re.match(r"^(No\.\s*)?([A-ZÁÉÍÓÚ0-9][A-Za-zÁÉÍÓÚ0-9.\-]*-\d{2,4}(-[A-Za-z0-9]+)*|\d{1,4}(-\d{2,4})?)\b", texto or "")
    return m.group(2) if m else ""


def entrada_de(entradas: list[dict], novedad: dict) -> int | None:
    cod = _clave(novedad.get("codigo") or "")
    for i, e in enumerate(entradas):
        if cod and _clave(codigo_de(e["texto"])) == cod:
            return i
    # sin código: por las primeras palabras del título
    t = _clave(novedad.get("texto", ""))[:40]
    for i, e in enumerate(entradas):
        if t and len(t) > 15 and t[:25] in _clave(e["texto"]):
            return i
    return None


VACIAS = set("""a al ante bajo con contra de del desde durante el en entre la las lo los mediante para por que se segun sin
sobre su sus un una uno y o u e ni no es son ser sera fue han ha como cual cuales este esta estos estas ese esa dicho dicha
articulo articulos numeral literal inciso ley reglamento resolucion presente mismo misma otros otras toda todo todos
cada mas debe deberan podra podran sera seran dispone establece conformidad acuerdo decreto oficial registro republica
ecuador nacional general constitucion organica codigo nro pagina""".split())


def claves(texto: str, n: int = 40) -> list[str]:
    """Palabras más frecuentes y distintivas del documento (para el índice de búsqueda)."""
    pal = [w for w in re.findall(r"[a-zñ]{4,}", _plano(texto)) if w not in VACIAS]
    return [w for w, _ in Counter(pal).most_common(n)]


def seleccionar(novedades: list[dict]) -> list[dict]:
    """Novedades cuyo texto vale la pena tener a mano: resoluciones, decretos y acuerdos recientes."""
    out = []
    for n in novedades:
        if not n.get("pdf") or n.get("fecha", "") < DESDE or TIPOS_EXCLUIDOS.search(n.get("tipo", "")):
            continue
        if n.get("categoria") == "gen" and not (re.search(r"decreto", n.get("tipo", ""), re.I) or (
                TIPOS_GENERALES.search(n.get("tipo", "")) and INSTITUCIONES_GENERALES.search(n.get("institucion", "")))):
            continue
        if len((n.get("texto") or "").split()) < 3:   # fragmentos sueltos del sumario
            continue
        out.append(n)
    return sorted(out, key=lambda n: n["fecha"], reverse=True)


def documento(n: dict, texto: str) -> dict:
    recortado = len(texto) > MAX_CARACTERES
    return {
        "id": n["id"], "fecha": n["fecha"], "edicion": n.get("edicion", ""), "categoria": n.get("categoria", ""),
        "tipo": n.get("tipo", ""), "institucion": n.get("institucion", ""), "codigo": n.get("codigo", ""),
        "titulo": n.get("texto", ""), "url": n.get("url", ""), "pdf": n.get("pdf", ""),
        "aviso": AVISO + (" El texto se recortó por su extensión (anexos): consulta el PDF para el resto." if recortado else ""),
        "texto": texto[:MAX_CARACTERES],
    }


def textos_ro(novedades: list[dict], descargar, log=print) -> int:
    """Descarga y separa los textos que falten. Devuelve cuántos documentos nuevos se guardaron."""
    DIR.mkdir(parents=True, exist_ok=True)
    ruta_ind = DIR / "indice.json"
    try:
        ind = json.loads(ruta_ind.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        ind = {"documentos": [], "sin_texto": {}}
    hechos = {d["id"] for d in ind["documentos"]}
    fallidos = ind.setdefault("sin_texto", {})
    faltan = [n for n in seleccionar(novedades) if n["id"] not in hechos and fallidos.get(n["id"], 0) < 3]
    por_pdf: dict[str, list[dict]] = {}
    for n in faltan:
        por_pdf.setdefault(n["pdf"], []).append(n)
    inicio, nuevos = time.time(), 0
    for pdf, grupo in por_pdf.items():
        if time.time() - inicio > TIEMPO_MAX:
            log("  Textos del Registro Oficial: se continúa en la próxima ejecución")
            break
        try:
            datos = descargar(pdf, intentos=2, timeout=120)
            if not datos.startswith(b"%PDF"):
                raise ValueError("la respuesta no es un PDF")
            pags = paginas(datos)
            ents = sumario(pags)
        except Exception as e:  # noqa: BLE001
            log(f"  ! texto RO {grupo[0]['edicion']} ({grupo[0]['fecha']}): {e}")
            for n in grupo:
                fallidos[n["id"]] = fallidos.get(n["id"], 0) + 1
            continue
        for n in grupo:
            i = entrada_de(ents, n)
            texto = extraer(pags, ents, i, n.get("codigo", "")) if i is not None else ""
            if len(texto) < 300:
                fallidos[n["id"]] = fallidos.get(n["id"], 0) + 1
                log(f"  · sin texto: {n.get('codigo') or n['texto'][:50]} ({n['edicion']})")
                continue
            doc = documento(n, texto)
            (DIR / f"{n['id']}.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
            ind["documentos"].append({k: doc[k] for k in ("id", "fecha", "edicion", "categoria", "tipo", "institucion", "codigo", "titulo", "url", "pdf")}
                                     | {"caracteres": len(doc["texto"]), "claves": claves(texto)})
            fallidos.pop(n["id"], None)
            nuevos += 1
    ind["documentos"].sort(key=lambda d: d["fecha"], reverse=True)
    ind["actualizado"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    ind["aviso"] = AVISO
    ruta_ind.write_text(json.dumps(ind, ensure_ascii=False, indent=0), encoding="utf-8")
    log(f"Textos del Registro Oficial: {nuevos} nuevos · {len(ind['documentos'])} en total")
    return nuevos


if __name__ == "__main__":
    pags = paginas(Path(sys.argv[1]).read_bytes())
    ents = sumario(pags)
    for e in ents:
        print(e["pagina"], "|", e["texto"][:110])
    if len(sys.argv) > 2:
        i = entrada_de(ents, {"codigo": sys.argv[2], "texto": sys.argv[2]})
        t = extraer(pags, ents, i, sys.argv[2])
        print(len(t))
        print(t[:2500])
        print("…\n", t[-1500:])
