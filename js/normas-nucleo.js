/* Núcleo del módulo «Normas nuevas»: convierte el texto de cualquier norma en el formato de la app
   (artículos, disposiciones, estructura y notas), valida la división, compara versiones y arma los
   archivos que se publican en data/normas/. No tiene código específico por norma.
   Funciona en el navegador (window.NormasNucleo) y en Node (require) para las pruebas. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica;
  else raiz.NormasNucleo = fabrica(raiz.Importador);
})(typeof self !== 'undefined' ? self : this, function (Importador) {
  'use strict';

  const TIPOS = ['ley', 'codigo', 'reglamento', 'resolucion', 'acuerdo', 'decreto', 'norma tecnica', 'ordenanza', 'otro'];
  const TIPO_TEXTO = { ley: 'Ley', codigo: 'Código', reglamento: 'Reglamento', resolucion: 'Resolución', acuerdo: 'Acuerdo', decreto: 'Decreto', 'norma tecnica': 'Norma técnica', ordenanza: 'Ordenanza', otro: 'Otro' };
  const ESTADOS = ['vigente', 'derogada'];
  const RUTA = 'data/normas';

  const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const slug = s => sinTildes(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  /** Id de la norma a partir de su sigla: «R.E-SERCOP-2026-0008» → «re-sercop-2026-0008». */
  function idNorma(sigla) { return slug(sigla).slice(0, 60); }

  /** Id de un artículo a partir de su número, igual que el importador: «Art. 5.1» → «art-5-1», «DT Primera» → «dt-primera». */
  function idDeNum(num) {
    const n = String(num || '').trim();
    const m = n.match(/^Art\.?\s*(.+)$/i);
    if (m) return 'art-' + m[1].replace(/[^\w]+/g, '-').replace(/-+$/, '').toLowerCase();
    return n.toLowerCase().replace(/[^\wáéíóúñ]+/g, '-').replace(/^-+|-+$/g, '') || 'unidad';
  }

  /** Texto pegado o extraído de un DOCX → «páginas» de líneas (el formato que usa el importador). */
  function lineasDeTexto(texto) {
    const lineas = String(texto || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim());
    return [lineas.filter(Boolean)];
  }

  // Artículos innumerados: «Art. ...-», «Art. (...)», «Artículo innumerado», «Art. s/n». Se numeran
  // según el artículo anterior («Art. 5 innumerado 1») para poder citarlos y enlazarlos.
  const RE_INNUM = /^(?:Art[íi]culo|ART[ÍI]CULO|Art\.|ART\.)\s*(?:innumerado|INNUMERADO|\(\s*\.{2,3}\s*\)|\.{2,3}|s\/n|S\/N)\s*(?:\.\s*[-–—]|[-–—]|\.|:)?\s*/;
  const RE_NUM = /^(?:Art[íi]culo|ART[ÍI]CULO|Art\.|ART\.)\s*(\d+(?:\.\d+)*)/;
  const MARCA = 900; // «Art. 5 (901)» es el innumerado 1 tras el Art. 5 (solo durante el análisis)
  // Artículos con letra («Art. 233 A.-», «Art. 233-A.-»): se conservan como «Art. 233 A» (id art-233-a).
  const RE_LETRA = /^(?:Art[íi]culo|ART[ÍI]CULO|Art\.|ART\.)\s*(\d+)\s*[-–]?\s*([A-H])\s*(?:\.\s*[-–—]|[-–—]|\.)\s*/;
  const MARCA_LETRA = 800; // «Art. 233 (801)» = «Art. 233 A» durante el análisis
  // «DISPOSICIÓN FINAL» seguida directamente del texto (sin «PRIMERA.-» / «ÚNICA.-»): se marca como única.
  const RE_DISP_TIT = /^DISPOSICI[OÓ]N(?:ES)?\s+(GENERAL(?:ES)?|TRANSITORIA(?:S)?|DEROGATORIA(?:S)?|REFORMATORIA(?:S)?|FINAL(?:ES)?)\s*\.?:?$/i;
  const RE_ORD_INI = /^(PRIMER[AO]?|SEGUND[AO]|TERCER[AO]?|CUART[AO]|QUINT[AO]|SEXT[AO]|S[EÉ]PTIM[AO]|OCTAV[AO]|NOVEN[AO]|D[EÉ]CIM[AO]|UND[EÉ]CIM[AO]|DUOD[EÉ]CIM[AO]|VIG[EÉ]SIM[AO]|TRIG[EÉ]SIM[AO]|[ÚU]NIC[AO])\b/i;
  const RE_GRUPO_ORD = /^(LIBRO|T[ÍI]TULO|CAP[ÍI]TULO|SECCI[ÓO]N|PAR[ÁA]GRAFO|SUBSECCI[ÓO]N)\s+(\d+)\s*(?:o|º|°|a|ª)\.?\s*(?=$|[A-ZÁÉÍÓÚÑ])/i;
  const RE_CITA_SUELTA = /^(?:Art[íi]culo|Art\.|art\.)\s*\d+(?:\s*[A-H])?\.?$/;
  function marcarInnumerados(paginas) {
    let previo = '0', k = 0;
    paginas = paginas.map(ls => ls.map((l, i) => {
      if (i > 0 && RE_DISP_TIT.test(ls[i - 1]) && !RE_ORD_INI.test(l) && !RE_DISP_TIT.test(l) && !/^(Art|CAP|T[ÍI]TULO|LIBRO)/i.test(l)) return 'ÚNICA.- ' + l;
      // «Parágrafo 1o.», «Capítulo 2º» → «Parágrafo 1», «Capítulo 2»
      return l.replace(RE_GRUPO_ORD, '$1 $2 ');
    }).map(l => l.trim()));
    // Una cita partida al final de una línea («…según el» / «Art. 386.») no es un artículo nuevo: se une.
    paginas = paginas.map(ls => ls.reduce((r, l) => {
      const ant = r[r.length - 1];
      if (ant && RE_CITA_SUELTA.test(l) && /[a-záéíóúñ,]$/.test(ant)) r[r.length - 1] = ant + ' ' + l; else r.push(l);
      return r;
    }, []));
    return paginas.map(ls => ls.map(l => {
      const mi = l.match(RE_INNUM);
      if (mi) { k++; return `Art. ${previo} (${MARCA + k}).- ` + l.slice(mi[0].length); }
      const ml = l.match(RE_LETRA);
      if (ml) return `Art. ${ml[1]} (${MARCA_LETRA + ml[2].charCodeAt(0) - 64}).- ` + l.slice(ml[0].length);
      const mn = l.match(RE_NUM);
      if (mn) { previo = mn[1]; k = 0; }
      return l;
    }));
  }

  const RE_NOTA = /^(Notas?\s*:|\(?(?:Reformad|Sustituid|Agregad|Derogad|Incorporad|Suprimid|Renumerad|Modificad)[oa]s?\s+por\b)/i;

  /** Divide la norma y devuelve { articulos, modo, avisos }. */
  function analizar(paginas, opciones = {}) {
    if (!Importador) throw new Error('Falta el importador');
    const { unidades, modo } = opciones.porPaginas
      ? { modo: 'paginas', unidades: paginas.map((ls, i) => ({ id: 'pag-' + (i + 1), num: 'Pág. ' + (i + 1), titulo: '', grupo: '', texto: Importador.unirParrafos(ls) })).filter(u => u.texto.trim()) }
      : Importador.dividir(marcarInnumerados(paginas));
    const articulos = unidades.map(u => {
      const a = { id: u.id, num: u.num, titulo: u.titulo || '', grupo: u.grupo || '', padre: u.padre || '', capitulo: u.capitulo || '', texto: u.texto || '' };
      const mi = a.num.match(/^Art\. (.+) \((\d+)\)$/);
      if (mi && +mi[2] > MARCA) { a.num = `Art. ${mi[1]} innumerado ${+mi[2] - MARCA}`; a.innumerado = true; }
      else if (mi && +mi[2] > MARCA_LETRA && +mi[2] <= MARCA_LETRA + 8) a.num = `Art. ${mi[1]} ${String.fromCharCode(64 + +mi[2] - MARCA_LETRA)}`;
      // «Art. 74.- (Sustituido por …).- Texto»: la nota de reforma no es el título del artículo.
      if (/^\(/.test(a.titulo) && RE_NOTA.test(a.titulo)) { a.texto = a.titulo + '.\n' + a.texto; a.titulo = ''; }
      a.notas = a.texto.split('\n').filter(l => RE_NOTA.test(l.trim()));
      return a;
    });
    // Normas sin epígrafes (p. ej. el Código Civil): si casi ningún artículo tiene título, los «títulos»
    // detectados son en realidad la primera frase del texto y se devuelven a su lugar.
    const arts = articulos.filter(a => a.num.startsWith('Art.'));
    const conTitulo = arts.filter(a => a.titulo);
    if (arts.length >= 20 && conTitulo.length < arts.length * 0.15) {
      for (const a of conTitulo) { a.texto = a.titulo + (/\d[oaº°ª]?$/.test(a.titulo) ? '.- ' : '. ') + a.texto; a.titulo = ''; }
    }
    asegurarIds(articulos);
    return { articulos, modo, avisos: validar(articulos, modo) };
  }

  /** Recalcula los ids desde el número y los hace únicos (los repetidos llevan -2, -3…). */
  function asegurarIds(articulos) {
    const vistos = new Map();
    for (const a of articulos) {
      const base = a.num === 'Preámbulo' ? 'preambulo' : idDeNum(a.num);
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      a.id = n === 1 ? base : base + '-' + n;
    }
    return articulos;
  }

  const numEntero = num => { const m = String(num).match(/^Art\. (\d+)$/); return m ? +m[1] : null; };

  /** Revisa la división: números repetidos, saltos de numeración, cortes dudosos. */
  function validar(articulos, modo) {
    const avisos = [];
    if (modo === 'paginas') avisos.push({ tipo: 'sin-articulos', texto: 'No se reconocieron artículos: la norma quedará dividida por páginas. Revisa si el texto tiene «Art.» o «Artículo» al inicio de cada artículo.' });
    const cuenta = new Map();
    articulos.forEach((a, i) => { const k = a.num.toLowerCase(); if (!cuenta.has(k)) cuenta.set(k, []); cuenta.get(k).push(i); });
    for (const [, idx] of cuenta) if (idx.length > 1 && articulos[idx[0]].num !== 'Preámbulo') avisos.push({ tipo: 'repetido', i: idx[1], texto: `«${articulos[idx[0]].num}» aparece ${idx.length} veces. Si es un artículo distinto, cámbiale el número (p. ej. «${articulos[idx[0]].num}.1»); si es el mismo artículo cortado, únelo.` });
    let previo = null;
    articulos.forEach((a, i) => {
      const n = numEntero(a.num);
      if (n !== null) {
        if (previo !== null && n > previo + 1 && n - previo <= 40) avisos.push({ tipo: 'salto', i, texto: `Después del Art. ${previo} sigue el Art. ${n}: faltan ${n - previo - 1 === 1 ? 'el ' + (previo + 1) : 'del ' + (previo + 1) + ' al ' + (n - 1)}. Puede ser un artículo pegado al anterior o derogado.` });
        if (previo !== null && n < previo && !/reformatoria/i.test(a.grupo)) avisos.push({ tipo: 'orden', i, texto: `El Art. ${n} aparece después del Art. ${previo}. Revisa si es una cita dentro de otro artículo.` });
        previo = n;
      }
      if (a.num !== 'Preámbulo' && a.texto.trim().length < 12) avisos.push({ tipo: 'corto', i, texto: `«${a.num}» casi no tiene texto: puede ser un corte mal hecho.` });
      if (a.texto.length > 20000) avisos.push({ tipo: 'largo', i, texto: `«${a.num}» es muy largo (${Math.round(a.texto.length / 1000)} mil caracteres): puede tener otros artículos pegados.` });
      if (a.innumerado) avisos.push({ tipo: 'innumerado', i, texto: `Artículo innumerado numerado como «${a.num}». Puedes cambiarle el número si la norma lo cita de otra forma.` });
    });
    return avisos;
  }

  // ---- edición en la vista de revisión (funciones puras: devuelven una lista nueva)
  function unirConSiguiente(articulos, i) {
    if (i < 0 || i >= articulos.length - 1) return articulos;
    const l = articulos.map(a => ({ ...a }));
    const a = l[i], b = l[i + 1];
    a.texto = (a.texto + '\n' + b.num + '.- ' + (b.titulo ? b.titulo + '.- ' : '') + b.texto).trim();
    a.notas = (a.notas || []).concat(b.notas || []);
    l.splice(i + 1, 1);
    return asegurarIds(l);
  }
  function dividirEn(articulos, i, posicion, numNuevo) {
    const l = articulos.map(a => ({ ...a }));
    const a = l[i];
    if (!a || posicion <= 0 || posicion >= a.texto.length) return articulos;
    const resto = a.texto.slice(posicion).trim();
    a.texto = a.texto.slice(0, posicion).trim();
    const n = String(numNuevo || '').trim() || a.num + ' (parte 2)';
    l.splice(i + 1, 0, { id: '', num: /^(\d|[ivxl]+$)/i.test(n) ? 'Art. ' + n : n, titulo: '', grupo: a.grupo, padre: a.padre, capitulo: a.capitulo, texto: resto, notas: resto.split('\n').filter(x => RE_NOTA.test(x.trim())) });
    return asegurarIds(l);
  }
  function cambiar(articulos, i, campos) {
    const l = articulos.map(a => ({ ...a }));
    if (!l[i]) return articulos;
    if (campos.num !== undefined) { const n = String(campos.num).trim(); l[i].num = /^\d/.test(n) ? 'Art. ' + n : n; delete l[i].innumerado; }
    if (campos.titulo !== undefined) l[i].titulo = String(campos.titulo).trim();
    if (campos.texto !== undefined) { l[i].texto = String(campos.texto); l[i].notas = l[i].texto.split('\n').filter(x => RE_NOTA.test(x.trim())); }
    return asegurarIds(l);
  }
  function eliminar(articulos, i) { const l = articulos.filter((_, k) => k !== i).map(a => ({ ...a })); return asegurarIds(l); }

  // ---- metadatos
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  function validarMeta(m) {
    const e = [];
    if (!m.sigla || !/^[A-Za-zÁÉÍÓÚÑ0-9][A-Za-zÁÉÍÓÚÑ0-9.\-\/ ]{1,29}$/.test(m.sigla.trim())) e.push('La sigla es obligatoria (2 a 30 letras, números, puntos o guiones). Ej.: RLOEP, R.E-SERCOP-2026-0008.');
    if (!m.titulo || m.titulo.trim().length < 5) e.push('Escribe el título completo de la norma.');
    if (!TIPOS.includes(m.tipo)) e.push('Elige el tipo de norma.');
    if (m.ultimaReforma && !ISO.test(m.ultimaReforma)) e.push('La fecha de última reforma debe tener el formato AAAA-MM-DD.');
    if (!ESTADOS.includes(m.estado)) e.push('Elige si está vigente o derogada.');
    return e;
  }

  /** Arma el documento en el formato de la app (el mismo que leen el lector, el buscador y el conector). */
  function armarDoc(meta, articulos, extra = {}) {
    const sigla = meta.sigla.trim();
    const id = meta.id || idNorma(sigla);
    const instrumento = [TIPO_TEXTO[meta.tipo] || '', meta.emisor, meta.registroOficial].map(x => (x || '').trim()).filter(Boolean).join(' · ');
    return {
      id, sigla, titulo: meta.titulo.trim(), tipo: 'norma', tipoNorma: meta.tipo, emisor: (meta.emisor || '').trim(),
      registroOficial: (meta.registroOficial || '').trim(), instrumento, version: meta.ultimaReforma || '', estado: meta.estado || 'vigente',
      fuente: (meta.fuente || '').trim(), origen: 'norma', tipoUnidad: articulos.some(a => a.num.startsWith('Pág.')) ? 'pagina' : 'articulo',
      articulos: articulos.map(a => {
        const o = { id: a.id, num: a.num, titulo: a.titulo || '', grupo: a.grupo || '', texto: a.texto || '' };
        if (a.padre) o.padre = a.padre;
        if (a.capitulo) o.capitulo = a.capitulo;
        if (a.notas && a.notas.length) o.notas = a.notas;
        return o;
      }),
      publicado: extra.publicado || new Date().toISOString(),
      ...(extra.cambios ? { cambios: extra.cambios } : {}),
      ...(extra.versiones ? { versiones: extra.versiones } : {}),
    };
  }

  const huella = t => sinTildes(t).toLowerCase().replace(/[^a-z0-9ñ]+/g, '');
  /** Qué artículos cambiaron entre dos versiones (por número de artículo). */
  function comparar(anterior, nuevo) {
    const mapa = l => { const m = new Map(); for (const a of (l && l.articulos) || []) if (!m.has(a.num)) m.set(a.num, a); return m; };
    const va = mapa(anterior), vn = mapa(nuevo);
    const agregados = [], eliminados = [], modificados = [];
    let iguales = 0;
    for (const [num, a] of vn) {
      const b = va.get(num);
      if (!b) agregados.push(num);
      else if (huella(b.titulo + ' ' + b.texto) !== huella(a.titulo + ' ' + a.texto)) modificados.push(num);
      else iguales++;
    }
    for (const num of va.keys()) if (!vn.has(num)) eliminados.push(num);
    return { desde: (anterior && anterior.version) || '', hasta: (nuevo && nuevo.version) || '', agregados, eliminados, modificados, iguales };
  }

  const entradaIndice = d => ({
    id: d.id, sigla: d.sigla, titulo: d.titulo, tipo: d.tipoNorma, emisor: d.emisor, registroOficial: d.registroOficial,
    ultimaReforma: d.version, estado: d.estado, articulos: d.articulos.length, archivo: `${RUTA}/${d.id}.json`, publicado: d.publicado,
    versiones: d.versiones || [],
  });

  /**
   * Prepara los archivos a publicar. indice: contenido actual de data/normas/indice.json (o null);
   * anterior: versión publicada de la misma norma (o null). Si hay anterior, se guarda como histórica.
   */
  function paquete(meta, articulos, indice, anterior) {
    const publicado = new Date().toISOString();
    const id = meta.id || idNorma(meta.sigla);
    const archivos = [];
    let versiones = (anterior && anterior.versiones) || [];
    let cambios = null;
    if (anterior) {
      const etiqueta = (anterior.version || (anterior.publicado || '').slice(0, 10) || 'anterior') + '-' + (anterior.publicado || publicado).replace(/[^0-9]/g, '').slice(0, 14);
      const rutaHist = `${RUTA}/historico/${id}/${etiqueta}.json`;
      archivos.push({ ruta: rutaHist, contenido: JSON.stringify({ ...anterior, historica: true }) });
      versiones = [{ ultimaReforma: anterior.version || '', publicado: anterior.publicado || '', archivo: rutaHist, articulos: (anterior.articulos || []).length }].concat(versiones);
    }
    const doc = armarDoc({ ...meta, id }, articulos, { publicado, versiones });
    if (anterior) { cambios = comparar(anterior, doc); doc.cambios = cambios; }
    archivos.unshift({ ruta: `${RUTA}/${id}.json`, contenido: JSON.stringify(doc) });
    const normas = ((indice && indice.normas) || []).filter(n => n.id !== id).concat([entradaIndice(doc)]).sort((a, b) => a.sigla.localeCompare(b.sigla));
    archivos.push({ ruta: `${RUTA}/indice.json`, contenido: JSON.stringify({ actualizado: publicado, normas }, null, 1) });
    return { id, doc, cambios, archivos };
  }

  // ---- DOCX (Word): se descomprime word/document.xml y se toma el texto de cada párrafo.
  async function inflar(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const r = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await r.arrayBuffer());
  }
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decodificar = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()]);
  async function textoDeDOCX(buffer) {
    const u8 = new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('El archivo no es un DOCX válido.');
    const total = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true), xml = null;
    for (let i = 0; i < total; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
      const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const nombre = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln));
      if (nombre === 'word/document.xml') {
        const ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        const datos = u8.subarray(ini, ini + tam);
        xml = new TextDecoder().decode(metodo === 0 ? datos : await inflar(datos));
        break;
      }
      p += 46 + ln + le + lc;
    }
    if (!xml) throw new Error('El DOCX no tiene texto (word/document.xml).');
    const cuerpo = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, ''); // texto tachado en control de cambios
    return cuerpo.split(/<\/w:p>/).map(par => {
      let t = '';
      for (const m of par.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)) t += m[1] !== undefined ? decodificar(m[1]) : m[0] === '<w:tab/>' ? ' ' : '\n';
      return t;
    }).join('\n');
  }

  /** Lista de archivos publicable: solo data/normas/, solo JSON, sin «..». */
  function rutaPermitida(r) { return /^data\/normas\/[a-z0-9][a-z0-9\-_/.]*\.json$/.test(r) && !r.includes('..'); }

  return { TIPOS, TIPO_TEXTO, ESTADOS, RUTA, idNorma, idDeNum, lineasDeTexto, marcarInnumerados, analizar, asegurarIds, validar, unirConSiguiente, dividirEn, cambiar, eliminar, validarMeta, armarDoc, comparar, paquete, rutaPermitida, textoDeDOCX };
});
