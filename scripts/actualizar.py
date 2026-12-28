#!/usr/bin/env python3
"""Recolector de normativa de contratación pública del Ecuador.

Fuentes que se consultan automáticamente:
  * Registro Oficial (RSS de búsqueda): resoluciones del SERCOP, extractos de
    pronunciamientos de la Procuraduría General del Estado, acuerdos de la
    Contraloría, leyes y decretos que mencionan la contratación pública.
  * Contraloría General del Estado: normativa vigente y texto de las Normas de
    Control Interno (NCI), dividido por norma.

Genera los archivos JSON de la carpeta data/ que lee la aplicación web.
Solo usa la biblioteca estándar de Python y el programa `pdftotext` (poppler).
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import signal
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.parse
import http.client
import shutil
import urllib.request
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DATA = RAIZ / "data"
UA = "Mozilla/5.0 (compatible; NormativaCP/1.0; actualizacion diaria)"

RO_BASE = "https://www.registroficial.gob.ec/"
CGE_BASE = "https://www.contraloria.gob.ec/"

# Búsquedas en el Registro Oficial. Cada consulta recorre varias páginas del RSS.
RO_CONSULTAS = [
    "SERCOP",
    "Decreto Ejecutivo 193",
    "Reglamento General de la Ley Orgánica del Sistema Nacional de Contratación Pública",
    "Contratación Pública",
    "Sistema Nacional de Contratación Pública",
    "Procuraduría General del Estado",
    "Contraloría General del Estado",
    "Normas de Control Interno",
    # Módulo de discapacidad (Ley Orgánica de las Personas con Discapacidad, sustitutos, cuidadores)
    "Personas con Discapacidad",
    "sustitutos",
    "discapacidad",
    # Módulo de vivienda de interés social (LOVIS, reglamentos, mínimos habitacionales, subsidios, NEC, LOOTUGS)
    "vivienda de interés social",
    "Viviendas de Interés Social",
    "hábitat y vivienda",
    "vivienda",
    "Ordenamiento Territorial, Uso y Gestión de Suelo",
    "Norma Ecuatoriana de la Construcción",
    "Propiedad Horizontal",
    None,  # Todas las ediciones (pestaña «Otros»: lo demás que se publica, solo para estar enterado)
]
RO_DIAS_OTROS = 30           # cuántos días se conservan las publicaciones de «Otros»
RO_PAGINAS_MAX = 12          # 20 ediciones por página
RO_DESDE = "2024-01-01"      # historial mínimo en la primera carga

LOG: list[str] = []


def log(msg: str) -> None:
    print(msg, flush=True)
    LOG.append(msg)


# ---------------------------------------------------------------- utilidades

def descargar(url: str, datos: bytes | None = None, cabeceras: dict | None = None,
              intentos: int = 3, timeout: int = 90) -> bytes:
    ultimo = None
    for n in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={"User-Agent": UA, **(cabeceras or {})})
            # Límite duro por intento: un servidor que no responde no debe colgar la actualización.
            signal.signal(signal.SIGALRM, _sin_tiempo)
            signal.alarm(timeout + 30)
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    return r.read()
            finally:
                signal.alarm(0)
        except Exception as e:  # noqa: BLE001
            ultimo = e
            # Algunos servidores (la Contraloría con el COA) cortan siempre a Python en el mismo byte;
            # curl sí recibe el archivo completo.
            if isinstance(e, http.client.IncompleteRead) and datos is None and shutil.which("curl"):
                try:
                    cmd = ["curl", "-sSfL", "--max-time", str(timeout + 60), "-A", UA]
                    for k, v in (cabeceras or {}).items():
                        cmd += ["-H", f"{k}: {v}"]
                    r = subprocess.run(cmd + ["--", url], capture_output=True, timeout=timeout + 90, check=True)
                    if r.stdout and len(r.stdout) >= e.expected + len(e.partial):
                        return r.stdout
                except Exception as e2:  # noqa: BLE001
                    ultimo = e2
            # Una descarga cortada a medias (IncompleteRead) suele ser un corte pasajero del servidor.
            time.sleep(5 + 10 * n if isinstance(e, http.client.IncompleteRead) else 2 + 3 * n)
    raise RuntimeError(f"No se pudo descargar {url}: {ultimo}")


def _sin_tiempo(*_):
    raise TimeoutError("tiempo de espera agotado")


def sin_tildes(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


def limpiar(s: str) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.sub(r"\s+", " ", s).strip()


def guardar(nombre: str, obj) -> None:
    ruta = DATA / nombre
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"  -> {ruta.relative_to(RAIZ)} ({ruta.stat().st_size // 1024} KB)")


def leer(nombre: str, defecto):
    ruta = DATA / nombre
    if ruta.exists():
        try:
            return json.loads(ruta.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            pass
    return defecto


def pdf_a_texto(contenido: bytes) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "doc.pdf"
        p.write_bytes(contenido)
        res = subprocess.run(["pdftotext", "-enc", "UTF-8", str(p), "-"], capture_output=True, check=True)
        return res.stdout.decode("utf-8", errors="ignore")


# ------------------------------------------------------- Registro Oficial

RE_INSTITUCION = re.compile(r"^[A-ZÁÉÍÓÚÑÜ0-9 ,.;()\-–“”\"/&]+:$")
RE_TIPO = re.compile(r"^(ACUERDOS?|RESOLUCI[OÓ]N(ES)?|DECRETOS?|EXTRACTOS?|LEY(ES)?|ORDENANZAS?.*|DICT[AÁ]MENES|"
                     r"SENTENCIAS?|CIRCULAR(ES)?|OFICIOS?|REGLAMENTOS?|CONVENIOS?|FE DE ERRATAS?|AVISOS?|"
                     r"INSTRUCTIVOS?|NORMAS?|OBJECIONES?)\s*:?$", re.I)
RE_FUNCION = re.compile(r"^FUNCI[OÓ]N\b|^GOBIERNOS AUT[OÓ]NOMOS", re.I)

CLAVES_CP = re.compile(
    r"contrataci[oó]n p[uú]blica|sercop|losncp|rglosncp|sistema nacional de contrataci[oó]n|"
    r"compras p[uú]blicas|cat[aá]logo electr[oó]nico|proveedores del estado|r[eé]gimen especial|"
    r"contratos? de obra|fiscalizaci[oó]n de (obras|contratos)|administrador(es)? de(l)? contrato|"
    r"pliegos|[ií]nfima cuant[ií]a|subasta inversa|precio referencial",
    re.I,
)


def lineas_sumario(contenido_html: str) -> list[str]:
    s = re.sub(r"<br\s*/?>", "\n", contenido_html, flags=re.I)
    s = re.sub(r"</p\s*>", "\n\n", s, flags=re.I)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    lineas = [re.sub(r"[ \t ]+", " ", l).strip() for l in s.split("\n")]
    # Une líneas cortadas a mitad de frase (empiezan en minúscula).
    salida: list[str] = []
    for l in lineas:
        if salida and l and salida[-1] and (l[0].islower() or salida[-1].endswith((",", " de", " la", " del", " y"))) \
                and not RE_INSTITUCION.match(salida[-1]):
            salida[-1] = salida[-1] + " " + l
        else:
            salida.append(l)
    return salida


def es_mayusculas(l: str) -> bool:
    letras = [c for c in l if c.isalpha()]
    return len(letras) >= 3 and sum(c.isupper() for c in letras) / len(letras) > 0.9


def entradas_sumario(contenido_html: str) -> list[dict]:
    """Convierte el sumario de una edición en entradas {institucion, tipo, texto}.

    Formato habitual:  INSTITUCIÓN:  /  CÓDIGO Descripción
    Formato alterno:   INSTITUCIÓN  /  DECRETO No. 461  /  TÍTULO EN MAYÚSCULAS
    """
    institucion, tipo, pendiente = "", "", ""
    cab: dict | None = None  # entrada del formato alterno en construcción
    entradas: list[dict] = []

    def cerrar_cab():
        nonlocal cab
        if cab:
            entradas.append({"institucion": cab["inst"], "tipo": cab["tipo"],
                             "texto": (cab["codigo"] + " " + " ".join(cab["titulo"])).strip()})
            cab = None

    for l in lineas_sumario(contenido_html):
        if not l:
            cerrar_cab()
            pendiente = ""
            continue
        mc = re.match(r"^(DECRETO|RESOLUCI[OÓ]N|ACUERDO|LEY)?\s*(?:EJECUTIVO\s*)?(No\.|Nro\.|N°)\s*([A-Za-z0-9.\-]+)\s*$", l, re.I)
        if mc:
            cerrar_cab()
            t = (mc.group(1) or tipo or "").upper()
            cab = {"inst": institucion or pendiente, "tipo": t, "codigo": mc.group(3), "titulo": []}
            pendiente = ""
            continue
        if cab is not None:
            cab["titulo"].append(l)
            continue
        if RE_FUNCION.match(l) and not l.endswith(":") and es_mayusculas(l):
            institucion, tipo, pendiente = "", "", ""
            continue
        if RE_TIPO.match(l) and es_mayusculas(l.split(":")[0]):
            tipo = l.rstrip(":").strip().upper()
            pendiente = ""
            continue
        if es_mayusculas(l) and l.endswith(":"):
            institucion = (pendiente + " " + l).strip().rstrip(":").strip() if pendiente else l.rstrip(":").strip()
            pendiente = ""
            continue
        if es_mayusculas(l) and len(l) < 120 and not re.match(r"^[A-Z0-9.\-]+-\d{4}", l) and not re.search(r"\d{3,}", l):
            # Encabezado partido en varias líneas (sin dos puntos todavía).
            pendiente = (pendiente + " " + l).strip()
            continue
        if pendiente and not institucion:
            institucion, pendiente = pendiente, ""
        entradas.append({"institucion": institucion, "tipo": tipo, "texto": l})
    cerrar_cab()
    for e in entradas:
        t = e["texto"]
        cod = codigo_documento(t)
        resto = t[len(cod):].strip() if cod and t.startswith(cod) else t
        if resto.isupper() and len(resto) > 40:  # títulos en mayúsculas → tipo oración
            resto = resto[:1] + resto[1:].lower()
            e["texto"] = (cod + " " + resto).strip() if cod and t.startswith(cod) else resto
    return entradas


# Publicaciones sobre discapacidad: leyes, decretos, acuerdos, resoluciones, sentencias y ordenanzas.
# Se dejan fuera las de clubes y federaciones deportivas (son numerosas y no tratan derechos).
RE_DISC = re.compile(r"discapacidad|\bsustitut[oa]s?\s+(direct|de (las )?personas|por solidaridad)|cuidador(es|as)? de personas|"
                     r"joaqu[ií]n gallegos lara|conadis|igualdad de discapacidades", re.I)
RE_DISC_FUERA = re.compile(r"deport|\bclub\b|federaci[oó]n|paral[ií]mpic|\bliga\b|ol[ií]mpic|disuelt|liquidad[ao]|se convoca", re.I)


def es_discapacidad(inst: str, texto: str) -> bool:
    t = (inst or "") + " " + (texto or "")
    return bool(RE_DISC.search(t)) and not RE_DISC_FUERA.search(t)


# Publicaciones sobre vivienda de interés social, hábitat, suelo y normas de construcción.
RE_VIV = re.compile(r"vivienda|h[aá]bitat|ordenamiento territorial,? uso y gesti[oó]n|gesti[oó]n de(l)? suelo|propiedad horizontal|"
                    r"norma ecuatoriana de la construcci[oó]n|\bNEC[- ]|asentamientos humanos|mejoramiento integral de barrios|"
                    r"m[ií]nimos habitacionales", re.I)
RE_VIV_FUERA = re.compile(r"disuelt|liquidaci[oó]n|liquidad[ao]|se convoca|deport|\bclub\b|embajad|c[oó]nsul", re.I)


def es_vivienda(inst: str, texto: str) -> bool:
    t = (inst or "") + " " + (texto or "")
    return bool(RE_VIV.search(t)) and not RE_VIV_FUERA.search(t)


def categoria(inst: str, texto: str) -> str | None:
    i, t = sin_tildes(inst), sin_tildes(texto)
    if "contratacion publica" in i or "sercop" in t[:40] or (not i and "contratacion publica" in t and "resolucion" in t[:12]):
        return "sercop"
    if "procuraduria general" in i:
        return "pge"
    if "contraloria general" in i:
        return "cge"
    if CLAVES_CP.search(texto):
        if re.search(r"asamblea|presidencia|decreto|ley ", i + " " + t[:60]):
            return "ley"
        return "otros"
    if es_discapacidad(inst, texto):
        return "disc"
    if es_vivienda(inst, texto):
        return "viv"
    return None


def codigo_documento(texto: str) -> str:
    m = re.match(r"^(No\.\s*)?([A-ZÁÉÍÓÚ0-9][A-Za-zÁÉÍÓÚ0-9.\-]*-\d{2,4}(-[A-Za-z0-9]+)*|\d{1,4}(-\d{2,4})?)\b", texto)
    return m.group(2) if m else ""


def actualizar_registro_oficial() -> list[dict]:
    log("Registro Oficial: leyendo RSS de búsqueda…")
    previas = {n["id"]: n for n in leer("novedades.json", {}).get("items", [])}
    nuevas: dict[str, dict] = {}
    primera_carga = not previas
    limite_otros = (datetime.now(timezone.utc) - timedelta(days=RO_DIAS_OTROS)).date().isoformat()
    urls_otros = {v["url"] for v in previas.values() if v.get("categoria") == "gen"}
    for consulta in RO_CONSULTAS:
        general = consulta is None
        for pagina in range(1, (40 if general else RO_PAGINAS_MAX) + 1):
            if general:
                url_feed = RO_BASE + "feed/" + (f"?paged={pagina}" if pagina > 1 else "")
            else:
                url_feed = RO_BASE + "?" + urllib.parse.urlencode({"s": consulta, "feed": "rss2", **({"paged": pagina} if pagina > 1 else {})})
            try:
                xml = descargar(url_feed).decode("utf-8", errors="ignore")
            except Exception as e:  # noqa: BLE001
                log(f"  ! {consulta} p{pagina}: {e}")
                break
            items = re.findall(r"<item>(.*?)</item>", xml, re.S)
            if not items:
                break
            mas_antigua = "9999"
            conocidas = 0
            ya_vistas = 0
            for it in items:
                titulo = limpiar(re.search(r"<title>(.*?)</title>", it, re.S).group(1))
                enlace = re.search(r"<link>(.*?)</link>", it).group(1).strip()
                fecha = parsedate_to_datetime(re.search(r"<pubDate>(.*?)</pubDate>", it).group(1))
                fecha_iso = fecha.astimezone(timezone.utc).date().isoformat()
                mas_antigua = min(mas_antigua, fecha_iso)
                # Las ediciones jurídicas solo listan números de juicios: no se incluyen en «Otros».
                if general and (fecha_iso < limite_otros or enlace in urls_otros or titulo.lower().startswith("edición jurídica")):
                    ya_vistas += 1
                    continue
                m = re.search(r"<content:encoded><!\[CDATA\[(.*?)\]\]>", it, re.S)
                contenido = m.group(1) if m else ""
                for e in entradas_sumario(contenido):
                    cat = categoria(e["institucion"], e["texto"]) or ("gen" if general else None)
                    if not cat:
                        continue
                    ident = hashlib.sha1((enlace + "|" + e["texto"]).encode()).hexdigest()[:14]
                    if ident in previas:
                        conocidas += 1
                    nuevas[ident] = {
                        "id": ident,
                        "fecha": fecha_iso,
                        "edicion": titulo,
                        "url": enlace,
                        "categoria": cat,
                        "institucion": e["institucion"].title() if e["institucion"] else "",
                        "tipo": e["tipo"].capitalize(),
                        "codigo": codigo_documento(e["texto"]),
                        "texto": e["texto"],
                    }
            # Corta el recorrido cuando ya se alcanzó lo conocido o la fecha mínima.
            if general:
                if mas_antigua < limite_otros or ya_vistas == len(items):
                    break
                time.sleep(1)
                continue
            if mas_antigua < RO_DESDE or (not primera_carga and conocidas and pagina >= 2):
                break
            time.sleep(1)
        log(f"  {consulta or 'Todas las ediciones'}: {len(nuevas)} entradas acumuladas")
    # Las ediciones leídas en esta ejecución reemplazan por completo sus entradas anteriores.
    urls_vistas = {n["url"] for n in nuevas.values()}
    combinado = {k: v for k, v in previas.items() if v["url"] not in urls_vistas}
    combinado.update(nuevas)
    # «Otros» es solo para estar enterado: se conservan las de los últimos días.
    combinado = {k: v for k, v in combinado.items() if v.get("categoria") != "gen" or v["fecha"] >= limite_otros}
    ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for ident, item in combinado.items():
        item.setdefault("detectado", previas.get(ident, {}).get("detectado") or ahora)
    lista = sorted(combinado.values(), key=lambda x: (x["fecha"], x["id"]), reverse=True)
    return lista


# ---------------------------------------------------------------- PDF de cada edición del Registro Oficial
# Las páginas de cada edición solo muestran el sumario. El PDF está en las listas mensuales
# de «Productos» (Registro Oficial, Suplemento, Edición Especial…), que se cargan por AJAX.
RO_PRODUCTOS = ["245427-2", "255776-2", "261974-2", "267099-2", "266381-2"]
RO_AJAX = RO_BASE + "wp-admin/admin-ajax.php"
RO_TIEMPO_MAX = 480  # segundos por ejecución dedicados a buscar PDF de ediciones
MESES_RO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]
ORDINALES = ["primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "septimo", "octavo", "noveno", "decimo"]


def clave_edicion(titulo: str, numero: str) -> str:
    t = sin_tildes(titulo).lower()
    t = re.sub(r"\bal registro oficial\b|\bduplemento\b", lambda m: "suplemento" if "dupl" in m.group(0) else "", t)
    t = re.sub(r"[^a-z ]", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    if t == "suplemento":
        t = "primer suplemento"
    if t in ("edicion constitucional", "ediciones constitucional", "edicion constitucionales"):
        t = "ediciones constitucionales"  # así se llama en la lista de productos
    if t.startswith("primero "):
        t = "primer " + t[8:]
    n = re.sub(r"\D", "", numero or "")
    return f"{t}|{int(n) if n else ''}"


def clave_novedad(edicion: str) -> str:
    m = re.match(r"(.*?)\s*N[oº°]\.?\s*(\d+)", edicion or "", re.I)
    return clave_edicion(m.group(1), m.group(2)) if m else ""


def buscar_pdf(cache: dict, n: dict) -> str:
    base = clave_novedad(n.get("edicion", ""))
    if not base or not n.get("fecha"):
        return ""
    f = datetime.fromisoformat(n["fecha"])
    for delta in (0, -1, 1):
        url = cache.get(f"{base}|{(f + timedelta(days=delta)).date().isoformat()}")
        if url:
            return url
    return ""


def arbol_producto(slug: str) -> dict[tuple[int, int], dict]:
    html_ = descargar(RO_BASE + slug + "/").decode("utf-8", "ignore")
    arbol = {}
    tree = html_[html_.find("id='tree2'"):html_.find("child-post-imagen")]
    for bloque in re.split(r'<li class="kilur-primer-li">', tree):
        m = re.match(r"\s*(\d{4})\s*<ul>", bloque)
        if not m:
            continue
        anio = int(m.group(1))
        for a in re.finditer(r'data-year-id="(\d+)" data-mes-id="(\d+)" data-id-carpeta="(\d+)" data-name="([^"]+)"', bloque):
            mes = sin_tildes(a.group(4)).lower().strip()
            if mes in MESES_RO:
                arbol[(anio, MESES_RO.index(mes) + 1)] = {"year_id": a.group(1), "mes_id": a.group(2),
                                                       "id_carpeta": a.group(3), "name_folder": a.group(4)}
    return arbol


def tarjetas_mes(datos: dict) -> dict[str, str]:
    salida: dict[str, str] = {}
    for pagina in range(1, 30):
        cuerpo = urllib.parse.urlencode({"action": "get_term_post_kilur_con_imagen", "page": pagina, **datos}).encode()
        r = json.loads(descargar(RO_AJAX, cuerpo, {"Content-Type": "application/x-www-form-urlencoded"}).decode("utf-8", "ignore"))
        h = r.get("data") or ""
        cards = re.findall(r"card__title_post_imagen'>([^<]+)</h4>\s*<h4 class='card__title_numero_imagen'>([^<]+)</h4>"
                           r"\s*<p class='txt_fecha_post_imagen'>([^<]+)</p>.*?href='([^']+)'", h, re.S)
        nuevas = 0
        for titulo, numero, fecha, url in cards:
            # La numeración se reinicia en cada período: la clave incluye la fecha de publicación.
            mf = re.search(r"(\d{1,2})\s+([a-záéíóú]+)\s+(\d{4})", sin_tildes(html.unescape(fecha)))
            if not mf or mf.group(2) not in MESES_RO:
                continue
            dia = f"{mf.group(3)}-{MESES_RO.index(mf.group(2)) + 1:02d}-{int(mf.group(1)):02d}"
            k = clave_edicion(html.unescape(titulo), re.sub(r".*N[ºo°]", "", html.unescape(numero))) + "|" + dia
            if k not in salida:
                salida[k] = url
                nuevas += 1
        if len(cards) < 12 or not nuevas:
            break
        time.sleep(0.5)
    return salida


def pdfs_ediciones(novedades: list[dict]) -> int:
    """Agrega a cada novedad el enlace directo al PDF de su edición (campo 'pdf')."""
    cache: dict = leer("ro-pdf.json", {})
    faltan = [n for n in novedades if clave_novedad(n.get("edicion", "")) and not buscar_pdf(cache, n)]
    hoy = datetime.now(timezone.utc)
    meses = {(int(n["fecha"][:4]), int(n["fecha"][5:7])) for n in faltan}
    meses = sorted(meses, reverse=True)
    inicio = time.time()
    revisados = set(tuple(x) for x in cache.get("_meses_revisados", []))
    arboles: dict[str, dict] = {}
    for anio, mes in meses:
        if time.time() - inicio > RO_TIEMPO_MAX:
            log("  PDF de ediciones: se continúa en la próxima ejecución")
            break
        reciente = (hoy.year, hoy.month) == (anio, mes) or (hoy.year * 12 + hoy.month) - (anio * 12 + mes) <= 1
        if (anio, mes) in revisados and not reciente:
            continue
        ok = True
        for slug in RO_PRODUCTOS:
            try:
                if slug not in arboles:
                    arboles[slug] = arbol_producto(slug)
                datos = arboles[slug].get((anio, mes))
                if datos:
                    cache.update(tarjetas_mes(datos))
            except Exception as e:  # noqa: BLE001
                log(f"  ! PDF ediciones {slug} {anio}-{mes:02d}: {e}")
                arboles.setdefault(slug, {})
                ok = False
        if ok:
            revisados.add((anio, mes))
    cache["_meses_revisados"] = sorted(revisados)
    guardar("ro-pdf.json", cache)
    con = 0
    for n in novedades:
        url = buscar_pdf(cache, n)
        if url:
            n["pdf"] = url
            con += 1
    log(f"PDF de ediciones: {con}/{len(novedades)} novedades con enlace directo")
    return con


# ---------------------------------------------------------------- Extractos de pronunciamientos de la PGE
PGE_DIR = DATA / "pge"


def paginas_pdf(contenido: bytes) -> list[str]:
    return [p for p in pdf_a_texto(contenido).split("\f")]


PGE_FORMATO = 2
RE_OF_PGE = re.compile(r"^OF(ICIO)?\.?\s*PGE\.?\s*N", re.I)
RE_CABECERA = re.compile(r"^(Registro Oficial\b.*N[º°o]\s*\d+.*|.*N[º°o]\s*\d+\s*[–-]\s*Registro Oficial|"
                         r"(\d+\s*[–-]\s*)?(Lunes|Martes|Mi[ée]rcoles|Jueves|Viernes|S[áa]bado|Domingo)\s+\d{1,2}\s+de\s+\w+\s+de(l)?\s+\d{4}.*|"
                         r"\d{1,3}|\d+/\d+|--)$", re.I)
RE_ETIQUETA = re.compile(r"^(CONSULTANTE|CONSULTAS?|PRONUNCIAMIENTOS?|OFICIO\s*N[º°o]?)\s*:", re.I)


def _mayusculas(l: str) -> bool:
    letras = [c for c in l if c.isalpha()]
    return len(letras) >= 3 and sum(c.isupper() for c in letras) / len(letras) > 0.8


def dividir_pronunciamientos(texto: str) -> list[dict]:
    """Divide el extracto en pronunciamientos. Cada uno empieza con un tema (1-3 líneas), sigue
    «OF. PGE No.: número de fecha», el consultante, la consulta y el pronunciamiento, y termina
    con la cláusula «El presente pronunciamiento… »."""
    lineas = [l.strip() for l in texto.split("\n")]
    lineas = [l for l in lineas if l and not RE_CABECERA.match(l)]
    of = [i for i, l in enumerate(lineas) if RE_OF_PGE.match(l)]
    if not of:
        return []
    # Cierres: línea que termina en punto dentro de la cláusula final «El presente pronunciamiento…».
    cierres = []
    for i, l in enumerate(lineas):
        if re.search(r"(el|este)\s+presente\s+pronunciamiento|^el presente pronunciamiento", l, re.I) or "presente pronunciamiento" in l.lower():
            j = next((j for j in range(i, min(len(lineas), i + 6)) if lineas[j].endswith(".")), None)
            if j is not None and (not cierres or cierres[-1] < i):
                cierres.append(j)
    ini_seccion = next((i + 1 for i, l in enumerate(lineas[:of[0]]) if re.search(r"extractos? de (pronunciamientos|consultas)", l, re.I)), None)

    def inicio_tema(k: int) -> int:
        """Primera línea del tema que precede al oficio k."""
        o = of[k]
        limite = of[k - 1] + 1 if k else (ini_seccion if ini_seccion is not None else max(0, o - 6))
        previos = [c for c in cierres if limite <= c < o]
        if previos and o - previos[-1] - 1 <= 4:
            return previos[-1] + 1
        if k == 0 and ini_seccion is not None and o - ini_seccion <= 4:
            # Encabezado del extracto (mes) puede ir antes del primer tema.
            t = ini_seccion
            while t < o and re.match(r"^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b", lineas[t], re.I):
                t += 1
            return t
        t = o
        while t - 1 >= limite and o - t < 4 and _mayusculas(lineas[t - 1]) and not RE_ETIQUETA.match(lineas[t - 1]):
            t -= 1
        return t

    temas = [inicio_tema(k) for k in range(len(of))]
    salida = []
    for k, o in enumerate(of):
        if k + 1 < len(of):
            fin = temas[k + 1]
        else:
            despues = [c for c in cierres if c > o]
            fin = despues[0] + 1 if despues else min(len(lineas), o + 120)
        # Si el bloque contiene la cláusula de cierre, se corta allí (evita arrastrar otros documentos).
        propios = [c for c in cierres if o < c < fin]
        if propios and k + 1 == len(of):
            fin = propios[0] + 1
        tema = " ".join(lineas[temas[k]:o])
        cuerpo = lineas[o:fin]
        t = "\n".join(cuerpo)
        m_of = re.search(r"N[º°o.]*\s*:?\s*([\d.\-]+)\s*,?\s*(de\s*)?([\d]{1,2}[-–/][\d]{1,2}[-–/][\d]{2,4})?", cuerpo[0], re.I)

        def parte(etiqueta: str, hasta: str) -> str:
            m = re.search(r"(?im)^" + etiqueta + r"\s*[:.]\s*(.*?)(?=^(?:" + hasta + r")\s*[:.]|\Z)", t, re.S)
            return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""

        salida.append({
            "oficio": (m_of.group(1).strip(".-") if m_of else ""),
            "fecha": (m_of.group(3) or "") if m_of else "",
            "tema": re.sub(r"\s+", " ", tema).strip()[:300],
            "consultante": parte("CONSULTANTE", r"CONSULTAS?|OFICIO\s*N[º°o]?|PRONUNCIAMIENTOS?")[:250],
            "consulta": parte(r"CONSULTAS?", r"PRONUNCIAMIENTOS?")[:3000],
            "pronunciamiento": parte(r"PRONUNCIAMIENTOS?", r"(?!)")[:6000],
            "texto": t[:9000],
        })
    return salida


def extractos_pge(novedades: list[dict]) -> int:
    """Descarga el PDF de cada edición con extractos de pronunciamientos de la PGE y guarda su
    texto en data/pge/{id}.json, dividido en pronunciamientos cuando es posible."""
    PGE_DIR.mkdir(parents=True, exist_ok=True)
    hechos = 0
    for n in novedades:
        if n.get("categoria") != "pge" or not re.search(r"extracto|pronunciamiento", f"{n.get('tipo') or ''} {n.get('texto') or ''}", re.I):
            continue
        destino = PGE_DIR / f"{n['id']}.json"
        if not n.get("pdf"):
            continue
        if destino.exists():
            try:
                previo = json.loads(destino.read_text(encoding="utf-8"))
                if previo.get("formato") != PGE_FORMATO:
                    previo["pronunciamientos"] = dividir_pronunciamientos("\n".join(previo.get("paginas", [])))
                    previo["formato"] = PGE_FORMATO
                    destino.write_text(json.dumps(previo, ensure_ascii=False, indent=1), encoding="utf-8")
                n["pronunciamientos"] = len(previo.get("pronunciamientos", []))
                continue
            except Exception as e:  # noqa: BLE001
                log(f"  ! Extracto PGE {n['edicion']}: {e}")
        try:
            paginas = paginas_pdf(descargar(n["pdf"], intentos=2, timeout=60))
        except Exception as e:  # noqa: BLE001
            # Si el servidor de PDF no responde, no se insiste con el resto en esta ejecución.
            log(f"  ! Extracto PGE {n['edicion']}: {e}")
            break
        # Sección de la Procuraduría: desde la primera página (tras el sumario) que la menciona.
        ini = next((i for i, p in enumerate(paginas) if i > 0 and re.search(r"PROCURADUR[ÍI]A\s+GENERAL\s+DEL\s+ESTADO", p)
                    and re.search(r"pronunciamiento|consult", p, re.I)), 0)
        seccion = paginas[ini:]
        try:
            pron = dividir_pronunciamientos("\n".join(seccion))
        except Exception as e:  # noqa: BLE001
            log(f"  ! Extracto PGE {n['edicion']}: no se pudo dividir ({e})")
            pron = []
        destino.write_text(json.dumps({"id": n["id"], "edicion": n["edicion"], "fecha": n["fecha"], "titulo": n["texto"],
                                       "pdf": n["pdf"], "url": n.get("url", ""), "paginas": seccion[:120], "formato": PGE_FORMATO,
                                       "pronunciamientos": pron}, ensure_ascii=False, indent=1), encoding="utf-8")
        n["pronunciamientos"] = len(pron)
        log(f"  Extracto PGE {n['edicion']}: {len(seccion)} páginas, {len(pron)} pronunciamientos")
        hechos += 1
    return hechos


# ---------------------------------------------------------------- Contraloría

def normativa_contraloria(ambito: str = "1", criterio: str = "") -> list[dict]:
    log(f"Contraloría: consultando normativa vigente (ámbito {ambito} {criterio})…")
    cuerpo = json.dumps({"bl": "0", "aa": "0", "cr": criterio, "vi": "V", "am": ambito}).encode()
    crudo = descargar(CGE_BASE + "sistema/WFNormativa.aspx/ConsultaNormativa", datos=cuerpo,
                      cabeceras={"Content-Type": "application/json; charset=utf-8"})
    d = json.loads(crudo)["d"]
    salida = []
    for li in re.findall(r'<li style="padding:1em.*?</li>', d, re.S):
        tags = [limpiar(x) for x in re.findall(r"<span style='display:inline-block[^']*'>(.*?)</span>", li)]
        titulos = [limpiar(x) for x in re.findall(r"<div style='font-size:1.1em[^']*'>(.*?)</div>", li, re.S)]
        descr = [limpiar(x) for x in re.findall(r"<div style='color:#555[^']*'>(.*?)</div>", li, re.S)]
        info = [limpiar(x) for x in re.findall(r"<div><span style='color:#007936;'>.*?</span>(.*?)</div>", li)]
        enlaces = [html.unescape(x) for x in re.findall(r'href="([^"]+)"', li)]
        if not titulos:
            continue
        partes = []
        for i, t in enumerate(titulos):
            partes.append({
                "acuerdo": t,
                "descripcion": descr[i] if i < len(descr) else "",
                "tipo": tags[2 * i] if 2 * i < len(tags) else "",
                "anio": tags[2 * i + 1] if 2 * i + 1 < len(tags) else "",
                "vigencia": [x for x in info[2 * i: 2 * i + 2]],
            })
        texto_total = sin_tildes(" ".join(titulos + descr))
        salida.append({
            "id": hashlib.sha1(titulos[0].encode()).hexdigest()[:10],
            "partes": partes,
            "enlaces": [urllib.parse.urljoin(CGE_BASE, e) for e in enlaces],
            "contratacion": bool(re.search(r"contrat|control interno|bienes|obra|pertinencia|compensacion", texto_total)),
        })
    log(f"  {len(salida)} instrumentos vigentes")
    return salida


RE_PIE = re.compile(r"^(\s*Direcci[oó]n Nacional Jur[ií]dica.*|\s*P[aá]gina\s+\d+.*|\s*\d{1,3}\s*)$")
RE_NORMA = re.compile(r"^(\d{3}-\d{2})\s+(.+)$")
RE_GRUPO = re.compile(r"^(\d{3})\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ,]+)$")


def dividir_nci(texto: str) -> list[dict]:
    lineas = [l.rstrip() for l in texto.replace("\f", "\n").split("\n")]
    lineas = [l for l in lineas if not RE_PIE.match(l)]
    # El índice repite los títulos con puntos suspensivos; el cuerpo empieza después.
    inicio = 0
    for i, l in enumerate(lineas):
        if re.search(r"\.{5,}\s*\d+\s*$", l):
            inicio = i + 1
    normas: list[dict] = []
    grupo = ""
    actual = None
    for l in lineas[inicio:]:
        s = l.strip()
        mg = RE_GRUPO.match(s)
        if mg and len(s) < 90:
            grupo = f"{mg.group(1)} {mg.group(2).strip().capitalize()}"
            continue
        mn = RE_NORMA.match(s)
        if mn and len(s) < 160:
            actual = {"num": mn.group(1), "titulo": mn.group(2).strip().rstrip("."), "grupo": grupo, "lineas": []}
            normas.append(actual)
            continue
        if actual is not None:
            actual["lineas"].append(s)
    salida = []
    for n in normas:
        # Títulos largos que continúan en la línea siguiente (empieza en minúscula).
        cuerpo = n["lineas"]
        while cuerpo and cuerpo[0] and cuerpo[0][0].islower() and len(cuerpo[0]) < 90:
            n["titulo"] += " " + cuerpo.pop(0)
        salida.append({
            "id": n["num"],
            "num": n["num"],
            "titulo": n["titulo"],
            "grupo": n["grupo"],
            "texto": unir_parrafos(cuerpo),
        })
    return salida


def unir_parrafos(lineas: list[str]) -> str:
    parrafos: list[str] = []
    buf = ""
    for l in lineas:
        if not l:
            if buf:
                parrafos.append(buf)
                buf = ""
            continue
        if buf and (re.match(r"^[-•]\s", l) or (buf.endswith((".", ":", ";")) and (l[0].isupper() or re.match(r"^[a-z0-9]{1,3}[\).]", l)))):
            parrafos.append(buf)
            buf = l
        else:
            buf = (buf + " " + l).strip() if buf else l
    if buf:
        parrafos.append(buf)
    return "\n".join(re.sub(r"(\w)- (\w)", r"\1\2", p) for p in parrafos)


def normas_control_interno(instrumentos: list[dict]) -> dict | None:
    log("Contraloría: descargando Normas de Control Interno…")
    base = None
    reformas = []
    for ins in instrumentos:
        for i, p in enumerate(ins["partes"]):
            d = sin_tildes(p["descripcion"])
            if i == 0 and d.startswith("normas de control interno para las entidades"):
                base = ins
            elif "reformar las normas de control interno" in d or ("reforma" in d and "normas de control interno" in d and "instructivo" not in d):
                reformas.append((p, ins["enlaces"][-1] if ins["enlaces"] else ""))
    if not base:
        log("  ! No se encontró el acuerdo base de las NCI")
        return None
    # El acuerdo base suele tener 2 PDF: el acuerdo y las normas; se usa el que más normas produzca.
    mejor: list[dict] = []
    fuente = ""
    for url in base["enlaces"]:
        try:
            normas = dividir_nci(pdf_a_texto(descargar(url)))
        except Exception as e:  # noqa: BLE001
            log(f"  ! {url}: {e}")
            continue
        if len(normas) > len(mejor):
            mejor, fuente = normas, url
    if not mejor:
        return None
    notas = []
    # Reformas publicadas por acuerdo: se adjuntan a la norma afectada.
    for p, url in reformas:
        if p["acuerdo"] == base["partes"][0]["acuerdo"]:
            continue
        try:
            txt = pdf_a_texto(descargar(url))
        except Exception:  # noqa: BLE001
            txt = ""
        parte = txt.split("ACUERDA", 1)[-1] if txt else ""
        operativo = unir_parrafos([l.strip() for l in parte.split("DISPOSICI")[0].splitlines()]).strip(": \n")
        afectadas = sorted(set(re.findall(r"\b\d{3}-\d{2}\b", p["descripcion"] + " " + operativo)))
        notas.append({"acuerdo": p["acuerdo"], "vigencia": p["vigencia"], "normas": afectadas,
                      "texto": operativo[:4000], "url": url})
        sustitucion = re.search(r"sustituyendo el contenido del inciso (?:último|final) por el siguiente texto:\s*[“\"](.+?)[”\"]",
                                operativo, re.S)
        for n in mejor:
            if n["num"] in afectadas:
                reforma = {"acuerdo": p["acuerdo"], "texto": operativo[:4000], "vigencia": p["vigencia"], "url": url}
                if sustitucion and len(afectadas) == 1:
                    parrafos = n["texto"].split("\n")
                    reforma["incisoAnterior"] = parrafos[-1]
                    parrafos[-1] = sustitucion.group(1).strip()
                    n["texto"] = "\n".join(parrafos)
                    reforma["aplicada"] = True
                n.setdefault("reformas", []).append(reforma)
    log(f"  {len(mejor)} normas, {len(notas)} reformas")
    return {
        "id": "nci",
        "titulo": "Normas de Control Interno",
        "subtitulo": base["partes"][0]["descripcion"].capitalize(),
        "instrumento": base["partes"][0]["acuerdo"],
        "vigencia": base["partes"][0]["vigencia"],
        "reformas": notas,
        "fuente": fuente,
        "tipoUnidad": "norma",
        "articulos": mejor,
        "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


# ------------------------------------------------- PDF oficiales del SERCOP

RE_ENLACE_PDF = re.compile(r'href=["\']([^"\']+?/wp-content/uploads/(\d{4})/(\d{2})/[^"\']+?\.pdf)["\']', re.I)


def pdf_mas_reciente(fav: dict) -> str:
    """Busca en la página de normativa del SERCOP el PDF más reciente del documento."""
    url = fav["pdf"]
    if not fav.get("pagina") or not fav.get("patronPdf"):
        return url
    try:
        pagina = descargar(fav["pagina"], intentos=1, timeout=40).decode("utf-8", errors="ignore")
    except Exception as e:  # noqa: BLE001
        log(f"  página {fav['pagina']}: {e}")
        return url
    patron = re.compile(fav["patronPdf"], re.I)
    actual = re.search(r"/uploads/(\d{4})/(\d{2})/", url)
    mejor = (actual.group(1) + actual.group(2)) if actual else ""
    for m in RE_ENLACE_PDF.finditer(pagina):
        enlace = urllib.parse.urljoin(fav["pagina"], html.unescape(m.group(1)))
        if patron.search(enlace.rsplit("/", 1)[-1]) and m.group(2) + m.group(3) > mejor:
            mejor, url = m.group(2) + m.group(3), enlace
    return url


MESES = {m: i + 1 for i, m in enumerate(["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                                        "septiembre", "octubre", "noviembre", "diciembre"])}
ROMANOS = {r: i + 1 for i, r in enumerate(["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"])}
RE_REFORMA = re.compile(r"[úu]ltima\s+(?:reforma|modificaci[oó]n)\s*:?[\s\S]{0,90}?"
                        r"(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|\d{1,2}-[IVX]{1,4}-\d{4}|"
                        r"\d{1,2}\s+de\s+[a-záéíóú]+\s+de(?:l)?\s+\d{4})", re.I)


def fecha_ultima_reforma(pdf: bytes) -> str:
    """Fecha ISO de la 'Última reforma' que declara el propio PDF (primeras páginas)."""
    try:
        texto = re.sub(r"\s+", " ", pdf_a_texto(pdf)[:8000])
    except Exception:  # noqa: BLE001
        return ""
    m = RE_REFORMA.search(texto)
    if not m:
        return ""
    f = m.group(1)
    try:
        if re.match(r"\d{4}-", f):
            a, mes, d = f.split("-")
        elif "de" in f:
            p = f.split()
            d, mes, a = p[0], MESES.get(sin_tildes(p[2]), 0), p[-1]
        elif re.search(r"[IVX]", f):
            d, r, a = f.split("-")
            mes = ROMANOS.get(r.upper(), 0)
        else:
            d, mes, a = re.split(r"[-/.]", f)
        return f"{int(a):04d}-{int(mes):02d}-{int(d):02d}" if int(mes) else ""
    except ValueError:
        return ""


_CGE_CACHE: dict[tuple[str, str], list[dict]] = {}


def normativa_contraloria_cache(ambito: str, criterio: str) -> list[dict]:
    clave = (ambito, criterio)
    if clave not in _CGE_CACHE:
        _CGE_CACHE[clave] = normativa_contraloria(ambito, criterio)
    return _CGE_CACHE[clave]


def pdf_edicion_ro(ro: dict) -> str:
    """Enlace directo al PDF de una edición del Registro Oficial ({'edicion': 'Cuarto Suplemento No. 73', 'fecha': 'AAAA-MM-DD'})."""
    n = {"edicion": ro["edicion"], "fecha": ro["fecha"]}
    url = buscar_pdf(leer("ro-pdf.json", {}), n)
    if not url:
        pdfs_ediciones([n])
        url = n.get("pdf", "")
    return url


def pdf_de_fichas(fav: dict) -> str:
    """Enlace al PDF más reciente publicado en las fichas de un repositorio (p. ej. DSpace):
    el nombre del archivo debe cumplir «patronPdf»; gana el que menciona el año más reciente."""
    mejor, url = (-1, -1), ""
    patron = re.compile(fav.get("patronPdf") or r"\.pdf$", re.I)
    for k, ficha in enumerate(fav.get("fichas") or []):
        archivos = archivos_dspace(ficha)
        if not archivos:   # ficha HTML clásica con enlaces directos a .pdf
            try:
                pagina = descargar(ficha, intentos=2, timeout=60).decode("utf-8", errors="ignore")
                for m in re.finditer(r'href=["\']([^"\']+?\.pdf)(?:\?[^"\']*)?["\']', pagina, re.I):
                    enlace = urllib.parse.urljoin(ficha, html.unescape(m.group(1)))
                    archivos.append((urllib.parse.unquote(enlace.rsplit("/", 1)[-1]), enlace))
            except Exception as e:  # noqa: BLE001
                log(f"  ficha {ficha}: {e}")
        log(f"  ficha {ficha}: {len(archivos)} archivos · " + " | ".join(n for n, _ in archivos[:6]))
        for nombre, enlace in archivos:
            nombre = unicodedata.normalize("NFC", nombre)
            if not patron.search(nombre):
                continue
            anios = [int(x) for x in re.findall(r"20\d\d", nombre)]
            clave = (max(anios) if anios else 0, -k)
            if clave > mejor:
                mejor, url = clave, enlace
    return url


def archivos_dspace(ficha: str) -> list[tuple[str, str]]:
    """Archivos (nombre, enlace de descarga) de un ítem DSpace 7 a partir de su ficha /handle/...,
    usando la API REST pública del repositorio."""
    m = re.search(r"^(https?://[^/]+)/handle/(\d+/\d+)", ficha)
    if not m:
        return []
    base, handle = m.groups()
    cab = {"Accept": "application/json"}
    try:
        item = json.loads(descargar(f"{base}/server/api/pid/find?id=hdl:{handle}", cabeceras=cab, intentos=2, timeout=60))
        bundles = json.loads(descargar(item["_links"]["bundles"]["href"] + "?embed=bitstreams&size=50", cabeceras=cab, intentos=2, timeout=60))
    except Exception as e:  # noqa: BLE001
        log(f"  API DSpace {ficha}: {e}")
        return []
    salida = []
    for b in bundles.get("_embedded", {}).get("bundles", []):
        if b.get("name") != "ORIGINAL":
            continue
        for bs in b.get("_embedded", {}).get("bitstreams", {}).get("_embedded", {}).get("bitstreams", []):
            enlace = bs.get("_links", {}).get("content", {}).get("href")
            if enlace:
                salida.append((bs.get("name", ""), enlace))
    return salida


def candidatos_pdf(fav: dict) -> list[tuple[str, str]]:
    """Fuentes oficiales del PDF en orden: portal del SERCOP, la base legal de la Contraloría
    y la edición del Registro Oficial donde se publicó (normas sin texto consolidado)."""
    salida = []
    if fav.get("fichas"):
        url = pdf_de_fichas(fav)
        if url:
            salida.append((urllib.parse.urlparse(url).hostname.removeprefix("www."), url))
        else:
            log("  fichas: no se encontró un PDF que cumpla el patrón")
    if fav.get("pdf"):
        host = urllib.parse.urlparse(fav["pdf"]).hostname or ""
        salida.append(("SERCOP" if "compraspublicas" in host else host.removeprefix("www."), pdf_mas_reciente(fav)))
    cge = fav.get("contraloria")
    if cge:
        try:
            objetivo = sin_tildes(cge["titulo"]).strip()
            for it in normativa_contraloria_cache(cge.get("ambito", "2"), cge.get("criterio", "")):
                if cge.get("exacto"):
                    ok = any(sin_tildes(p["descripcion"]).strip() == objetivo or sin_tildes(p["acuerdo"]).strip() == objetivo for p in it["partes"])
                else:
                    ok = objetivo in sin_tildes(" ".join(p["descripcion"] + " " + p["acuerdo"] for p in it["partes"]))
                if ok and it["enlaces"]:
                    salida.append(("Contraloría", it["enlaces"][0]))
                    break
            else:
                log(f"  Contraloría: no se encontró «{cge['titulo']}» en la normativa vigente")
        except Exception as e:  # noqa: BLE001
            log(f"  Contraloría: {e}")
    ro = fav.get("fuenteRO")
    if ro:
        try:
            url = pdf_edicion_ro(ro)
            if url:
                salida.append(("Registro Oficial", url))
            else:
                log(f"  Registro Oficial: sin enlace al PDF de {ro['edicion']} ({ro['fecha']})")
        except Exception as e:  # noqa: BLE001
            log(f"  Registro Oficial: {e}")
    return salida


SUBIR = DATA / "subir"
VERSIONES = DATA / "versiones"
AVISO = RAIZ / "aviso-revision.md"   # lo usa el flujo de GitHub para avisar al administrador


def ahora_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def pdfs_subidos(ids: set[str] | None = None) -> dict[str, list[tuple[Path, bytes, dict]]]:
    """PDF dejados en data/subir/ (desde la app o desde GitHub). Si traen un .json al lado
    con los datos de la consulta (URL, fecha, nombre), se conservan."""
    salida: dict[str, list[tuple[Path, bytes, dict]]] = {}
    for ruta in sorted(SUBIR.glob("*.pdf")) + sorted(SUBIR.glob("*.PDF")):
        datos = ruta.read_bytes()
        meta = {}
        lado = ruta.with_suffix(".json")
        if lado.exists():
            try:
                meta = json.loads(lado.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                meta = {}
        doc = meta.get("documento")
        if doc not in (ids or {"losncp", "rglosncp"}):
            try:
                inicio = sin_tildes(re.sub(r"\s+", " ", pdf_a_texto(datos)[:4000]))
            except Exception as e:  # noqa: BLE001
                log(f"Subido {ruta.name}: no se pudo leer ({e})")
                continue
            cabecera = inicio[:1500]
            doc = None
            if "contratacion publica" in inicio:
                doc = "rglosncp" if "reglamento" in cabecera else "losncp" if "ley organica del sistema nacional" in cabecera else None
        if not doc:
            log(f"Subido {ruta.name}: no se reconoce como LOSNCP ni RGLOSNCP; se deja sin usar")
            continue
        log(f"Subido {ruta.name}: reconocido como {doc.upper()}")
        salida.setdefault(doc, []).append((ruta, datos, meta))
    return salida


RE_VIGENCIA = re.compile(r"^\s*((?:normativa|estado|vigencia|vigente desde|[úu]ltima\s+(?:reforma|modificaci[oó]n))\s*:\s*[^\n]{3,90})", re.I | re.M)


def datos_vigencia(pdf: bytes) -> str:
    """Datos de vigencia o última reforma que declara el propio documento (primeras líneas)."""
    try:
        texto = pdf_a_texto(pdf)[:5000]
    except Exception:  # noqa: BLE001
        return ""
    vistos = []
    for m in RE_VIGENCIA.finditer(texto):
        t = re.sub(r"\s+", " ", m.group(1)).strip()
        if t not in vistos:
            vistos.append(t)
    return " · ".join(vistos[:4])


def evidencia_ro(fav: dict, reforma: str, novedades: list[dict]) -> list[dict]:
    """Publicaciones del Registro Oficial sobre el documento (p. ej. Decreto 193 y sus reformas).
    'coincide' indica que la fecha de la publicación está a 3 días o menos de la reforma declarada."""
    patron = fav.get("controlRO") or fav.get("alertaReforma")
    if not patron:
        return []
    re_ctl = re.compile(patron, re.I)
    salida = []
    for n in novedades:
        if not re_ctl.search(n.get("texto", "")):
            continue
        coincide = False
        if reforma and n.get("fecha"):
            try:
                coincide = abs((datetime.fromisoformat(n["fecha"]) - datetime.fromisoformat(reforma)).days) <= 3
            except ValueError:
                pass
        salida.append({"fecha": n["fecha"], "edicion": n.get("edicion", ""), "texto": n["texto"][:220],
                       "url": n.get("url", ""), "pdf": n.get("pdf", ""), "coincide": coincide})
    salida.sort(key=lambda x: x["fecha"], reverse=True)
    return salida[:12]


def archivar(fav: dict, datos: bytes, meta: dict, estado: str) -> dict:
    sha = hashlib.sha256(datos).hexdigest()
    hoy = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    ruta = VERSIONES / fav["id"] / f"{hoy}-{sha[:10]}.pdf"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_bytes(datos)
    entrada = {
        "sha256": sha, "archivo": str(ruta.relative_to(RAIZ)), "bytes": len(datos),
        "nombre": meta.get("nombre") or "", "url": meta.get("url") or "", "origen": meta.get("origen") or "",
        "consultado": meta.get("consultado") or ahora_iso(), "detectado": ahora_iso(),
        "reforma": fecha_ultima_reforma(datos) or meta.get("reforma") or "", "vigencia": datos_vigencia(datos), "estado": estado,
    }
    log(f"  -> versión {estado}: {entrada['archivo']} (reforma {entrada['reforma'] or '?'})")
    return entrada


def documentos_oficiales(fuentes: dict, novedades: list[dict]) -> dict:
    """LOSNCP y RGLOSNCP con historial de versiones.

    Cada PDF distinto (por SHA-256) se guarda en data/versiones/ con la fecha de consulta, la URL,
    el nombre del archivo y la vigencia que declara. Una versión nueva NO reemplaza a la vigente:
    queda 'pendiente' hasta que el administrador la verifique desde la app (data/aprobaciones.json).
    """
    versiones = leer("versiones.json", {})
    oficial = leer("oficial.json", {})
    aprobaciones = leer("aprobaciones.json", {})
    subidos = pdfs_subidos({f["id"] for f in fuentes["favoritos"] if f.get("modo") == "importar"})
    usados: list[Path] = []
    nuevas_pendientes = []
    for fav in fuentes["favoritos"]:
        if fav.get("modo") != "importar":
            continue
        fid = fav["id"]
        lista = versiones.setdefault(fid, [])
        # Primera ejecución: la copia publicada hasta ahora pasa a ser la versión vigente.
        actual = DATA / "oficial" / f"{fid}.pdf"
        if not lista and fid in oficial and actual.exists():
            o = oficial[fid]
            e = archivar(fav, actual.read_bytes(), {"origen": o.get("origen"), "url": o.get("url"),
                                                    "nombre": (o.get("url") or "").rsplit("/", 1)[-1],
                                                    "consultado": o.get("descargado")}, "vigente")
            e["verificado"] = o.get("descargado") or ahora_iso()
            lista.append(e)

        candidatos = []
        for origen, url in candidatos_pdf(fav):
            log(f"{fav['sigla']} ({origen}): {url}")
            try:
                datos = descargar(url, intentos=1 if origen == "SERCOP" else 5, timeout=40 if origen == "SERCOP" else 120)
            except Exception as e:  # noqa: BLE001
                log(f"  ! {e}")
                continue
            if not datos.startswith(b"%PDF"):
                log("  ! la respuesta no es un PDF")
                continue
            meta = {"origen": origen, "url": url, "nombre": url.rsplit("/", 1)[-1].split("?")[0]}
            if origen == "Registro Oficial":
                meta["reforma"] = fav.get("ultimaReforma") or fav["fuenteRO"]["fecha"]
                meta["nombre"] = f"{fav['fuenteRO']['edicion']} ({fav['fuenteRO']['fecha']}).pdf"
            candidatos.append((datos, meta))
        for ruta_s, datos, meta in subidos.get(fid, []):
            candidatos.append((datos, {"origen": meta.get("origen") or "Carga manual", "url": meta.get("url") or "",
                                       "nombre": meta.get("nombre") or ruta_s.name, "consultado": meta.get("consultado")}))
            usados += [ruta_s, ruta_s.with_suffix(".json")]

        for datos, meta in candidatos:
            sha = hashlib.sha256(datos).hexdigest()
            conocida = next((v for v in lista if v["sha256"] == sha), None)
            if conocida:
                conocida["ultima_consulta"] = meta.get("consultado") or ahora_iso()
                log(f"  sin cambios ({meta['origen']}): coincide con la versión {conocida['estado']}")
                continue
            hay_vigente = any(v["estado"] == "vigente" for v in lista)
            e = archivar(fav, datos, meta, "pendiente" if hay_vigente else "vigente")
            if not hay_vigente:
                e["verificado"] = ahora_iso()
            lista.append(e)
            if e["estado"] == "pendiente":
                nuevas_pendientes.append((fav, e))

        # Decisiones del administrador tomadas en la app.
        for v in lista:
            a = aprobaciones.get(v["sha256"])
            if not a or v["estado"] != "pendiente":
                continue
            if a.get("accion") == "verificar":
                for otra in lista:
                    if otra["estado"] == "vigente":
                        otra["estado"] = "anterior"
                        otra["reemplazada"] = a.get("fecha") or ahora_iso()
                v["estado"] = "vigente"
                v["verificado"] = a.get("fecha") or ahora_iso()
                log(f"{fav['sigla']}: versión {v['sha256'][:10]} verificada por el administrador")
            elif a.get("accion") == "descartar":
                v["estado"] = "descartada"
                v["descartada"] = a.get("fecha") or ahora_iso()
                log(f"{fav['sigla']}: versión {v['sha256'][:10]} descartada por el administrador")

        for v in lista:
            v["ro"] = evidencia_ro(fav, v.get("reforma", ""), novedades)

        # Lo que cargan los equipos es siempre la versión vigente (verificada).
        vig = [v for v in lista if v["estado"] == "vigente"]
        if vig:
            v = vig[-1]
            datos = (RAIZ / v["archivo"]).read_bytes()
            if not actual.exists() or hashlib.sha256(actual.read_bytes()).hexdigest() != v["sha256"]:
                actual.parent.mkdir(parents=True, exist_ok=True)
                actual.write_bytes(datos)
            oficial[fid] = {"url": v["url"] or fav.get("pdf", ""), "sha256": v["sha256"], "bytes": v["bytes"],
                            "archivo": f"data/oficial/{fid}.pdf", "origen": v["origen"], "reforma": v["reforma"],
                            "descargado": v.get("consultado"), "verificado": v.get("verificado"),
                            "pendientes": sum(1 for x in lista if x["estado"] == "pendiente")}

    for ruta_s in usados:
        ruta_s.unlink(missing_ok=True)
    guardar("versiones.json", versiones)
    if oficial:
        guardar("oficial.json", oficial)
    if nuevas_pendientes:
        lineas = ["Se detectó una versión nueva que **no** se ha dado por válida. La app sigue usando la versión vigente hasta que la verifiques.", ""]
        for fav, e in nuevas_pendientes:
            anterior = next((v for v in reversed(versiones[fav["id"]]) if v["estado"] == "vigente"), {})
            lineas += [f"### {fav['sigla']} · {fav['titulo']}",
                       f"- Fuente: {e['origen']} — {e['url'] or 'sin URL'}",
                       f"- Archivo: `{e['nombre']}` · consultado {e['consultado']}",
                       f"- SHA-256 nuevo: `{e['sha256']}`",
                       f"- SHA-256 vigente: `{anterior.get('sha256', '—')}`",
                       f"- Última reforma que declara el documento: {e['reforma'] or 'no detectada'} (vigente: {anterior.get('reforma') or '—'})",
                       f"- Datos de vigencia del documento: {e['vigencia'] or '—'}",
                       f"- PDF nuevo: {e['archivo']} · PDF vigente: {anterior.get('archivo', '—')}"]
            ro = [r for r in e.get("ro", []) if r["coincide"]] or e.get("ro", [])[:3]
            lineas.append("- Registro Oficial: " + ("; ".join(f"{r['fecha']} {r['edicion']} — {r['texto'][:120]} ({r['url']})" for r in ro) if ro else "sin publicaciones relacionadas detectadas"))
            lineas.append("")
        lineas.append("Revisa el documento oficial y marca la versión como **verificada** o **descartada** en la app (Favoritos → documento → Versiones).")
        AVISO.write_text("\n".join(lineas), encoding="utf-8")
    return oficial


# ---------------------------------------------------------------------- main

def main() -> int:
    DATA.mkdir(exist_ok=True)
    estado = {}
    try:
        novedades = actualizar_registro_oficial()
        try:
            pdfs_ediciones(novedades)
        except Exception as e:  # noqa: BLE001
            log(f"! PDF de ediciones: {e}")
        try:
            extractos_pge(novedades)
        except Exception as e:  # noqa: BLE001
            import traceback
            log(f"! Extractos PGE: {e}\n{traceback.format_exc()}")
        guardar("novedades.json", {"items": novedades})
        try:
            import ro_textos  # resoluciones, decretos y acuerdos para consulta del conector de Claude
            estado["textos_ro"] = {"ok": True, "nuevos": ro_textos.textos_ro(novedades, descargar, log)}
        except Exception as e:  # noqa: BLE001
            import traceback
            log(f"! Textos del Registro Oficial: {e}\n{traceback.format_exc()}")
        estado["registro_oficial"] = {"ok": True, "items": len(novedades)}
    except Exception as e:  # noqa: BLE001
        log(f"! Registro Oficial: {e}")
        estado["registro_oficial"] = {"ok": False, "error": str(e)}
    try:
        cge = normativa_contraloria()
        guardar("contraloria.json", {"items": cge})
        estado["contraloria"] = {"ok": True, "items": len(cge)}
        nci = normas_control_interno(cge)
        if nci:
            guardar("docs/nci.json", nci)
            estado["nci"] = {"ok": True, "normas": len(nci["articulos"])}
    except Exception as e:  # noqa: BLE001
        log(f"! Contraloría: {e}")
        estado["contraloria"] = {"ok": False, "error": str(e)}
    try:
        fuentes = json.loads((DATA / "fuentes.json").read_text(encoding="utf-8"))
        oficial = documentos_oficiales(fuentes, leer("novedades.json", {}).get("items", []))
        estado["sercop"] = {"ok": bool(oficial), "documentos": sorted(oficial)}
    except Exception as e:  # noqa: BLE001
        log(f"! SERCOP: {e}")
        estado["sercop"] = {"ok": False, "error": str(e)}
    guardar("meta.json", {"actualizado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "fuentes": estado})
    return 0 if any(v.get("ok") for v in estado.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
