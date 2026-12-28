// ------------------------------------------------------------------ Conector para Claude (MCP)
// Servidor MCP remoto (Streamable HTTP, respuestas JSON) que deja a Claude consultar SOLO los textos
// vigentes de Normativa CP. Los datos salen de data/mcp/ (generado por scripts/corpus_mcp.js) y de
// data/fuentes.json (temas de los módulos, con los artículos verificados a mano).

const VERSIONES = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const INSTRUCCIONES = `Normativa CP es la biblioteca de normativa ecuatoriana VIGENTE de un servidor público (contratación pública, planificación y presupuesto, vivienda, discapacidad, catastro, trabajo y procedimiento administrativo). La LOSNCP fue reformada integralmente en octubre de 2025 y su Reglamento General (RGLOSNCP) tiene las reformas del Decreto 461 de julio de 2026.
Reglas obligatorias:
1. Fundamenta toda respuesta legal EXCLUSIVAMENTE en textos obtenidos con estas herramientas. No uses internet ni textos que recuerdes de memoria: pueden ser versiones derogadas (la numeración del Reglamento cambió).
2. Flujo: temas_relacionados (artículos verificados a mano) → buscar_normativa (varias búsquedas con sinónimos y por cada norma pertinente) → leer_articulos (texto completo de cada artículo que vayas a citar y de los que estos remitan).
3. Cita cada afirmación como [SIGLA Art. N] y copia cifras, plazos y términos literalmente.
4. Si algo no aparece tras buscarlo, dilo («no consta en la normativa de la app») y no lo completes con suposiciones. Marca como «a verificar» cualquier dato práctico (funcionamiento del Portal, resoluciones del SERCOP no incluidas).
4a. Resoluciones, decretos y acuerdos publicados en el Registro Oficial (SERCOP, Contraloría, Presidencia, ministerios…) NO son parte de las normas fijas: búscalos con buscar_documentos_ro y léelos con leer_documento_ro solo cuando la pregunta los necesite. Tú decides si sirven. Son textos sin consolidar: revisa los documentos posteriores que los mencionan (la herramienta los lista), di la fecha y el número del documento y advierte que su vigencia debe verificarse. La ley y el reglamento vigentes prevalecen sobre ellos.
5. OBLIGATORIO: escribe CADA cita como enlace markdown, copiando la «Cita con enlace» que entrega la herramienta, p. ej. [LOSNCP Art. 109](https://…). Nunca la dejes como texto plano entre corchetes: el usuario verifica tocando el enlace, que abre el artículo en su aplicación.
6. Los pronunciamientos de la PGE anteriores a octubre de 2025 pueden referirse a textos derogados: adviértelo; prevalece la norma vigente.`;

const VACIAS = new Set(('a al ante bajo cabe con contra de del desde durante en entre hacia hasta mediante para por segun sin sobre tras ' +
  'el la los las lo un una unos unas y o u e ni que se su sus es son ser sera como cual cuales cuando donde quien quienes ' +
  'debe deben puede pueden hay este esta estos estas ese esa eso esto mas muy ya no si le les me mi tu nos cuanto que ' +
  'procedimiento aplicar caso casos forma manera tiene tienen hace hacer segun ley articulo articulos norma normas').split(' '));
const SINONIMOS = {
  cronograma: ['plazo', 'programa'], multa: ['multas', 'sancion'], multas: ['multa'], incumplimiento: ['incumpla', 'retardo', 'mora'],
  fiscalizador: ['fiscalizacion'], administrador: ['administracion'], tdr: ['terminos', 'referencia', 'especificaciones'], necesidad: ['necesidades', 'estudios'],
  especificacion: ['estudios', 'disenos', 'planos'], licitacion: ['pliegos'], multar: ['multa', 'multas'], sancionar: ['multa', 'sancion'],
  subir: ['publicar', 'portal', 'reportar', 'relevante'], plataforma: ['portal', 'herramientas'], soce: ['portal', 'herramientas'], publicar: ['portal', 'relevante'], reportar: ['portal', 'reportada'],
  denuncia: ['reclamo', 'reclamaciones', 'supervision'], reclamo: ['reclamaciones', 'denuncia', 'supervision'], adjudicar: ['adjudicacion'],
  terminacion: ['terminar'], complementario: ['complementarios'], garantia: ['garantias'], anticipo: ['anticipos'],
};
const normLen = s => Array.from(String(s || '')).map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join('');
const raiz = w => w.length > 5 ? w.replace(/(es|s)$/, '') : w;
const palabras = t => normLen(t).split(/[^a-z0-9ñ]+/).filter(w => w.length > 2 && !VACIAS.has(w));
const terminos = q => { const t = palabras(q).map(raiz); return [...new Set(t.concat(t.flatMap(x => (SINONIMOS[x] || []).map(raiz))))]; };

