#!/usr/bin/env python3
"""Descarga los temas de salud de MedlinePlus en español (Biblioteca Nacional de Medicina de EE. UU.)
y genera salud/conocimiento/temas.json para el asesor interno de la app Salud Familiar.

MedlinePlus publica a diario un archivo XML con todos sus temas de salud (dominio público).
Si algo falla se conserva el archivo anterior y el script termina sin error.
"""
import html
import json
import os
import re
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date

INDICE = 'https://medlineplus.gov/xml.html'
BASE = 'https://medlineplus.gov/xml/'
SALIDA = os.path.join(os.path.dirname(__file__), '..', 'salud', 'conocimiento', 'temas.json')
UA = {'User-Agent': 'SaludFamiliar-actualizador/1.0'}
MAX_RES = 1400


def bajar(url, destino=None):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        if destino is None:
            return r.read().decode('utf-8', 'replace')
        with open(destino, 'wb') as f:
            while True:
                b = r.read(1 << 20)
                if not b:
                    break
                f.write(b)
    return destino


def texto(h):
    """Convierte el HTML del resumen en texto plano legible."""
    h = html.unescape(h or '')
    h = re.sub(r'(?i)<\s*li[^>]*>', '\n- ', h)
    h = re.sub(r'(?i)<\s*(br|/p|/ul|/ol|/h\d)[^>]*>', '\n', h)
    h = re.sub(r'<[^>]+>', '', h)
    h = html.unescape(h)
    h = re.sub(r'[ \t\r\f\v]+', ' ', h)
    h = re.sub(r'\n\s*', '\n', h).strip()
    return h


def recortar(t, n=MAX_RES):
    if len(t) <= n:
        return t
    t = t[:n]
    corte = max(t.rfind('. '), t.rfind('\n'))
    return (t[:corte + 1] if corte > n * 0.6 else t.rsplit(' ', 1)[0]).strip() + ' …'


def procesar(ruta):
    temas = []
    fecha = None
    for ev, el in ET.iterparse(ruta, events=('start', 'end')):
        if ev == 'start' and el.tag == 'health-topics' and fecha is None:
            fecha = el.get('date-generated')
        if ev != 'end' or el.tag != 'health-topic':
            continue
        if (el.get('language') or '').lower() in ('spanish', 'español', 'es'):
            titulo = (el.get('title') or '').strip()
            url = (el.get('url') or '').strip()
            if titulo and url.startswith('https://'):
                tema = {
                    't': titulo,
                    'u': url,
                    'a': sorted({(x.text or '').strip() for x in el.findall('also-called') if (x.text or '').strip()}),
                    'g': sorted({(x.text or '').strip() for x in el.findall('group') if (x.text or '').strip()}),
                    'r': recortar(texto(el.findtext('full-summary') or el.get('meta-desc') or '')),
                }
                if tema['r']:
                    temas.append(tema)
        el.clear()
    temas.sort(key=lambda x: x['t'].lower())
    return temas, fecha


def main():
    ruta = sys.argv[1] if len(sys.argv) > 1 else None
    tmp = None
    try:
        if not ruta:
            idx = bajar(INDICE)
            nombres = sorted(set(re.findall(r'mplus_topics_(\d{4}-\d{2}-\d{2})\.xml', idx)))
            if not nombres:
                raise RuntimeError('No se encontró el archivo de temas en el índice de MedlinePlus.')
            url = BASE + 'mplus_topics_' + nombres[-1] + '.xml'
            print('Descargando', url)
            tmp = tempfile.NamedTemporaryFile(suffix='.xml', delete=False).name
            ruta = bajar(url, tmp)
        temas, fecha = procesar(ruta)
        if len(temas) < (1 if len(sys.argv) > 1 else 300):
            raise RuntimeError('Muy pocos temas en español (%d); se conserva la versión anterior.' % len(temas))
        os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
        nuevo = {'fuente': 'MedlinePlus en español, Biblioteca Nacional de Medicina de EE. UU. (dominio público)',
                 'fecha': date.today().isoformat(), 'generado': fecha, 'temas': temas}
        previo = None
        if os.path.exists(SALIDA):
            try:
                with open(SALIDA, encoding='utf-8') as f:
                    previo = json.load(f)
            except Exception:
                previo = None
        if previo and previo.get('temas') == temas:
            print('Temas sin cambios (%d).' % len(temas))
            return
        with open(SALIDA, 'w', encoding='utf-8') as f:
            json.dump(nuevo, f, ensure_ascii=False, separators=(',', ':'))
        print('Guardados %d temas de salud en español.' % len(temas))
    except Exception as e:  # nunca romper la publicación del sitio
        print('AVISO: no se actualizaron los temas de salud:', e)
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)


if __name__ == '__main__':
    main()
