/* Lectura de PDF oficiales en el propio dispositivo y división en artículos.
   No envía nada a ningún servidor: todo ocurre en el navegador. */
(function () {
  'use strict';

  const ORDINAL = '(PRIMER[AO]?|SEGUND[AO]|TERCER[AO]?|CUART[AO]|QUINT[AO]|SEXT[AO]|S[EÉ]PTIM[AO]|OCTAV[AO]|NOVEN[AO]|' +
    'D[EÉ]CIM[AO](?:\\s+(?:PRIMER[AO]?|SEGUND[AO]|TERCER[AO]?|CUART[AO]|QUINT[AO]|SEXT[AO]|S[EÉ]PTIM[AO]|OCTAV[AO]|NOVEN[AO]))?|' +
    'UND[EÉ]CIM[AO]|DUOD[EÉ]CIM[AO]|' +
    '(?:VIG|TRIG|CUADRAG|QUINCUAG)[EÉ]SIM[AO](?:\\s+(?:PRIMER[AO]?|SEGUND[AO]|TERCER[AO]?|CUART[AO]|QUINT[AO]|SEXT[AO]|S[EÉ]PTIM[AO]|OCTAV[AO]|NOVEN[AO]))?|' +
    '[ÚU]NIC[AO])';
  const RE_ART = /^(?:Art[íi]culo|ART[ÍI]CULO|Art\.|ART\.)\s*(\d+(?:\.\d+)*(?:\s*\.?\s*(?:bis|ter|qu[aá]ter|quinquies|sexies|septies|octies|nonies|decies)\b)?(?:\s*\(\d+\))?)\s*(?:\.\s*[-–—]|[-–—]|\.(?=\s+[A-ZÁÉÍÓÚÑ“"(])|:)\s*/;
  const RE_GRUPO = /^(LIBRO|T[ÍI]TULO|CAP[ÍI]TULO|SECCI[ÓO]N|PAR[ÁA]GRAFO|SUBSECCI[ÓO]N)\s+([IVXLCDM]+|\d+|[ÚU]NIC[OA]|PRIMER[OA]|SEGUND[OA]|TERCER[OA]|CUART[OA]|QUINT[OA]|SEXT[OA]|S[EÉ]PTIM[OA]|OCTAV[OA]|NOVEN[OA]|D[EÉ]CIM[OA])\b\.?\s*(.*)$/i;
  const RE_DISP = /^DISPOSICI[OÓ]N(?:ES)?\s+(GENERAL(?:ES)?|TRANSITORIA(?:S)?|DEROGATORIA(?:S)?|REFORMATORIA(?:S)?|FINAL(?:ES)?)\b/i;
  const RE_ORD = new RegExp('^' + ORDINAL + '\\s*\\.?\\s*[-–—.:]\\s*', 'i');
  const ABREV = { GENERAL: 'DG', TRANSITORIA: 'DT', DEROGATORIA: 'DD', REFORMATORIA: 'DR', FINAL: 'DF' };
  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const ROMANOS = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };

  function preparar() {
    if (!window.pdfjsLib) throw new Error('No se pudo cargar el lector de PDF.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    return window.pdfjsLib;
  }

  /** Devuelve las líneas de texto de cada página del PDF. */
  async function leerPDF(datos, alProgreso) {
    const pdfjs = preparar();
    const doc = await pdfjs.getDocument({ data: datos, isEvalSupported: false }).promise;
    const paginas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pag = await doc.getPage(p);
      const tc = await pag.getTextContent();
      const filas = [];
      for (const it of tc.items) {
        if (!('str' in it)) continue;
        const y = it.transform[5], x = it.transform[4];
        let f = filas.find(r => Math.abs(r.y - y) < 2.5);
        if (!f) { f = { y, items: [] }; filas.push(f); }
        f.items.push({ x, s: it.str, w: it.width || 0 });
      }
      filas.sort((a, b) => b.y - a.y);
      const lineas = filas.map(f => {
        f.items.sort((a, b) => a.x - b.x);
        let out = '', fin = null;
        for (const i of f.items) {
          if (fin !== null && i.x - fin > 1.5 && !out.endsWith(' ') && !i.s.startsWith(' ')) out += ' ';
          out += i.s; fin = i.x + i.w;
        }
        return out.replace(/\s+/g, ' ').trim();
      });
      paginas.push(lineas);
      pag.cleanup();
      if (alProgreso) alProgreso(p / doc.numPages);
    }
    await doc.destroy();
    return quitarEncabezados(paginas);
  }

  /** Elimina encabezados y pies que se repiten en muchas páginas (p. ej. "Página 3 de 77"). */
  function quitarEncabezados(paginas) {
    const norm = s => s.toLowerCase().replace(/\d+/g, '#').trim();
    const cuenta = new Map();
    for (const lineas of paginas) {
      const borde = new Set([...lineas.slice(0, 3), ...lineas.slice(-3)].map(norm));
      for (const l of borde) cuenta.set(l, (cuenta.get(l) || 0) + 1);
    }
    const umbral = Math.max(3, paginas.length * 0.3);
    return paginas.map(lineas => lineas.filter((l, i) => {
      if (!l) return false;
      const enBorde = i < 3 || i >= lineas.length - 3;
      if (enBorde && (cuenta.get(norm(l)) || 0) >= umbral) return false;
      if (/^(p[aá]gina\s*)?\d+(\s*(de|\/)\s*\d+)?$/i.test(l)) return false;
      return true;
    }));
  }

  function unirParrafos(lineas) {
    const parrafos = [];
    let buf = '';
    for (const l of lineas) {
      if (!l) { if (buf) { parrafos.push(buf); buf = ''; } continue; }
      const nuevoParrafo = buf && /[.:;]$/.test(buf) && (/^[A-ZÁÉÍÓÚÑ¿¡“"]/.test(l) || /^([a-z]|\d{1,2})[).]\s/.test(l) || /^[-•]\s/.test(l));
      if (nuevoParrafo) { parrafos.push(buf); buf = l; }
      else if (buf.endsWith('-') && /^[a-záéíóúñ]/.test(l)) buf = buf.slice(0, -1) + l;
      else buf = buf ? buf + ' ' + l : l;
    }
    if (buf) parrafos.push(buf);
    return parrafos.join('\n');
  }

  function capitalizar(s) {
    if (s !== s.toUpperCase()) return s;
    const t = s.toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /** Divide el texto en unidades: artículos, disposiciones y, si no hay, páginas. */
  function dividir(paginas) {
    const lineas = [];
    paginas.forEach((ls, i) => { ls.forEach(l => lineas.push({ l, p: i + 1 })); });
    const unidades = [];
    let grupo = '', disp = null, actual = null, previo = [];
    const vistos = new Set();
    const titulosGrupo = [];

    const cerrar = () => {
      if (actual) {
        actual.texto = unirParrafos(actual.lineas);
        delete actual.lineas;
        if (!actual.titulo) {
          const m = actual.texto.match(/^(.{3,160}?)\s*\.\s*[-–—]\s+/);
          if (m && !/\s(de|la|del|el|los|las|y|en)$/i.test(m[1])) {
            actual.titulo = m[1].trim();
            actual.texto = actual.texto.slice(m[0].length);
          }
        }
        unidades.push(actual);
      }
      actual = null;
    };

    for (let i = 0; i < lineas.length; i++) {
      const { l, p } = lineas[i];
      const mg = l.match(RE_GRUPO);
      // "TÍTULO I" en mayúsculas, o "Título I" solo, seguido del nombre en mayúsculas.
      const sigL = lineas[i + 1] ? lineas[i + 1].l : '';
      const etiquetaSola = mg && !(mg[3] || '').trim() && sigL && sigL === sigL.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(sigL);
      if (mg && l.length < 160 && (l === l.toUpperCase() || etiquetaSola)) {
        cerrar();
        let nombre = mg[3] ? mg[3].replace(/^[.\-–—:\s]+/, '') : '';
        const sig = lineas[i + 1] && lineas[i + 1].l;
        if (!nombre && sig && sig === sig.toUpperCase() && sig.length < 160 && !RE_ART.test(sig) && !RE_GRUPO.test(sig)) { nombre = sig; i++; }
        grupo = (mg[1].charAt(0).toUpperCase() + mg[1].slice(1).toLowerCase() + ' ' + mg[2].toUpperCase() + (nombre ? ' · ' + capitalizar(nombre) : '')).trim();
        titulosGrupo.push(grupo);
        disp = null;
        continue;
      }
      const md = l.match(RE_DISP);
      if (md && l.length < 80) {
        cerrar();
        const clave = md[1].toUpperCase().replace(/ES$|S$/, '').replace('GENERALE', 'GENERAL');
        const k = Object.keys(ABREV).find(x => clave.startsWith(x)) || 'GENERAL';
        disp = ABREV[k];
        grupo = capitalizar(l.replace(/[.:]+$/, ''));
        continue;
      }
      const ma = l.match(RE_ART);
      if (ma) {
        const num = ma[1].replace(/\s+/g, ' ').replace(/\s*\.\s*(?=bis|ter)/i, ' ').trim();
        let id = 'art-' + num.replace(/[^\w]+/g, '-').toLowerCase();
        if (vistos.has(id)) { let k = 2; while (vistos.has(id + '-' + k)) k++; id = id + '-' + k; }
        vistos.add(id);
        cerrar();
        disp = null;
        actual = { id, num: 'Art. ' + num, titulo: '', grupo, pagina: p, lineas: [l.slice(ma[0].length)] };
        continue;
      }
      if (disp) {
        const mo = l.match(RE_ORD);
        if (mo) {
          cerrar();
          const ord = capitalizar(mo[1]);
          let id = (disp + '-' + ord).toLowerCase().replace(/[^\wáéíóúñ]+/g, '-');
          if (vistos.has(id)) id += '-' + i;
          vistos.add(id);
          actual = { id, num: disp + ' ' + ord, titulo: '', grupo, pagina: p, lineas: [l.slice(mo[0].length)] };
          continue;
        }
      }
      if (actual) actual.lineas.push(l);
      else previo.push(l);
    }
    cerrar();

    if (unidades.length >= 3) {
      const pre = unirParrafos(previo);
      if (pre.length > 200) unidades.unshift({ id: 'preambulo', num: 'Preámbulo', titulo: 'Encabezado y considerandos', grupo: '', pagina: 1, texto: pre });
      return { unidades, modo: 'articulos' };
    }
    // Sin artículos reconocibles: una unidad por página.
    return {
      modo: 'paginas',
      unidades: paginas.map((ls, i) => ({ id: 'pag-' + (i + 1), num: 'Pág. ' + (i + 1), titulo: '', grupo: '', pagina: i + 1, texto: unirParrafos(ls) }))
        .filter(u => u.texto.trim())
    };
  }

  function aISO(a, m, d) {
    if (!a || !m || !d) return '';
    return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  /** Interpreta fechas como 2025-10-07, 07/10/2025, 30-I-2026, 7 de octubre de 2025. */
  function interpretarFecha(s) {
    if (!s) return '';
    s = s.trim();
    let m;
    if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) return aISO(m[1], m[2], m[3]);
    if ((m = s.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))) return aISO(m[3], m[2], m[1]);
    if ((m = s.match(/(\d{1,2})-([IVX]{1,4})-(\d{4})/i))) return aISO(m[3], ROMANOS[m[2].toUpperCase()], m[1]);
    if ((m = s.match(/(\d{1,2})\s*(?:de\s+|[-\/]\s*)?([a-záéíóú]+)\s*(?:de(?:l)?\s+|[-\/]\s*)?(\d{4})/i))) {
      const mes = MESES[m[2].toLowerCase()];
      if (mes) return aISO(m[3], mes, m[1]);
    }
    return '';
  }

  /** Busca en las primeras páginas la fecha de la última reforma. */
  function detectarReforma(paginas) {
    const texto = paginas.slice(0, 4).map(p => p.join(' ')).join(' ').replace(/\s+/g, ' ');
    const pats = [
      /(?:fecha\s+de\s+)?[úu]ltima\s+(?:reforma|modificaci[oó]n)\s*:?\s*(?:[^0-9]{0,60}?|[\s\S]{0,80}?)(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{4}|\d{1,2}-[IVX]{1,4}-\d{4}|\d{1,2}\s+de\s+[a-záéíóú]+\s+de(?:l)?\s+\d{4})/i,
      /reformado\s+(?:por|el|hasta)[^0-9]{0,80}(\d{1,2}[-\/.]\d{1,2}[-\/.]\d{4}|\d{1,2}-[IVX]{1,4}-\d{4}|\d{1,2}\s+de\s+[a-záéíóú]+\s+de(?:l)?\s+\d{4})/i
    ];
    for (const p of pats) {
      const m = texto.match(p);
      if (m) return { fecha: interpretarFecha(m[1]), fragmento: m[0].slice(0, 160) };
    }
    return { fecha: '', fragmento: '' };
  }

  window.Importador = { leerPDF, dividir, detectarReforma, interpretarFecha, unirParrafos };
})();