// ---- carga del corpus (en memoria por instancia del Worker, se renueva cada 10 minutos)
let CORPUS = null;
/** Olvida el corpus en memoria (tras publicar una norma, o en las pruebas). */
export function reiniciarCorpus() { CORPUS = null; }
async function corpus(leer) {
  if (CORPUS && Date.now() - CORPUS.t < 600000) return CORPUS;
  const pedir = async ruta => { const r = await leer(ruta); if (!r.ok) throw new Error('No se pudo leer ' + ruta + ' (' + r.status + ')'); return r.json(); };
  const [ind, fuentes] = await Promise.all([pedir('data/mcp/indice.json'), pedir('data/fuentes.json').catch(() => ({}))]);
  const docs = await Promise.all(ind.docs.map(d => pedir('data/mcp/docs/' + d.archivo).catch(() => null)));
  // Normas incorporadas con el módulo «Normas nuevas»: se leen directo de data/normas/ para que el conector
  // las tenga apenas se publican (sin esperar a que se regenere el corpus) y siempre en su última versión.
  const registro = await pedir('data/normas/indice.json').catch(() => ({ normas: [] }));
  const nuevas = (await Promise.all((registro.normas || []).map(n => pedir(n.archivo).catch(() => null)))).filter(Boolean).map(docDeNorma);
  const idsNuevas = new Set(nuevas.map(d => d.id));
  const lista = docs.filter(d => d && !idsNuevas.has(d.id)).concat(nuevas);
  const porId = new Map(lista.map(d => [d.id, d]));
  // Reformas posteriores conocidas que aún no están en el texto de la app (fuentes.json: ultimaReforma).
  for (const f of fuentes.favoritos || []) {
    const d = porId.get(f.id);
    if (d && f.ultimaReforma && (!d.version || d.version < f.ultimaReforma)) d.aviso = f.ultimaReformaTexto || ('Tiene reformas posteriores (' + f.ultimaReforma + ')');
    // Notas de reforma por artículo (fuentes.json: notas), las mismas que muestra el lector de la app.
    if (d && f.notas) for (const a of d.articulos) if (f.notas[a.i]) a.nota = f.notas[a.i];
  }
  const unidades = [], df = new Map();
  for (const d of lista) for (const a of d.articulos) {
    const toks = palabras(a.t + ' ' + a.x).map(raiz);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    unidades.push({ d, a, tf, tit: new Set(palabras(a.t).map(raiz)), largo: toks.length });
  }
  const temas = [], dfT = new Map();
  for (const m of fuentes.modulos || []) for (const b of m.bloques || []) for (const t of b.temas || []) {
    const tit = palabras(t.titulo + ' ' + (b.titulo || '')).map(raiz);
    const cuerpo = palabras([t.resumen || '', t.guia ? (t.guia.titulo || '') + ' ' + (t.guia.items || []).map(x => x.t + ' ' + x.d).join(' ') : ''].join(' ')).map(raiz);
    const tf = new Map();
    for (const w of tit) tf.set(w, (tf.get(w) || 0) + 3);
    for (const w of cuerpo) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) dfT.set(w, (dfT.get(w) || 0) + 1);
    temas.push({ m, b, t, tf, largo: tit.length * 3 + cuerpo.length });
  }
  // Normas nuevas: cada capítulo o grupo funciona como tema, con sus artículos como «verificados».
  for (const d of nuevas) {
    const grupos = new Map();
    for (const a of d.articulos) if (a.g && a.i) { if (!grupos.has(a.g)) grupos.set(a.g, []); grupos.get(a.g).push(a); }
    for (const [g, arts] of grupos) {
      const tit = palabras(g + ' ' + d.titulo + ' ' + d.sigla).map(raiz);
      const cuerpo = palabras(arts.map(a => a.t).join(' ')).map(raiz);
      const tf = new Map();
      for (const w of tit) tf.set(w, (tf.get(w) || 0) + 3);
      for (const w of cuerpo) tf.set(w, (tf.get(w) || 0) + 1);
      for (const w of tf.keys()) dfT.set(w, (dfT.get(w) || 0) + 1);
      temas.push({ m: { titulo: 'Norma incorporada' }, b: { titulo: d.sigla }, t: { titulo: g.split(' › ').pop(), resumen: `${d.sigla} — ${d.titulo}. Artículos: ${arts.slice(0, 20).map(a => a.n + (a.t ? ' (' + a.t + ')' : '')).join('; ')}`, refs: arts.slice(0, 12).map(a => d.id + ':' + a.n) }, tf, largo: tit.length * 3 + cuerpo.length });
    }
  }
  CORPUS = { t: Date.now(), docs: lista, porId, unidades, df, temas, dfT };
  return CORPUS;
}

