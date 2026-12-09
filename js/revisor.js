/* Revisión de base legal: lee un PDF, un Word (.docx) o un texto pegado, encuentra
   cada artículo y norma citados y verifica contra los textos cargados en la app si
   existen, si están vigentes o derogados, si cambiaron de número y si el contenido
   del párrafo corresponde al artículo citado. Todo se procesa en el dispositivo:
   no se envía nada a internet ni se usa ninguna suscripción. */
(function () {
  'use strict';
  const N = window.NCP;
  if (!N) return;
  const { E, esc, aviso, icono } = N;

  let CAT = null;            // data/revision.json
  let ULTIMO = null;         // último análisis { texto, items, nombre }
  let FILTRO = 'obs';

  // ------------------------------------------------------------ utilidades de texto
  // Minúsculas sin tildes conservando la longitud (las posiciones coinciden con el original).
  const plano = s => String(s || '').replace(/[À-ɏ]/g, c => c.normalize('NFD')[0]).toLowerCase();
  const VACIAS = new Set(('a al ante con de del desde en entre hacia hasta para por sin sobre el la los las lo un una y o u e ni que se su sus es son ser como cual cuando ' +
    'donde no si le les mas esta este estos estas dicho dicha presente articulo ley reglamento numeral literal inciso caso casos').split(' '));
  const sinNotas = s => String(s || '').replace(/\((reformad|sustituid|agregad|derogad|renumerad)[^)]*\)/gi, ' ');
  function raices(s) {
    const out = [];
    for (const w of plano(sinNotas(s)).match(/[a-zñ]{3,}/g) || []) if (!VACIAS.has(w)) out.push(w.slice(0, 7));
    return out;
  }

  // ------------------------------------------------------------ lectura de archivos
  async function leerArchivo(f) {
    const nombre = f.name || 'documento';
    const ext = (nombre.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf' || f.type === 'application/pdf') {
      if (!window.Importador) throw new Error('El lector de PDF no está disponible.');
      const paginas = await window.Importador.leerPDF(await f.arrayBuffer());
      const texto = paginas.map(p => p.join('\n')).join('\n\n');
      if (texto.replace(/\s/g, '').length < 40) throw new Error('El PDF no tiene texto seleccionable (parece escaneado como imagen). Ábrelo, copia el texto o guárdalo como Word y vuelve a intentar.');
      return texto;
    }
    if (ext === 'docx') return leerDOCX(await f.arrayBuffer());
    if (ext === 'doc') throw new Error('El formato .doc antiguo no se puede leer en el navegador. En Word usa «Guardar como» → Documento de Word (.docx) o PDF.');
    if (['txt', 'md', 'rtf', 'html', 'htm'].includes(ext) || /^text\//.test(f.type)) {
      let t = await f.text();
      if (ext === 'html' || ext === 'htm') t = t.replace(/<[^>]+>/g, ' ');
      return t;
    }
    throw new Error('Formato no admitido. Sube un PDF, un Word (.docx) o un texto.');
  }

  // Un .docx es un ZIP: se busca word/document.xml y se descomprime con DecompressionStream.
  async function leerDOCX(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('El archivo Word está dañado o no es un .docx.');
    const total = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    const entradas = {};
    const dec = new TextDecoder();
    for (let n = 0; n < total && v.getUint32(p, true) === 0x02014b50; n++) {
      const metodo = v.getUint16(p + 10, true), comp = v.getUint32(p + 20, true);
      const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      entradas[dec.decode(u8.subarray(p + 46, p + 46 + ln))] = { metodo, comp, local };
      p += 46 + ln + le + lc;
    }
    async function extraer(nombre) {
      const e = entradas[nombre];
      if (!e) return '';
      const ini = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
      const datos = u8.subarray(ini, ini + e.comp);
      if (e.metodo === 0) return dec.decode(datos);
      if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede abrir archivos Word. Actualiza iPadOS o guarda el documento como PDF.');
      const s = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).text();
    }
    const xml = await extraer('word/document.xml');
    if (!xml) throw new Error('No se encontró el texto del documento Word.');
    const notas = (await extraer('word/footnotes.xml')) + (await extraer('word/endnotes.xml'));
    const aTexto = x => x.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
    return aTexto(xml) + (notas ? '\n\nNotas al pie:\n' + aTexto(notas) : '');
  }

  // ------------------------------------------------------------ catálogo
  async function catalogo() {
    if (CAT) return CAT;
    const r = await fetch('data/revision.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('No se pudo cargar el catálogo de normas.');
    CAT = await r.json();
    for (const n of CAT.normas) {
      n.re = n.alias.map(a => new RegExp(a, 'g'));
      if (n.noPrecedido) n.reNo = new RegExp(n.noPrecedido);
    }
    return CAT;
  }
  const normaPorId = id => CAT.normas.find(n => n.id === id);
  const masc = nombre => /^(c[oó]digo|reglamento|estatuto|decreto|acuerdo|instructivo)/i.test(String(nombre || '').trim());
  const de = n => (n && n.sigla === 'NCI') ? 'de las' : masc(n && n.nombre) ? 'del' : 'de la';
  const deDoc = d => { const f = E.fuentes.favoritos.find(x => x.id === d.id) || {}; return masc(f.titulo || d.titulo) ? 'del' : 'de la'; };
  const tituloDoc = d => (E.fuentes.favoritos.find(x => x.id === d.id) || {}).titulo || d.titulo;

  // Todas las menciones de normas en el texto (sin solapamientos: gana la de mayor prioridad y la más larga).
  function menciones(pl) {
    const todas = [];
    for (const n of CAT.normas) for (const re of n.re) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(pl))) {
        if (n.reNo && n.reNo.test(pl.slice(Math.max(0, m.index - 45), m.index))) continue;
        todas.push({ ini: m.index, fin: m.index + m[0].length, n });
        if (m[0].length === 0) re.lastIndex++;
      }
    }
    todas.sort((a, b) => a.ini - b.ini || (b.n.prioridad || 0) - (a.n.prioridad || 0) || (b.fin - b.ini) - (a.fin - a.ini));
    const out = [];
    for (const x of todas) {
      const prev = out[out.length - 1];
      if (prev && x.ini < prev.fin) {
        if ((x.n.prioridad || 0) > (prev.n.prioridad || 0) && x.ini === prev.ini) out[out.length - 1] = x;
        continue;
      }
      out.push(x);
    }
    return out;
  }

  // ------------------------------------------------------------ citas de artículos
  const ORD = { primera: 1, primero: 1, segunda: 2, segundo: 2, tercera: 3, tercero: 3, cuarta: 4, cuarto: 4, quinta: 5, quinto: 5, sexta: 6, sexto: 6,
    septima: 7, septimo: 7, setima: 7, octava: 8, octavo: 8, novena: 9, noveno: 9, decima: 10, decimo: 10, undecima: 11, duodecima: 12,
    vigesima: 20, vigesimo: 20, trigesima: 30, trigesimo: 30, unica: 'u', unico: 'u' };
  const ordinalANum = s => {
    const ws = plano(s).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
    let n = 0;
    for (const w of ws) { const v = ORD[w]; if (v === 'u') return 'u'; if (typeof v === 'number') n += v; }
    return n || null;
  };
  const TIPOS_DISP = { general: 'DG', transitoria: 'DT', derogatoria: 'DD', reformatoria: 'DR', final: 'DF' };
  const ORDS = 'primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|quint[ao]|sext[ao]|s[eé]ptim[ao]|octav[ao]|noven[ao]|d[eé]cim[ao]|und[eé]cim[ao]|duod[eé]cim[ao]|vig[eé]sim[ao]|trig[eé]sim[ao]|[uú]nic[ao]';
  const NUM = '\\d+(?:\\.\\d+)*(?:\\s*(?:bis|ter|quater)\\b)?';
  const RE_ART = new RegExp('\\b(?:art[ií]culos?|arts?\\.|art\\b)\\s*(?:n[oº°]\\.?\\s*)?(' + NUM + '(?:\\s*(?:,|y|e|al|a|hasta|-|–)\\s*(?:(?:el|los)\\s+)?(?:(?:art[ií]culos?|arts?\\.?)\\s*)?' + NUM + '(?!\\s*(?:de|del)\\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)))*)', 'g');
  const RE_DISP = new RegExp('\\bdisposici[oó]n(?:es)?\\s+(general|transitoria|derogatoria|reformatoria|final)(?:es)?\\s+((?:' + ORDS + ')(?:\\s+(?:' + ORDS + '))?)\\b' +
    '|\\b((?:' + ORDS + ')(?:\\s+(?:' + ORDS + '))?)\\s+disposici[oó]n\\s+(general|transitoria|derogatoria|reformatoria|final)\\b', 'g');
  const RE_NCI = /\b(?:normas? de control interno|nci|norma)\s*(?:n[oº°]\.?\s*)?(\d{3}\s*-\s*\d{2})\b/g;

  function expandir(lista) {
    const partes = lista.split(/\s*(,|y|e|al|a|hasta|-|–)\s*(?:(?:el|los)\s+)?(?:(?:art[ií]culos?|arts?\.?)\s*)?/).filter(x => x !== undefined);
    const nums = [];
    for (let i = 0; i < partes.length; i += 2) {
      const n = partes[i].trim().replace(/\s+/g, ' ');
      if (!n) continue;
      const con = partes[i - 1];
      const prev = nums[nums.length - 1];
      if (prev && /^(al|a|hasta|-|–)$/.test(con) && /^\d+$/.test(prev) && /^\d+$/.test(n) && +n > +prev && +n - +prev <= 20) {
        for (let k = +prev + 1; k <= +n; k++) nums.push(String(k));
      } else nums.push(n);
    }
    return nums;
  }

  function citas(texto, pl) {
    const out = [];
    let m;
    RE_ART.lastIndex = 0;
    while ((m = RE_ART.exec(pl))) out.push({ ini: m.index, fin: m.index + m[0].length, tipo: 'art', nums: expandir(m[1]) });
    RE_DISP.lastIndex = 0;
    while ((m = RE_DISP.exec(pl))) {
      const tipo = TIPOS_DISP[(m[1] || m[4]).replace(/es$/, '')], ord = ordinalANum(m[2] || m[3]);
      if (tipo && ord) out.push({ ini: m.index, fin: m.index + m[0].length, tipo: 'disp', nums: [tipo + ':' + ord] });
    }
    RE_NCI.lastIndex = 0;
    while ((m = RE_NCI.exec(pl))) out.push({ ini: m.index, fin: m.index + m[0].length, tipo: 'nci', nums: [m[1].replace(/\s/g, '')] });
    out.sort((a, b) => a.ini - b.ini);
    // Quita citas contenidas en otra (p. ej. "norma 408-17" dentro de una frase ya tomada).
    return out.filter((c, i) => !out.some((o, j) => j !== i && o.ini <= c.ini && o.fin >= c.fin && (o.fin - o.ini) > (c.fin - c.ini)));
  }

  // ¿A qué norma pertenece la cita? Primero lo que sigue ("... de la LOSNCP"), luego lo anterior.
  const RE_INTERNA = /^[\s,]*(?:[^.;\n]{0,50}?\s)?(?:de\s+|del\s+)?(?:(?:esta|este|la presente|el presente)\s+(?:ley|reglamento|ordenanza|resoluci[oó]n|acuerdo|c[oó]digo|decreto|norma|normativa|instrumento|cuerpo normativo|contrato|pliego|convenio)|(?:la|el)\s+presente\b)/;
  const RE_IBIDEM = /^[\s,]*(?:[^.;\n]{0,40}?\s)?(?:ib[ií]dem|ibid\b|id\.|(?:de la|del)\s+(?:misma|mismo)\s+(?:ley|norma|cuerpo legal|c[oó]digo|reglamento|cuerpo normativo))/;
  function normaDeCita(c, ments, pl, texto, previa) {
    const despues = pl.slice(c.fin, c.fin + 200);
    const corte = (() => { const r = /[.;]\s+(?=[A-ZÁÉÍÓÚÑ¿"“])|\n\s*\n/.exec(texto.slice(c.fin, c.fin + 200)); return r ? r.index : 200; })();
    const sig = ments.find(x => x.ini >= c.fin && x.ini - c.fin <= Math.min(corte, 170));
    const interna = RE_INTERNA.exec(despues), ibid = RE_IBIDEM.exec(despues);
    const antesDe = x => x && (!sig || x.index + x[0].length <= sig.ini - c.fin);
    if (antesDe(ibid) && previa) return { n: previa, via: 'ibidem' };
    if (antesDe(interna) && interna.index + interna[0].length < Math.min(corte, 90)) return { n: null, via: 'interna' };
    if (sig) return { n: sig.n, via: 'despues', ment: sig };
    const parrafo = texto.lastIndexOf('\n\n', c.ini);
    const ant = [...ments].reverse().find(x => x.fin <= c.ini && c.ini - x.fin <= 260 && x.ini > parrafo);
    if (ant) return { n: ant.n, via: 'antes', ment: ant };
    return { n: null, via: 'ninguna' };
  }

  // ------------------------------------------------------------ índice de cada documento
  function indice(d) {
    if (d._rev) return d._rev;
    const arts = (d.articulos || []).map(a => {
      const t = new Set(raices(a.titulo || '')), x = new Set(raices(a.texto || ''));
      return { a, t, x };
    });
    const df = new Map();
    for (const it of arts) for (const w of new Set([...it.t, ...it.x])) df.set(w, (df.get(w) || 0) + 1);
    const idf = new Map([...df].map(([w, c]) => [w, Math.log((arts.length + 1) / c)]));
    d._rev = { arts, idf };
    return d._rev;
  }
  function contexto(texto, c, quitar) {
    let ini = Math.max(0, c.ini - 380), fin = Math.min(texto.length, c.fin + 380);
    const p1 = texto.lastIndexOf('\n\n', c.ini), p2 = texto.indexOf('\n\n', c.fin);
    if (p1 > ini) ini = p1; if (p2 !== -1 && p2 < fin) fin = p2;
    let s = texto.slice(ini, fin).split('');
    for (const q of quitar) for (let i = Math.max(q.ini, ini); i < Math.min(q.fin, fin); i++) s[i - ini] = ' ';
    return [...new Set(raices(s.join('')))];
  }
  function puntaje(ix, set, titulo, ctx) {
    let num = 0, den = 0;
    for (const w of ctx) {
      const p = ix.idf.get(w); if (p === undefined) continue;
      den += p; if (set.has(w) || (titulo && titulo.has(w))) num += p;
    }
    return den ? num / den : 0;
  }
  const pesoCtx = (ix, ctx) => ctx.filter(w => ix.idf.has(w) && ix.idf.get(w) > 1).length;
  function mejores(d, ctx, excluir, k = 3) {
    const ix = indice(d);
    return ix.arts.filter(it => /^(Art\.|D[GTRDF] |\d{3}-)/.test(it.a.num) && it.a !== excluir && !esDerogado(it.a))
      .map(it => ({ a: it.a, s: puntaje(ix, it.x, it.t, ctx) })).sort((x, y) => y.s - x.s).slice(0, k);
  }
  const esDerogado = a => /^\s*\(?\s*(derogad|suprimid|eliminad)/i.test(a.texto || '') || /^\s*derogad/i.test(a.titulo || '') ||
    /^\s*(art[ií]culo derogado|derogado\.?)\s*$/i.test((a.texto || '').slice(0, 40));

  function buscarArt(d, num, tipo, ctx, pref) {
    const arts = d.articulos || [];
    if (tipo === 'nci') return arts.find(a => a.num === num);
    if (tipo === 'disp') {
      const [t, o] = num.split(':');
      const cands = arts.filter(a => a.num.startsWith(t + ' ') && String(ordinalANum(a.num.slice(3).replace(/\(.*\)/, ''))) === String(o === 'u' ? 'u' : o));
      if (cands.length > 1 && ctx) {
        const ix = indice(d);
        const pun = cands.map(a => { const it = ix.arts.find(x => x.a === a); return { a, s: puntaje(ix, it.x, it.t, ctx) + (/reforma/.test(a.num) && pref ? 0.5 : 0) }; }).sort((x, y) => y.s - x.s);
        pun[0].a._alternativas = cands.filter(a => a !== pun[0].a);
        return pun[0].a;
      }
      return cands[0];
    }
    const n = num.replace(/\s+/g, ' ').replace(/\s*(bis|ter|quater)$/, ' $1');
    return arts.find(a => a.num === 'Art. ' + n) || arts.find(a => plano(a.num) === plano('Art. ' + n)) ||
      arts.find(a => plano(a.num).replace(/\s/g, '') === plano('art.' + n).replace(/\s/g, ''));
  }
  const etiquetaNum = (num, tipo) => {
    if (tipo === 'disp') { const [t, o] = num.split(':'); const nom = { DG: 'Disposición General', DT: 'Disposición Transitoria', DD: 'Disposición Derogatoria', DR: 'Disposición Reformatoria', DF: 'Disposición Final' }[t]; return nom + ' ' + (o === 'u' ? 'Única' : 'N.º ' + o); }
    if (tipo === 'nci') return 'Norma ' + num;
    return 'Art. ' + num;
  };
  const notaReforma = a => { const m = (a.texto || '').match(/\((?:[^()]*(?:Reformad|Sustituid|Agregad)[^()]*)\)/g); return m ? m[m.length - 1].replace(/^\(|\)$/g, '') : ''; };

  // Transcripción entre comillas justo después de la cita.
  function transcripcion(texto, c, sig) {
    let lim = c.fin + 320;
    const p = texto.indexOf('\n\n', c.fin); if (p !== -1 && p < lim) lim = p;
    if (sig && sig < lim) lim = sig;
    const tramo = texto.slice(c.fin, lim);
    const m = /[“"«]([^”"»]{60,2500})[”"»]/.exec(tramo);
    return m && m.index < 260 ? m[1] : null;
  }
  function coincidencia(cita, art) {
    const q = raices(cita), ar = raices(art);
    if (q.length < 8) return null;
    const pares = l => l.slice(1).map((w, i) => l[i] + ' ' + w);
    const ap = new Set(pares(ar)), as = new Set(ar);
    const qp = pares(q);
    const k = qp.filter(x => ap.has(x)).length / qp.length;
    const plQ = plano(cita).match(/[a-zñ0-9]{3,}/g) || [], plA = new Set(plano(art).match(/[a-zñ0-9]{3,}/g) || []);
    const nuevas = [...new Set(plQ.filter(w => !plA.has(w) && !VACIAS.has(w)))].slice(0, 12);
    return { k, nuevas, palabras: q.filter(w => as.has(w)).length / q.length };
  }

  // ------------------------------------------------------------ análisis
  function docListo(id) { return id && E.docs.has(id) ? E.docs.get(id) : null; }

  async function esperarDocs(ids, alAvance) {
    const ini = Date.now();
    while (Date.now() - ini < 90000) {
      const faltan = ids.filter(id => !E.docs.has(id));
      if (!faltan.length) return [];
      alAvance && alAvance(faltan);
      await new Promise(r => setTimeout(r, 600));
    }
    return ids.filter(id => !E.docs.has(id));
  }

  async function analizar(texto, alAvance) {
    await catalogo();
    texto = texto.replace(/\r\n?/g, '\n').replace(/[   ]/g, ' ');
    const pl = plano(texto);
    const ments = menciones(pl);
    const cs = citas(texto, pl);
    let previa = null;
    cs.forEach((c, i) => { c.sig = cs[i + 1] ? cs[i + 1].ini : null; });
    for (const c of cs) {
      const r = normaDeCita(c, ments, pl, texto, previa);
      c.norma = r.n; c.via = r.via; c.ment = r.ment;
      if (r.n) previa = r.n;
    }
    const ids = new Set();
    for (const c of cs) if (c.norma) { if (c.norma.id && c.norma.estado === 'vigente') ids.add(c.norma.id); if (c.norma.reemplazo) ids.add(c.norma.reemplazo); const h = c.norma.historico && CAT.historicos[c.norma.historico]; if (h) ids.add(h.doc); }
    for (const x of ments) if (x.n.reemplazo) ids.add(x.n.reemplazo);
    const sinCargar = await esperarDocs([...ids].filter(id => E.fuentes.favoritos.some(f => f.id === id)), alAvance);

    const items = [];
    const usadas = new Set();
    for (const c of cs) {
      if (c.via === 'interna') continue;
      if (c.ment) usadas.add(c.ment);
      const quitar = [...cs, ...ments];
      const ctx = contexto(texto, c, quitar);
      for (const num of c.nums) items.push(evaluar(texto, c, num, ctx, sinCargar));
    }
    // Normas derogadas o dudosas mencionadas sin artículo.
    const vistas = new Set();
    for (const x of ments) {
      if (usadas.has(x) || !['derogada', 'dudosa'].includes(x.n.estado)) continue;
      if (items.some(it => it.norma === x.n)) continue;
      if (vistas.has(x.n.id)) continue; vistas.add(x.n.id);
      const c = { ini: x.ini, fin: x.fin, tipo: 'norma', nums: [] };
      const ctx = contexto(texto, c, ments);
      items.push(evaluarNorma(texto, c, x.n, ctx));
    }
    items.sort((a, b) => a.ini - b.ini);
    return { texto, items, normas: resumenNormas(ments) };
  }

  function resumenNormas(ments) {
    const m = new Map();
    for (const x of ments) m.set(x.n, (m.get(x.n) || 0) + 1);
    return [...m].map(([n, k]) => ({ n, k })).sort((a, b) => b.k - a.k);
  }

  function base(texto, c, norma) {
    return { ini: c.ini, fin: c.fin, cita: texto.slice(c.ini, c.fin).replace(/\s+/g, ' ').trim(), norma, via: c.via, hallazgos: [], sugerencias: [], correccion: null };
  }
  const sug = (d, a, motivo, s) => ({ docId: d.id, sigla: (N.E.fuentes.favoritos.find(f => f.id === d.id) || {}).sigla || d.sigla || d.id, a, motivo, s });

  function evaluarNorma(texto, c, n, ctx) {
    const it = base(texto, c, n);
    it.num = null; it.etiqueta = n.nombre;
    if (n.estado === 'derogada') {
      it.estado = 'derogada';
      it.hallazgos.push('Se menciona una norma derogada: ' + n.nombre + '.', n.base);
      const d = docListo(n.reemplazo);
      if (d) {
        it.correccion = `Sustituir la referencia a ${masc(n.nombre) ? 'el' : 'la'} ${n.nombre} por ${deDoc(d) === 'del' ? 'el' : 'la'} ${tituloDoc(d)}.`;
      }
      if (n.nota) it.hallazgos.push(n.nota);
    } else {
      it.estado = 'revisar';
      it.hallazgos.push(n.base, n.nota);
    }
    return it;
  }

  function evaluar(texto, c, num, ctx, sinCargar) {
    const n = c.norma;
    const it = base(texto, c, n);
    it.num = num; it.tipo = c.tipo; it.etiqueta = c.tipo === 'disp' ? it.cita.charAt(0).toUpperCase() + it.cita.slice(1) : etiquetaNum(num, c.tipo);
    if (c.tipo === 'nci' && !n) { c.norma = it.norma = normaPorId('nci'); }
    const nn = it.norma;
    if (!nn) {
      it.estado = 'noid';
      it.hallazgos.push('No se identificó a qué norma pertenece esta cita. Escribe el nombre de la norma junto al artículo (por ejemplo, «artículo 61 de la LOSNCP»).');
      return it;
    }
    if (c.via === 'antes') it.hallazgos.push(`Se asumió que la cita es ${de(nn)} ${nn.sigla}, mencionada antes en el mismo párrafo.`);
    if (c.via === 'ibidem') it.hallazgos.push(`Cita «ibídem»: se asumió la ${nn.sigla}, la última norma citada.`);
    const hist = nn.historico && CAT.historicos[nn.historico];
    const viejo = hist && c.tipo === 'art' ? hist.arts[num] : null;

    if (nn.estado === 'externa') {
      it.estado = 'noverif';
      it.hallazgos.push(`${nn.nombre}: norma reconocida, pero su texto no está cargado en la app; no se pudo verificar el artículo.`);
      return it;
    }
    if (nn.estado === 'dudosa') {
      it.estado = 'revisar';
      it.hallazgos.push(nn.base, nn.nota);
      return it;
    }
    if (nn.estado === 'derogada') {
      it.estado = 'derogada';
      it.hallazgos.push(`Norma derogada: ${nn.nombre}.`, nn.base);
      const d = docListo(nn.reemplazo);
      if (viejo && d) {
        it.hallazgos.push(`En esa norma, el ${it.etiqueta} era «${viejo.t}».` + (viejo.n ? ' ' + viejo.n : ''));
        for (const m of viejo.m) { const a = buscarArt(d, m, 'art'); if (a) it.sugerencias.push(sug(d, a, 'artículo equivalente en el texto vigente', viejo.c)); }
      }
      if (d && !it.sugerencias.length && pesoCtx(indice(d), ctx) >= 4) for (const m of mejores(d, ctx, null, 2)) if (m.s >= 0.32) it.sugerencias.push(sug(d, m.a, 'según el contenido del párrafo', m.s));
      if (d) {
        it.correccion = it.sugerencias.length
          ? `Sustituir «${it.cita}» ${de(nn)} ${nn.sigla} por ${it.sugerencias.map(s => s.a.num.replace(/^Art\./, 'el artículo')).join(' o ')} ${deDoc(d)} ${tituloDoc(d)} vigente.`
          : `Sustituir la referencia por ${deDoc(d) === 'del' ? 'el' : 'la'} ${tituloDoc(d)} vigente y ubicar el artículo equivalente.`;
      } else if (nn.nota) it.hallazgos.push(nn.nota);
      return it;
    }

    // Norma vigente cargada en la app
    const d = docListo(nn.id);
    if (!d) {
      it.estado = 'noverif';
      it.hallazgos.push(sinCargar.includes(nn.id) ? `El texto ${de(nn)} ${nn.sigla} aún no terminó de cargarse; vuelve a revisar en unos segundos.` : `El texto ${de(nn)} ${nn.sigla} no está cargado en la app.`);
      return it;
    }
    const ix = indice(d);
    const a = buscarArt(d, num, c.tipo, ctx, /reform|2026|2025|2024/.test(plano(texto.slice(c.fin, c.fin + 120))));
    const fuerte = pesoCtx(ix, ctx) >= 5;
    const mej = fuerte ? mejores(d, ctx, null, 3) : [];
    const sAct = a ? puntaje(ix, ix.arts.find(x => x.a === a).x, ix.arts.find(x => x.a === a).t, ctx) : 0;
    const sViejo = viejo ? puntaje(ix, new Set(viejo.k.split(' ')), null, ctx) : 0;
    const proponerViejo = () => {
      for (const m of viejo.m) { const b = buscarArt(d, m, 'art'); if (b) it.sugerencias.push(sug(d, b, 'número vigente tras la reforma', viejo.c)); }
      if (!it.sugerencias.length) for (const m of mej.slice(0, 2)) if (m.s >= 0.28) it.sugerencias.push(sug(d, m.a, 'según el contenido del párrafo', m.s));
      it.correccion = it.sugerencias.length
        ? `Sustituir «${it.cita}» por ${it.sugerencias.map(s => s.a.num.replace(/^Art\./, 'artículo')).join(' o ')} ${de(nn)} ${nn.sigla} vigente.`
        : (viejo.n || 'Ubicar el artículo equivalente en el texto vigente.');
    };

    if (!a) {
      if (viejo) {
        it.estado = 'renumerado';
        it.hallazgos.push(`El ${it.etiqueta} no existe en la ${nn.sigla} vigente: corresponde ${masc(hist.nombre) ? 'al' : 'a la'} ${hist.nombre}, donde era «${viejo.t}».`, hist.cambio);
        if (viejo.n) it.hallazgos.push(viejo.n);
        proponerViejo();
      } else {
        it.estado = 'noexiste';
        it.hallazgos.push(`El ${it.etiqueta} no existe en la ${nn.sigla} vigente (versión ${N.fechaCorta(d.version || '') || 'cargada'}).`);
        if (pesoCtx(ix, ctx) >= 3) for (const m of (mej.length ? mej : mejores(d, ctx, null, 3)).slice(0, 2)) if (m.s >= 0.4) it.sugerencias.push(sug(d, m.a, 'según el contenido del párrafo', m.s));
        if (it.sugerencias.length) it.correccion = `Revisar la cita: el contenido corresponde posiblemente a ${it.sugerencias.map(s => s.a.num).join(' o ')} ${de(nn)} ${nn.sigla}.`;
      }
      return it;
    }
    it.art = a; it.doc = d;
    if (esDerogado(a)) {
      it.estado = 'derogado';
      const dest = ((CAT.destinos || {})[nn.id] || []).find(x => x.nums.includes(num));
      if (dest) {
        it.hallazgos.push(`El ${it.etiqueta} ${de(nn)} ${nn.sigla} está derogado: «${(a.texto || '').slice(0, 200).trim()}».`, dest.nota);
        for (const r of dest.sugerir) { const [di, an] = r.split(':'); const dd = docListo(di); const b = dd && buscarArt(dd, an, 'art'); if (b) it.sugerencias.push(sug(dd, b, 'norma que regula hoy la materia', 1)); }
        it.correccion = `Sustituir «${it.cita}» ${de(nn)} ${nn.sigla} por ${it.sugerencias.map(x => x.sigla + ' ' + x.a.num).join(', ')}.`;
        return it;
      }
      it.hallazgos.push(`El ${it.etiqueta} ${de(nn)} ${nn.sigla} está derogado: «${(a.texto || '').slice(0, 200).trim()}».`);
      if (pesoCtx(ix, ctx) >= 4) for (const m of (mej.length ? mej : mejores(d, ctx, a, 2)).slice(0, 2)) if (m.s >= 0.5 && m.a !== a) it.sugerencias.push(sug(d, m.a, 'según el contenido del párrafo', m.s));
      if (it.sugerencias.length) it.correccion = `Sustituir «${it.cita}» por ${it.sugerencias.map(s => s.a.num.replace(/^Art\./, 'artículo')).join(' o ')} ${de(nn)} ${nn.sigla}, o eliminar la cita.`;
      else it.correccion = 'Eliminar la cita o reemplazarla por la norma que regula hoy la materia.';
      return it;
    }
    // Numeración anterior: el párrafo encaja mucho mejor con el artículo de la versión anterior.
    if (viejo && fuerte && viejo.m.length && !viejo.m.includes(num) && sViejo >= 0.3 && sViejo >= sAct * 1.6 + 0.08) {
      it.estado = 'renumerado';
      it.hallazgos.push(`El contenido del párrafo corresponde al ${it.etiqueta} ${masc(hist.nombre) ? 'del' : 'de la'} ${hist.nombre} («${viejo.t}»), no al ${it.etiqueta} vigente («${a.titulo || 's/t'}»).`, hist.cambio);
      if (viejo.n) it.hallazgos.push(viejo.n);
      proponerViejo();
      return it;
    }
    it.estado = 'vigente';
    if (a._alternativas && a._alternativas.length) it.hallazgos.push(`Hay más de una disposición con ese número en el texto vigente (${[a.num, ...a._alternativas.map(x => x.num)].join(', ')}); se eligió la que mejor encaja con el párrafo. Precisa de qué ley reformatoria proviene si corresponde.`);
    it.hallazgos.push(`Vigente${d.version ? ' (texto con reformas hasta el ' + N.fechaCorta(d.version) + ')' : ''}: «${a.titulo || (a.texto || '').replace(/\s+/g, ' ').slice(0, 110).trim() + '…'}».`);
    const nr = notaReforma(a); if (nr) it.hallazgos.push('Nota de reforma en el texto: ' + nr + '.');
    // Contenido que no encaja con el artículo citado.
    if (fuerte && mej[0] && mej[0].a !== a && sAct < 0.16 && mej[0].s >= 0.36 && mej[0].s >= 2.5 * sAct) {
      it.estado = 'revisar';
      it.hallazgos.push(`El contenido del párrafo no parece corresponder al ${it.etiqueta} («${a.titulo || ''}»). Verifica si la cita correcta es otra.`);
      for (const m of mej.slice(0, 2)) if (m.s >= 0.3 && m.a !== a) it.sugerencias.push(sug(d, m.a, 'encaja mejor con el párrafo', m.s));
      it.correccion = `Verificar si debe citarse ${it.sugerencias.map(s => s.a.num).join(' o ')} ${de(nn)} ${nn.sigla} en lugar de «${it.cita}».`;
    }
    const tr = transcripcion(texto, c, c.sig);
    const co = tr ? coincidencia(tr, a.texto) : null;
    if (co) {
      if (co.k < 0.85) {
        it.estado = 'revisar';
        it.hallazgos.push(`El texto transcrito entre comillas no coincide con el texto vigente (${Math.round(co.k * 100)} % de coincidencia): puede estar desactualizado, alterado o corresponder a otro artículo.` +
          (co.nuevas.length ? ` Palabras que no constan en el texto vigente: ${co.nuevas.join(', ')}.` : ''));
        it.correccion = it.correccion || `Actualizar la transcripción con el texto vigente ${it.tipo === 'disp' ? 'de la' : 'del'} ${it.etiqueta} ${de(nn)} ${nn.sigla} (ábrelo con «Ver artículo»).`;
      } else it.hallazgos.push(`La transcripción coincide con el texto vigente (${Math.round(co.k * 100)} %).`);
    }
    return it;
  }

  // ------------------------------------------------------------ presentación
  const ESTADOS = {
    vigente: { t: 'Vigente', c: 'ok', i: '✓' },
    revisar: { t: 'Revisar', c: 'pend', i: '!' },
    renumerado: { t: 'Numeración anterior', c: 'alerta', i: '↻' },
    derogado: { t: 'Artículo derogado', c: 'alerta', i: '✕' },
    derogada: { t: 'Norma derogada', c: 'alerta', i: '✕' },
    noexiste: { t: 'No existe', c: 'alerta', i: '✕' },
    noverif: { t: 'No verificable', c: 'gris', i: '○' },
    noid: { t: 'Norma no identificada', c: 'gris', i: '?' },
  };
  const esObs = it => !['vigente'].includes(it.estado);

  function fragmentoHTML(texto, it) {
    const ini = Math.max(0, it.ini - 140), fin = Math.min(texto.length, it.fin + 160);
    return (ini > 0 ? '…' : '') + esc(texto.slice(ini, it.ini)) + '<mark>' + esc(texto.slice(it.ini, it.fin)) + '</mark>' + esc(texto.slice(it.fin, fin)) + (fin < texto.length ? '…' : '');
  }
  function sugerenciaHTML(s) {
    const txt = (s.a.texto || '').trim();
    return `<details class="rev-sug"><summary><b>${esc(s.sigla)} ${esc(s.a.num)}</b> ${esc(s.a.titulo || '')} <span class="rev-mot">· ${esc(s.motivo)}</span></summary>
      <p>${esc(txt.slice(0, 900))}${txt.length > 900 ? '…' : ''}</p><a class="btn peq" href="#/doc/${esc(s.docId)}/${esc(s.a.id)}">Abrir el artículo →</a></details>`;
  }
  function itemHTML(texto, it, i) {
    const e = ESTADOS[it.estado];
    const nombre = it.norma ? it.norma.sigla : 'Norma no identificada';
    return `<article class="tarjeta rev-item ${e.c}" data-i="${i}">
      <header><span class="etiqueta ${e.c === 'gris' ? '' : e.c}">${e.i} ${esc(e.t)}</span><b>${esc(it.num ? it.etiqueta + ' · ' + nombre : it.etiqueta)}</b>
        ${it.art ? `<a class="rev-ir" href="#/doc/${esc(it.doc.id)}/${esc(it.art.id)}">Ver artículo →</a>` : ''}</header>
      <p class="rev-frag">${fragmentoHTML(texto, it)}</p>
      <ul class="rev-hall">${it.hallazgos.filter(Boolean).map(h => `<li>${esc(h)}</li>`).join('')}</ul>
      ${it.correccion ? `<div class="rev-corr"><b>Corrección sugerida:</b> ${esc(it.correccion)}</div>` : ''}
      ${it.sugerencias.length ? `<div class="rev-sugs">${it.sugerencias.map(sugerenciaHTML).join('')}</div>` : ''}
    </article>`;
  }

  function pintarResultados() {
    const cont = document.getElementById('rev-resultados');
    if (!cont || !ULTIMO) return;
    const { texto, items, normas } = ULTIMO;
    const cuenta = k => items.filter(it => it.estado === k).length;
    const obs = items.filter(esObs).length;
    const lista = items.map((it, i) => ({ it, i })).filter(({ it }) => FILTRO === 'todas' || (FILTRO === 'obs' ? esObs(it) : FILTRO === 'ok' ? it.estado === 'vigente' : false));
    const resumen = [
      ['vigente', cuenta('vigente')], ['revisar', cuenta('revisar')], ['renumerado', cuenta('renumerado')],
      ['derogado', cuenta('derogado') + cuenta('derogada')], ['noexiste', cuenta('noexiste')], ['noverif', cuenta('noverif') + cuenta('noid')],
    ].filter(x => x[1]);
    cont.innerHTML = `
      <section class="tarjeta rev-resumen">
        <div class="rev-cifras">${resumen.map(([k, n]) => `<div class="rev-cifra ${ESTADOS[k].c}"><b>${n}</b><span>${esc(k === 'derogado' ? 'Derogadas' : k === 'noverif' ? 'No verificables' : ESTADOS[k].t)}</span></div>`).join('')}</div>
        <p>${items.length ? `Se revisaron <b>${items.length}</b> citas${ULTIMO.nombre ? ' de «' + esc(ULTIMO.nombre) + '»' : ''}. ${obs ? `<b>${obs}</b> requieren atención.` : 'Todas las citas verificables están vigentes.'}` : 'No se encontraron citas de artículos ni normas en el texto.'}</p>
        ${normas.length ? `<p class="rev-normas">Normas detectadas: ${normas.map(({ n, k }) => `<span class="chip ${n.estado === 'derogada' ? 'rev-der' : ''}">${esc(n.sigla)} <span class="n">${k}</span></span>`).join(' ')}</p>` : ''}
        <div class="rev-acc">
          <div class="chips" role="tablist">${[['obs', `Con observaciones (${obs})`], ['ok', `Vigentes (${cuenta('vigente')})`], ['todas', `Todas (${items.length})`]].map(([k, t]) => `<button class="chip" data-filtro="${k}" aria-pressed="${FILTRO === k}">${esc(t)}</button>`).join('')}</div>
          <button class="btn peq" data-rev="copiar">${icono.copiar} Copiar informe</button>
          <button class="btn peq" data-rev="descargar">Descargar informe</button>
        </div>
      </section>
      ${lista.length ? lista.map(({ it, i }) => itemHTML(texto, it, i)).join('') : `<div class="vacio">${FILTRO === 'obs' ? 'Ninguna cita tiene observaciones.' : 'No hay citas en esta vista.'}</div>`}
      <p class="rev-aviso">La revisión es automática y orientativa: compara cada cita con los textos oficiales cargados en la app (con su fecha de última reforma) y con la numeración anterior de la LOSNCP y de su Reglamento. Verifica las sugerencias antes de usarlas en un documento oficial.</p>`;
  }

  function informeTexto() {
    const { items, nombre } = ULTIMO;
    const l = [`INFORME DE REVISIÓN DE BASE LEGAL${nombre ? ' — ' + nombre : ''}`, `Generado por Normativa CP el ${new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })}`, ''];
    const obs = items.filter(esObs), ok = items.filter(it => !esObs(it));
    l.push(`Citas revisadas: ${items.length} · Con observaciones: ${obs.length} · Vigentes: ${ok.length}`, '');
    obs.forEach((it, k) => {
      l.push(`${k + 1}. «${it.cita}»${it.norma ? ' (' + it.norma.sigla + ')' : ''} — ${ESTADOS[it.estado].t.toUpperCase()}`);
      for (const h of it.hallazgos.filter(Boolean)) l.push('   - ' + h);
      if (it.correccion) l.push('   Corrección sugerida: ' + it.correccion);
      for (const s of it.sugerencias) l.push(`   Artículo sugerido: ${s.sigla} ${s.a.num} ${s.a.titulo || ''} (${s.motivo})`);
      l.push('');
    });
    if (ok.length) { l.push('Citas vigentes:'); for (const it of ok) l.push(`   - ${it.etiqueta} ${it.norma ? it.norma.sigla : ''}: ${it.art ? it.art.titulo || '' : ''}`); }
    l.push('', 'Revisión automática y orientativa: verifica las sugerencias antes de usarlas en un documento oficial.');
    return l.join('\n');
  }

  // ------------------------------------------------------------ vista
  function vista() {
    const v = document.getElementById('vista');
    v.innerHTML = `
      <div class="encabezado"><div><h1>Revisión de base legal</h1>
        <p>Sube un PDF o un Word, o pega el texto. La app encuentra cada artículo y norma citados, verifica si existen y están vigentes, detecta normas derogadas y numeraciones anteriores, y te propone el artículo correcto. Todo se analiza en este equipo: no se envía nada a internet ni requiere suscripción.</p></div>
        <span class="firma">by Hernando Mendoza</span></div>
      <section class="tarjeta" style="padding:18px">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <label class="btn primario" style="cursor:pointer">${icono.subir || ''} Subir PDF o Word<input type="file" id="rev-archivo" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" hidden></label>
          <span id="rev-nombre" class="rev-nombre">${ULTIMO && ULTIMO.nombre ? esc(ULTIMO.nombre) : 'o pega el texto abajo'}</span>
        </div>
        <textarea id="rev-texto" rows="8" placeholder="Pega aquí el informe, resolución, contrato, pliego u oficio. Ej.: «De conformidad con el artículo 52.1 de la LOSNCP y el artículo 79 del Reglamento General…»">${ULTIMO ? esc(ULTIMO.texto) : ''}</textarea>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center">
          <button class="btn primario" data-rev="analizar">${icono.buscar} Revisar base legal</button>
          <button class="btn peq" data-rev="limpiar">Limpiar</button>
          <span id="rev-estado" class="rev-nombre"></span>
        </div>
      </section>
      <div id="rev-resultados"></div>`;
    if (ULTIMO) pintarResultados();
    v.querySelector('#rev-archivo').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const est = document.getElementById('rev-estado');
      est.textContent = 'Leyendo ' + f.name + '…';
      try {
        const t = await leerArchivo(f);
        document.getElementById('rev-texto').value = t;
        document.getElementById('rev-nombre').textContent = f.name;
        await ejecutar(t, f.name);
      } catch (err) { est.textContent = ''; aviso(err.message, 7000); }
      e.target.value = '';
    };
  }

  async function ejecutar(t, nombre) {
    const est = document.getElementById('rev-estado');
    if (!t || t.trim().length < 10) return aviso('Pega un texto o sube un archivo para revisar.');
    est.textContent = 'Analizando…';
    try {
      const r = await analizar(t, faltan => { est.textContent = 'Cargando textos oficiales (' + faltan.map(id => (E.fuentes.favoritos.find(f => f.id === id) || {}).sigla || id).join(', ') + ')…'; });
      ULTIMO = { ...r, nombre: nombre || (ULTIMO && ULTIMO.texto === t ? ULTIMO.nombre : '') };
      FILTRO = r.items.some(esObs) ? 'obs' : 'todas';
      est.textContent = '';
      pintarResultados();
      const res = document.getElementById('rev-resultados');
      if (res) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { est.textContent = ''; aviso('No se pudo revisar: ' + err.message, 7000); console.error(err); }
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-rev],[data-filtro]');
    if (!b || !document.getElementById('rev-texto')) return;
    if (b.dataset.filtro) { FILTRO = b.dataset.filtro; pintarResultados(); return; }
    const acc = b.dataset.rev;
    if (acc === 'analizar') ejecutar(document.getElementById('rev-texto').value, document.getElementById('rev-nombre').textContent.replace(/^o pega el texto abajo$/, ''));
    else if (acc === 'limpiar') { ULTIMO = null; vista(); }
    else if (acc === 'copiar') { try { await navigator.clipboard.writeText(informeTexto()); aviso('Informe copiado'); } catch { aviso('No se pudo copiar'); } }
    else if (acc === 'descargar') {
      const blob = new Blob([informeTexto()], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'Revision_base_legal' + (ULTIMO.nombre ? '_' + ULTIMO.nombre.replace(/\.[^.]+$/, '').replace(/[^\wáéíóúñÁÉÍÓÚÑ-]+/g, '_') : '') + '.txt';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
  });

  N.vistas.revisar = vista;
  N.revisor = { analizar, leerDOCX, plano };
})();
