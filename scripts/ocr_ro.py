"""Convierte en documento de la app una norma del Registro Oficial publicada como imagen (sin texto).

Uso (requiere poppler-utils y tesseract-ocr con idioma español):
    python3 scripts/ocr_ro.py <pdf de la edición> <página inicial> <página final> <salida.json> <id> <titulo> <instrumento> <fecha> <fuente>

Ejemplo (Acuerdo MDT-2025-105, páginas 2 a 8 del Tercer Suplemento del R.O. 110):
    python3 scripts/ocr_ro.py ro110.pdf 2 8 data/docs/mdt-2025-105.json mdt-2025-105 \
        "Norma para la certificación de sustitutos directos de personas con discapacidad" \
        "Acuerdo Ministerial MDT-2025-105 · Tercer Suplemento del R.O. 110, 26-ago-2025" 2025-08-26 <url del PDF>

Las ediciones del Registro Oficial no cambian: el resultado se guarda una vez en data/docs/.
"""
import json
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

# Errores típicos del reconocimiento óptico en estos documentos.
CORRECCIONES = [
    (r"\bEnel\b", "En el"), (r"\bParaelcaso\b", "Para el caso"), (r"\bPara elcaso\b", "Para el caso"),
    (r"\bIvomne\b", "Ivonne"), (r"Mandato Constituyente \$8", "Mandato Constituyente 8"),
    (r"\(0 SBU\)", "(20 SBU)"), (r"^1\) Por terminación", "i) Por terminación"),
    (r"^3\) Cuando la calificación", "j) Cuando la calificación"), (r"^ID\) ", "l) "),
    (r"literal 1\) del presente", "literal l) del presente"), (r"\bCAPÍTULO I[lI]M?\s*\]?\s*$", None),
]
ORD = r"(PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|SÉPTIMA|OCTAVA|NOVENA|DÉCIMA|ÚNICA)"
ABREV = {"GENERAL": "DG", "TRANSITORIA": "DT", "DEROGATORIA": "DD", "FINAL": "DF", "REFORMATORIA": "DR"}


def ocr(pdf: str, ini: int, fin: int) -> list[str]:
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["pdftoppm", "-f", str(ini), "-l", str(fin), "-r", "300", "-gray", pdf, f"{tmp}/p"], check=True)
        paginas = []
        for img in sorted(Path(tmp).glob("p-*.pgm")):
            subprocess.run(["tesseract", str(img), str(img.with_suffix("")), "-l", "spa", "--psm", "1"],
                           check=True, capture_output=True)
            paginas.append(img.with_suffix(".txt").read_text(encoding="utf-8"))
        return paginas


def limpiar_linea(l: str) -> str:
    l = l.strip()
    if re.search(r"Suplemento N\S* \d+ - Registro Oficial|Registro Oficial - \S+ Suplemento N", l):
        return ""
    for pat, rep in CORRECCIONES:
        if rep is None:
            continue
        l = re.sub(pat, rep, l)
    return l


def parrafos(lineas: list[str]) -> str:
    out, buf = [], ""
    for l in lineas:
        if not l:
            if buf:
                out.append(buf)
                buf = ""
            continue
        buf = (buf[:-1] + l) if buf.endswith("-") else (buf + " " + l if buf else l)
    if buf:
        out.append(buf)
    return "\n".join(out)


def dividir(texto: str) -> tuple[str, list[dict]]:
    lineas = [limpiar_linea(l) for l in texto.splitlines()]
    unidades, actual, grupo, disp, preambulo = [], None, "", None, []
    i = 0
    while i < len(lineas):
        l = lineas[i]
        mc = re.match(r"^CAP[ÍI]TULO\s+([IVX1lM]+)\b", l)
        if mc:
            nombres = []
            while i + 1 < len(lineas) and lineas[i + 1] and lineas[i + 1].isupper():
                nombres.append(lineas[i + 1])
                i += 1
            num = mc.group(1).replace("l", "I").replace("1", "I").replace("IM", "III")
            grupo = f"Capítulo {num} · " + " ".join(nombres).capitalize()
            i += 1
            continue
        md = re.match(r"^DISPOSICI[OÓ]N(?:ES)?\s+(GENERAL|TRANSITORIA|DEROGATORIA|FINAL|REFORMATORIA)", l)
        if md:
            disp = ABREV[md.group(1)]
            grupo = l.capitalize()
            i += 1
            continue
        ma = re.match(r"^Art[íi]culo\s+(\d+)\.\s*(.*)$", l)
        mo = re.match(rf"^{ORD}\.\s*(.*)$", l) if disp else None
        if ma or mo:
            if actual:
                unidades.append(actual)
            if ma:
                disp = None
                resto = ma.group(2)
                mt = re.match(r"^([^.]{3,90})\.\s*(.*)$", resto)
                actual = {"id": f"art-{ma.group(1)}", "num": f"Art. {ma.group(1)}", "titulo": mt.group(1) if mt else "",
                          "grupo": grupo, "lineas": [mt.group(2) if mt else resto]}
            else:
                o = mo.group(1).capitalize()
                actual = {"id": f"{disp}-{o}".lower(), "num": f"{disp} {o}", "titulo": "", "grupo": grupo, "lineas": [mo.group(2)]}
            i += 1
            continue
        if re.match(r"^Dado en la ciudad", l):
            if actual:
                actual["lineas"].append("")
                actual["lineas"].append(l)
            i += 1
            continue
        if actual:
            actual["lineas"].append(l)
        else:
            preambulo.append(l)
        i += 1
    if actual:
        unidades.append(actual)
    for u in unidades:
        u["texto"] = parrafos(u.pop("lineas"))
        # Firma y pie de la edición al final de la última unidad.
        u["texto"] = re.split(r"\n(?:“?\w*amente por:|Firmado electr)", u["texto"])[0].strip()
    return parrafos(preambulo), unidades


def main() -> None:
    pdf, ini, fin, salida, ident, titulo, instrumento, fecha, fuente = sys.argv[1:10]
    texto = "\n".join(ocr(pdf, int(ini), int(fin)))
    pre, unidades = dividir(texto)
    if pre:
        unidades.insert(0, {"id": "preambulo", "num": "Preámbulo", "titulo": "Considerandos", "grupo": "", "texto": pre})
    doc = {
        "id": ident, "titulo": titulo, "instrumento": instrumento, "version": fecha, "fuente": fuente,
        "tipoUnidad": "articulo", "ocr": True,
        "nota": "Texto obtenido por reconocimiento óptico (OCR) del PDF oficial del Registro Oficial, que se publicó como imagen. Ante cualquier duda, consulte el PDF.",
        "articulos": unidades, "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    Path(salida).write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(unidades)} unidades -> {salida}")


if __name__ == "__main__":
    main()