// Documento de data/normas/ (formato de la app) → formato compacto del corpus.
function docDeNorma(d) {
  return {
    id: d.id, sigla: d.sigla || '', titulo: d.titulo || '', instrumento: d.instrumento || '', version: d.version || '', fuente: d.fuente || '',
    origen: 'norma', tipo: 'norma', tipoNorma: d.tipoNorma || '', estado: d.estado || 'vigente', tipoUnidad: d.tipoUnidad || 'articulo',
    articulos: (d.articulos || []).map(a => ({ i: a.id || '', n: a.num || '', t: a.titulo || '', g: [a.padre, a.capitulo, a.grupo].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(' › '), x: a.texto || '' })),
  };
}

// Un artículo que DEFINE lo buscado («Se llama fuerza mayor o caso fortuito…», «Fianza es…») va primero.
const RE_DEFINE = /^(se (llama|llaman|entiende|entienden|denomina|denominan|considera|consideran|define|definen)\b|para (los )?efectos\b|[a-zñ ]{3,60}\b(es|son) (aquel|aquella|aquellos|aquellas|el|la|los|las|un|una|una obligacion|un contrato)\b)/;
function definicion(u, terms) {
  if (!u.ini) u.ini = normLen((u.a.x || '').slice(0, 160));
  if (!RE_DEFINE.test(u.ini)) return 1;
  const toks = new Set(palabras(u.ini).map(raiz));
  return terms.every(t => toks.has(t)) ? 3 : 1;
}

function puntuar(tf, terms, idf, tit) {
  let p = 0, n = 0;
  for (const t of terms) {
    let f = tf.get(t) || 0;
    if (!f) for (const [k, v] of tf) { if (k.length > 4 && t.length > 4 && (k.startsWith(t) || t.startsWith(k))) f += v; }
    if (!f) continue;
    n++;
    p += idf(t) * (1 + Math.log(f)) * (tit && tit.has(t) ? 2.5 : 1);
  }
  return { p, n };
}

// ---- resolución de nombres de norma y de artículos
function docsDe(C, norma) {
  if (!norma) return null;
  const q = normLen(norma).trim();
  if (q === 'pge' || q.includes('procuradur')) return C.docs.filter(d => d.tipo === 'pge');
  const compacto = x => normLen(x).replace(/[^a-z0-9ñ]+/g, '');
  const exacto = C.docs.filter(d => normLen(d.sigla) === q || normLen(d.id) === q || (compacto(q).length > 2 && (compacto(d.sigla) === compacto(q) || compacto(d.id) === compacto(q))));
  if (exacto.length) return exacto;
  const parcial = C.docs.filter(d => normLen(d.titulo).includes(q));
  return parcial.length ? parcial : [];
}
const DISP = { general: 'DG', generales: 'DG', transitoria: 'DT', transitorias: 'DT', reformatoria: 'DR', reformatorias: 'DR', derogatoria: 'DD', derogatorias: 'DD', final: 'DF', finales: 'DF' };
function claveNum(s) {
  let t = normLen(s).replace(/\s+/g, ' ').trim();
  const m = t.match(/^disposici[oó]n(?:es)? (\w+) (.+)$/);
  if (m && DISP[m[1]]) t = DISP[m[1]].toLowerCase() + ' ' + m[2];
  return t.replace(/^(art(iculo)?\.?|n(ume)?ral)\s*/, '').replace(/^(pag(ina)?\.?)\s*/, 'pag ').replace(/[.\s]+/g, ' ').trim();
}
function buscarArticulo(d, num) {
  const q = claveNum(num);
  return d.articulos.filter(a => claveNum(a.n) === q);
}
function expandir(lista) {
  const out = [];
  for (const x of lista) {
    const s = String(x).trim();
    const r = s.match(/^(?:art(?:[ií]culos?)?\.?\s*)?(\d+)\s*(?:-|a|al|hasta)\s*(\d+)$/i);
    if (r && +r[2] > +r[1] && +r[2] - +r[1] <= 15 && !/^\d{3}-\d{2}$/.test(s)) { for (let i = +r[1]; i <= +r[2]; i++) out.push(String(i)); } else if (s) out.push(s);
  }
  return out.slice(0, 25);
}

const etiqueta = (d, a) => d.tipo === 'pge' ? `PGE ${a.n} (${d.version})` : `${d.sigla || d.id} ${a.n}`;
const cabDoc = d => `${d.sigla ? d.sigla + ' — ' : ''}${d.titulo}${d.version ? ' (versión/última reforma: ' + d.version + ')' : ''}${d.estado === 'derogada' ? ' — NORMA DEROGADA: no la uses como vigente' : ''}${d.aviso ? ' — ATENCIÓN: el texto de la app no incluye reformas posteriores: ' + d.aviso + ' Verifica esos cambios antes de citar.' : ''}`;
let BASE = '';
const enlaceApp = (d, a) => BASE && a.i ? `${BASE}/#/doc/${encodeURIComponent(d.id)}/${encodeURIComponent(a.i)}` : '';
const citaCorta = (d, a) => d.tipo === 'pge' ? `PGE ${a.n}` : `${d.sigla || d.id} ${a.n}`;
function textoCompleto(d, a, max = 12000) {
  const x = a.x.length > max ? a.x.slice(0, max) + '\n[… texto recortado; pide de nuevo este artículo si necesitas el resto]' : a.x;
  return `### [${etiqueta(d, a)}]${a.t ? ' — ' + a.t : ''}\n${d.tipo === 'pge' ? d.titulo + ' · ' + d.instrumento : cabDoc(d)}${a.g ? '\nUbicación: ' + a.g : ''}${enlaceApp(d, a) ? '\nCita con enlace (cópiala tal cual en tu respuesta): [' + citaCorta(d, a) + '](' + enlaceApp(d, a) + ')' : ''}${a.nota ? '\nATENCIÓN — ' + a.nota.titulo + '. ' + a.nota.texto + ' Cita el texto vigente de la nota, no el de abajo, en la parte reformada.' : ''}\n\n${x}`;
}
function fragmento(a, terms, largo = 700) {
  const t = a.x.replace(/\s+/g, ' ');
  if (t.length <= largo) return t;
  const n = normLen(t);
  let mejor = 0, pm = -1;
  for (let i = 0; i < n.length; i += 120) {
    const v = n.slice(i, i + largo);
    const s = terms.reduce((s, w) => s + (v.includes(w) ? 1 : 0), 0);
    if (s > pm) { pm = s; mejor = i; }
  }
  const ini = Math.max(0, mejor - 60);
  return (ini ? '… ' : '') + t.slice(ini, ini + largo) + (ini + largo < t.length ? ' …' : '');
}

// ---- herramientas
const HERRAMIENTAS = [
  {
    name: 'listar_normas',
    title: 'Listar las normas vigentes de la app',
    description: 'Lista las normas vigentes que tiene Normativa CP (sigla, título, fecha de la versión o última reforma y número de artículos). Úsala para saber qué normas puedes consultar y con qué sigla.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'temas_relacionados',
    title: 'Temas de los módulos con artículos verificados',
    description: 'Busca en los temas de los módulos de la app (contratación pública, POA/PAC, vivienda, discapacidad, catastro…) los que tratan la pregunta. Cada tema trae un resumen y la lista de artículos que se verificaron a mano para ese tema. Úsala PRIMERO en cada consulta.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string', description: 'La pregunta o el tema, en palabras normales.' }, max: { type: 'integer', minimum: 1, maximum: 8, description: 'Máximo de temas (por defecto 4).' } }, required: ['consulta'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'buscar_normativa',
    title: 'Buscar en la normativa vigente',
    description: 'Busca artículos en los textos vigentes de la app por palabras clave y devuelve las coincidencias con un fragmento. Haz varias búsquedas (sinónimos, términos técnicos, por cada norma pertinente) y luego lee el texto completo con leer_articulos antes de citar.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string', description: 'Palabras clave (p. ej. «multas cronograma obra planilla»).' }, norma: { type: 'string', description: 'Opcional: sigla o id de la norma (LOSNCP, RGLOSNCP, NCI, COA, CRE, COOTAD, COPFP, PGE…).' }, max: { type: 'integer', minimum: 1, maximum: 25, description: 'Máximo de resultados (por defecto 12).' } }, required: ['consulta'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'leer_articulos',
    title: 'Leer artículos completos',
    description: 'Devuelve el texto completo y vigente de uno o varios artículos de una norma. Acepta números («76», «Art. 76», rangos «370-375»), normas de control interno («408-10»), disposiciones («DT Primera», «Disposición General Segunda») y, para la PGE, el número de oficio.',
    inputSchema: { type: 'object', properties: { norma: { type: 'string', description: 'Sigla o id de la norma (LOSNCP, RGLOSNCP, NCI, PGE…).' }, articulos: { type: 'array', items: { type: 'string' }, description: 'Lista de artículos (máximo 25).' } }, required: ['norma', 'articulos'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'buscar_documentos_ro',
    title: 'Buscar resoluciones, decretos y acuerdos del Registro Oficial',
    description: 'Busca documentos publicados en el Registro Oficial desde 2023 (resoluciones del SERCOP, la Contraloría y otras entidades; decretos ejecutivos; acuerdos ministeriales) que NO están cargados como normas fijas porque cambian con frecuencia. Devuelve fecha, número, entidad, título y si hay documentos posteriores que los mencionan. Úsala cuando la pregunta trate de una resolución, un modelo de pliego, lineamientos, delegaciones o un decreto, y decide si el documento sirve.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string', description: 'Palabras clave o número del documento (p. ej. «modelo pliego licitación obras» o «R.E-SERCOP-2026-0008»).' }, desde: { type: 'string', description: 'Opcional: fecha mínima AAAA-MM-DD.' }, categoria: { type: 'string', enum: ['sercop', 'cge', 'pge', 'ley', 'otros', 'disc', 'viv', 'gen'], description: 'Opcional: sercop (SERCOP), cge (Contraloría), pge (Procuraduría), ley (Presidencia/Asamblea sobre contratación), otros, disc (discapacidad), viv (vivienda), gen (otras entidades).' }, max: { type: 'integer', minimum: 1, maximum: 20, description: 'Máximo de resultados (por defecto 8).' } }, required: ['consulta'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'leer_documento_ro',
    title: 'Leer un documento del Registro Oficial',
    description: 'Devuelve el texto de una resolución, decreto o acuerdo del Registro Oficial (id o número que dio buscar_documentos_ro), con un aviso de vigencia. Textos largos vienen por partes (parámetro desde); con «buscar» devuelve solo los párrafos que contienen esas palabras.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'id del documento o su número (p. ej. «R.E-SERCOP-2026-0008»).' }, buscar: { type: 'string', description: 'Opcional: palabras para devolver solo los párrafos pertinentes.' }, desde: { type: 'integer', minimum: 0, description: 'Opcional: carácter desde el que continuar la lectura.' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

// ---- documentos del Registro Oficial (resoluciones, decretos, acuerdos): consulta, no normas fijas
let RO = null;
async function indiceRO(leer) {
  if (RO && Date.now() - RO.t < 600000) return RO;
  const r = await leer('data/ro-textos/indice.json');
  const ind = r.ok ? await r.json() : { documentos: [] };
  const docs = ind.documentos || [], df = new Map();
  for (const d of docs) {
    const toks = palabras([d.codigo, d.titulo, d.institucion, d.tipo, d.titulo, (d.claves || []).join(' ')].join(' ')).map(raiz);
    d.tf = new Map(); for (const w of toks) d.tf.set(w, (d.tf.get(w) || 0) + 1);
    for (const w of d.tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    d.clave = normLen(d.codigo || '').replace(/[^a-z0-9]/g, '');
  }
  RO = { t: Date.now(), docs, df, aviso: ind.aviso || '' };
  return RO;
}
export function reiniciarRO() { RO = null; }
const fichaRO = d => `- id: ${d.id} · ${d.fecha} · ${d.tipo || 'Documento'}${d.codigo ? ' ' + d.codigo : ''} · ${d.institucion || ''}\n  ${d.titulo}\n  ${d.edicion} del Registro Oficial${d.url ? ' · ' + d.url : ''}`;
function posteriores(R, d) {
  if (!d.clave || d.clave.length < 5) return [];
  return R.docs.filter(x => x.id !== d.id && x.fecha >= d.fecha && normLen(x.titulo).replace(/[^a-z0-9]/g, '').includes(d.clave));
}

async function ejecutar(nombre, args, leer) {
  args = args || {};
  if (nombre === 'buscar_documentos_ro') {
    const R = await indiceRO(leer);
    if (!R.docs.length) return 'Todavía no hay documentos del Registro Oficial procesados.';
    const q = String(args.consulta || ''), terms = terminos(q), qc = normLen(q).replace(/[^a-z0-9]/g, '');
    const res = [];
    for (const d of R.docs) {
      if (args.desde && d.fecha < args.desde) continue;
      if (args.categoria && d.categoria !== args.categoria) continue;
      let p = 0, n = 0;
      for (const t of terms) { const f = d.tf.get(t); if (f) { n++; p += (1 + Math.log(f)) * Math.log(1 + R.docs.length / (R.df.get(t) || 1)); } }
      if (d.clave && d.clave.length >= 5 && qc.includes(d.clave)) p += 100;
      if (!p) continue;
      res.push({ d, p: p * (0.5 + n / Math.max(1, terms.length)) });
    }
    res.sort((a, b) => b.p - a.p || b.d.fecha.localeCompare(a.d.fecha));
    const top = res.filter(r => r.p >= res[0].p * 0.3).slice(0, Math.min(20, args.max || 8));
    if (!top.length) return `Ningún documento del Registro Oficial procesado coincide con «${q}». Puede que no se haya publicado o que no esté en la app: dilo y márcalo «a verificar».`;
    return `Documentos del Registro Oficial (NO son normas consolidadas; ${R.aviso})\n\n` + top.map(({ d }) => {
      const pos = posteriores(R, d);
      return fichaRO(d) + (pos.length ? `\n  ⚠ Documentos posteriores que lo mencionan (posible reforma o derogatoria): ${pos.map(x => x.codigo || x.id).join(', ')}` : '');
    }).join('\n') + '\n\nLee el que te sirva con leer_documento_ro (id).';
  }
  if (nombre === 'leer_documento_ro') {
    const R = await indiceRO(leer);
    const id = String(args.id || '').trim(), idc = normLen(id).replace(/[^a-z0-9]/g, '');
    const d = R.docs.find(x => x.id === id) || R.docs.find(x => x.clave && x.clave === idc);
    if (!d) return `No hay un documento «${id}». Búscalo primero con buscar_documentos_ro.`;
    const r = await leer('data/ro-textos/' + d.id + '.json');
    if (!r.ok) throw new Error('No se pudo leer el documento ' + d.id);
    const doc = await r.json();
    const texto = doc.texto || '', largo = 40000;
    let desde = Math.max(0, parseInt(args.desde, 10) || 0), cuerpo;
    if (args.buscar) {
      const terms = terminos(args.buscar);
      const parr = texto.split('\n');
      const hits = parr.map((t, i) => ({ i, n: terms.filter(w => palabras(t).map(raiz).includes(w)).length })).filter(h => h.n).sort((a, b) => b.n - a.n).slice(0, 15).sort((a, b) => a.i - b.i);
      cuerpo = hits.length ? hits.map(h => parr.slice(Math.max(0, h.i - 1), h.i + 2).map((t, k) => t.length > 1500 && k !== (h.i ? 1 : 0) ? t.slice(0, 300) + '…' : t.slice(0, 4000)).join('\n')).join('\n[…]\n') : `(«${args.buscar}» no aparece en el texto)`;
    } else cuerpo = texto.slice(desde, desde + largo) + (desde + largo < texto.length ? `\n\n[… continúa: pide leer_documento_ro con desde=${desde + largo}; total ${texto.length} caracteres]` : '');
    const pos = posteriores(R, d);
    return `${d.tipo || 'Documento'} ${d.codigo || ''} — ${d.titulo}\n${d.institucion} · ${d.edicion} del Registro Oficial, ${d.fecha}${d.url ? ' · ' + d.url : ''}${d.pdf ? '\nPDF: ' + d.pdf : ''}\nATENCIÓN: ${doc.aviso}${pos.length ? '\n⚠ Documentos posteriores que lo mencionan (revisa si lo reforman o derogan): ' + pos.map(x => `${x.codigo || x.id} (${x.fecha}): ${x.titulo}`).join(' | ') : ''}\n\n${cuerpo}`;
  }
  const C = await corpus(leer);
  args = args || {};
  if (nombre === 'listar_normas') {
    const otras = C.docs.filter(d => d.tipo !== 'pge');
    const pge = C.docs.filter(d => d.tipo === 'pge');
    return `Normas en Normativa CP (${otras.length}):\n` + otras.map(d => `- ${d.sigla || d.id}: ${d.titulo}${d.estado === 'derogada' ? ' — DEROGADA (solo para consulta histórica)' : ''}${d.version ? ' — versión/última reforma ' + d.version : ''} (${d.articulos.length} ${d.tipoUnidad === 'pagina' ? 'páginas' : 'unidades'})${d.aviso ? ' — ⚠ PENDIENTE DE ACTUALIZAR: ' + d.aviso : ''}`).join('\n')
      + (pge.length ? `\n- PGE: extractos de pronunciamientos de la Procuraduría General del Estado (${pge.length} ediciones del Registro Oficial, ${pge.reduce((s, d) => s + d.articulos.length, 0)} pronunciamientos, del ${pge.map(d => d.version).sort()[0]} al ${pge.map(d => d.version).sort().pop()})` : '');
  }
  if (nombre === 'temas_relacionados') {
    const terms = terminos(args.consulta);
    if (!terms.length) return 'Escribe la consulta con palabras más concretas.';
    const res = [];
    for (const x of C.temas) {
      const { p, n } = puntuar(x.tf, terms, t => Math.log(1 + C.temas.length / (C.dfT.get(t) || 1)));
      if (n < 2) continue;
      res.push({ x, p: p * (0.5 + n / terms.length) / Math.sqrt(1 + x.largo / 600) });
    }
    res.sort((a, b) => b.p - a.p);
    const top = res.filter(r => r.p >= res[0].p * 0.55).slice(0, Math.min(8, args.max || 4));
    if (!top.length) return 'Ningún tema de los módulos coincide. Usa buscar_normativa.';
    return top.map(({ x }) => {
      const refs = (x.t.refs || []).map(r => { const k = r.indexOf(':'); const id = r.slice(0, k), num = r.slice(k + 1); const d = C.porId.get(id); if (!d) return r; const porId = /^[a-z]+-/.test(num || '') && (d.articulos || []).find(a => a.i === num); return `${d.sigla || id} ${porId ? porId.n : /^\d+$/.test(num || '') ? 'Art. ' + num : num || ''}`.trim(); });
      return `## ${x.t.titulo}\nMódulo: ${x.m.titulo} › ${x.b.titulo}\n${x.t.resumen || ''}${x.t.guia && x.t.guia.items ? '\nGuía: ' + x.t.guia.items.map(i => i.t + (i.d ? ': ' + i.d : '')).join(' | ') : ''}\nArtículos verificados: ${refs.join(', ') || '—'}`;
    }).join('\n\n') + '\n\nLee el texto completo de esos artículos con leer_articulos antes de citarlos (el resumen es orientativo).';
  }
  if (nombre === 'buscar_normativa') {
    const terms = terminos(args.consulta);
    if (!terms.length) return 'Escribe la consulta con palabras más concretas.';
    const filtro = docsDe(C, args.norma);
    if (filtro && !filtro.length) return `No hay ninguna norma «${args.norma}» en la app. Usa listar_normas para ver las siglas.`;
    const ids = filtro && new Set(filtro.map(d => d.id));
    const total = C.unidades.length;
    const res = [];
    for (const u of C.unidades) {
      if (ids && !ids.has(u.d.id)) continue;
      const { p, n } = puntuar(u.tf, terms, t => Math.log(1 + total / (C.df.get(t) || 1)), u.tit);
      if (!p) continue;
      res.push({ u, p: p * (0.5 + n / terms.length) / Math.sqrt(1 + u.largo / 400) * (u.d.tipo === 'pge' && !ids ? 0.6 : 1) * (u.d.estado === 'derogada' && !ids ? 0.4 : 1) * definicion(u, terms) });
    }
    res.sort((a, b) => b.p - a.p);
    const max = Math.min(25, args.max || 12);
    const out = [];
    let pge = 0;
    for (const r of res) {
      if (r.p < res[0].p * 0.25) break;
      if (r.u.d.tipo === 'pge' && !ids && ++pge > 3) continue;
      out.push(r);
      if (out.length >= max) break;
    }
    if (!out.length) return `Sin resultados para «${args.consulta}»${args.norma ? ' en ' + args.norma : ''}. Prueba con sinónimos o términos más generales.`;
    return `Resultados para «${args.consulta}»${args.norma ? ' en ' + args.norma : ''} (fragmentos; lee el texto completo con leer_articulos antes de citar):\n\n`
      + out.map(({ u }) => `- [${etiqueta(u.d, u.a)}]${u.a.t ? ' ' + u.a.t : ''}${u.d.tipo === 'pge' ? '' : ' · ' + u.d.titulo}${u.d.estado === 'derogada' ? ' [NORMA DEROGADA]' : ''}${enlaceApp(u.d, u.a) ? '\n  Cita con enlace: [' + citaCorta(u.d, u.a) + '](' + enlaceApp(u.d, u.a) + ')' : ''}\n  ${fragmento(u.a, terms)}`).join('\n');
  }
  if (nombre === 'leer_articulos') {
    const ds = docsDe(C, args.norma);
    if (!ds || !ds.length) return `No hay ninguna norma «${args.norma}» en la app. Usa listar_normas para ver las siglas.`;
    const pedidos = expandir(Array.isArray(args.articulos) ? args.articulos : [args.articulos]);
    const partes = [], faltan = [];
    let largo = 0;
    for (const num of pedidos) {
      let hall = [];
      for (const d of ds) {
        let as = buscarArticulo(d, num);
        if (!as.length) as = d.articulos.filter(a => a.i === num);
        if (!as.length && d.tipo === 'pge') as = d.articulos.filter(a => claveNum(a.n).replace(/^oficio /, '') === claveNum(num).replace(/^oficio /, ''));
        hall.push(...as.map(a => ({ d, a })));
      }
      if (!hall.length) { faltan.push(num); continue; }
      for (const { d, a } of hall.slice(0, 3)) {
        const t = textoCompleto(d, a);
        if (largo + t.length > 90000) { faltan.push(num + ' (no cupo en esta respuesta: pídelo aparte)'); break; }
        partes.push(t); largo += t.length;
      }
    }
    return (partes.join('\n\n---\n\n') || '') + (faltan.length ? `\n\nNo constan en ${args.norma} de la app: ${faltan.join(', ')}. No los reconstruyas de memoria; busca el tema con buscar_normativa.` : '');
  }
  throw new Error('Herramienta desconocida: ' + nombre);
}

// ---- protocolo JSON-RPC
const rpcOk = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function procesar(m, leer) {
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return rpcErr(m && m.id, -32600, 'Solicitud inválida');
  const esNotificacion = m.id === undefined || m.id === null;
  if (esNotificacion) return null;
  switch (m.method) {
    case 'initialize': {
      const pedida = m.params && m.params.protocolVersion;
      return rpcOk(m.id, {
        protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'normativa-cp', title: 'Normativa CP', version: '1.0.0' },
        instructions: INSTRUCCIONES,
      });
    }
    case 'ping': return rpcOk(m.id, {});
    case 'tools/list': return rpcOk(m.id, { tools: HERRAMIENTAS });
    case 'resources/list': return rpcOk(m.id, { resources: [] });
    case 'prompts/list': return rpcOk(m.id, { prompts: [] });
    case 'tools/call': {
      const nombre = m.params && m.params.name;
      if (!HERRAMIENTAS.some(h => h.name === nombre)) return rpcErr(m.id, -32602, 'Herramienta desconocida: ' + nombre);
      try {
        const texto = await ejecutar(nombre, m.params.arguments, leer);
        return rpcOk(m.id, { content: [{ type: 'text', text: texto }], isError: false });
      } catch (e) {
        return rpcOk(m.id, { content: [{ type: 'text', text: 'Error al consultar la normativa: ' + ((e && e.message) || e) }], isError: true });
      }
    }
    default: return rpcErr(m.id, -32601, 'Método no disponible: ' + m.method);
  }
}

// req: la solicitud HTTP ya autorizada; leer(ruta) devuelve un Response con el archivo del repositorio.
export async function atenderMCP(req, leer) {
  BASE = new URL(req.url).origin;
  const cab = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  if (req.method === 'GET') return new Response('Este conector solo acepta POST (MCP Streamable HTTP).', { status: 405, headers: { ...cab, allow: 'POST' } });
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: cab });
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405, headers: { ...cab, allow: 'POST' } });
  let cuerpo;
  try { cuerpo = await req.json(); } catch { return Response.json(rpcErr(null, -32700, 'JSON inválido'), { status: 400, headers: cab }); }
  const lote = Array.isArray(cuerpo);
  const resp = (await Promise.all((lote ? cuerpo : [cuerpo]).map(m => procesar(m, leer)))).filter(Boolean);
  if (!resp.length) return new Response(null, { status: 202, headers: cab });
  return Response.json(lote ? resp : resp[0], { headers: cab });
}
