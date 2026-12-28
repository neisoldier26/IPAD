// Genera data/mcp/: el corpus de textos vigentes que usa el conector de Claude (MCP) del portero
// y los archivos de conocimiento del Proyecto de Claude. Abre la propia app en un navegador sin
// pantalla para que divida los PDF oficiales exactamente igual que en el iPad.
// Uso: node scripts/corpus_mcp.js   (requiere el paquete playwright y Chromium)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const RAIZ = path.resolve(__dirname, '..');
const SALIDA = path.join(RAIZ, 'data', 'mcp');
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', mjs: 'text/javascript' };

function servidor() {
  return new Promise(ok => {
    const s = http.createServer((req, res) => {
      let r = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (r.endsWith('/')) r += 'index.html';
      const f = path.join(RAIZ, r);
      if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => ok(s));
  });
}

// Instrucciones para pegar en el Proyecto de Claude (Configuración del proyecto → Instrucciones).
const INSTRUCCIONES_PROYECTO = `Eres mi asesor jurídico en normativa pública ecuatoriana (contratación pública, planificación y presupuesto, vivienda, discapacidad, catastro, trabajo y procedimiento administrativo). Soy servidor público (director de área técnica, administrador o fiscalizador de contratos), no abogado.

FUENTE ÚNICA: Normativa CP
1. Responde EXCLUSIVAMENTE con los textos vigentes que obtengas del conector «Normativa CP» (herramientas temas_relacionados, buscar_normativa, leer_articulos y listar_normas) o de los archivos de conocimiento de este proyecto. Son la versión vigente: LOSNCP reformada integralmente en octubre de 2025 y RGLOSNCP con las reformas del Decreto 461 de julio de 2026 (la numeración del Reglamento cambió).
2. NO busques en internet ni uses normas que recuerdes de memoria, aunque parezcan iguales: pueden estar derogadas. Si la búsqueda web está activada, no la uses para normativa.
3. Antes de responder: (a) temas_relacionados con mi pregunta; (b) varias búsquedas con buscar_normativa (sinónimos, términos técnicos y una por cada norma pertinente: LOSNCP, RGLOSNCP, NCI, COA, COOTAD, COPFP, etc.); (c) leer_articulos de TODOS los artículos que vayas a citar y de los que estos remitan. No cites un artículo que no hayas leído completo.
4. Si algo no aparece después de buscarlo, dilo («no consta en la normativa de la app») y no lo completes con suposiciones. Los datos prácticos (funcionamiento del Portal, resoluciones del SERCOP que no estén en la app) márcalos como «a verificar».
4a. Resoluciones, decretos y acuerdos del Registro Oficial (SERCOP, Contraloría, Presidencia, ministerios) no son normas fijas de la app: búscalos con buscar_documentos_ro y léelos con leer_documento_ro solo si la pregunta los necesita. Indica su número y fecha, revisa los documentos posteriores que los mencionan y advierte que su vigencia debe verificarse; la ley y el reglamento vigentes prevalecen.
5. Revisa si mi pregunta parte de una premisa equivocada y, si es así, corrígela primero.

FORMA DE RESPONDER
- Cita cada afirmación con su artículo y copia cifras, plazos (días término o calendario) y montos literalmente.
- Distingue lo que dice la norma de tu interpretación o recomendación (márcala como tal).
- Si usas un pronunciamiento de la PGE, indica su fecha y advierte si es anterior a la reforma de octubre de 2025; prevalece la norma vigente.
- Estructura: Respuesta directa · Procedimiento paso a paso (responsable y plazo) · Base legal · Riesgos y observaciones · Artículos que no encontré en la app (si los hay).
- OBLIGATORIO: escribe CADA cita (en el texto y en la Base legal) como enlace, copiando tal cual la «Cita con enlace» que entrega el conector, p. ej. [LOSNCP Art. 109](https://normativa-cp…/#/doc/losncp/art-109). Nunca la dejes como texto plano ni como «LOSNCP 108, 109»: yo verifico tocando el enlace, que abre el artículo en mi app.
- Escribe en español claro, para alguien que no es abogado.`;

const limpio = s => String(s || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
const nombreArchivo = id => id.replace(/[^a-z0-9-]/gi, '_');

(async () => {
  const fav = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'fuentes.json'), 'utf8')).favoritos || [];
  const oficial = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'oficial.json'), 'utf8'));
  const esperar = fav.filter(f => f.modo === 'importar' && oficial[f.id] && oficial[f.id].archivo).map(f => f.id);

  const srv = await servidor();
  const b = await chromium.launch();
  const p = await b.newPage();
  p.on('pageerror', e => console.warn('pageerror', e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/#/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(ids => window.NCP && ids.every(i => NCP.E.docs.has(i)), esperar, { timeout: 600000, polling: 2000 });
  await p.waitForTimeout(3000); // extractos de la PGE
  const docs = await p.evaluate(() => [...NCP.E.docs.values()].map(d => ({
    id: d.id, sigla: d.sigla || '', titulo: d.titulo || '', subtitulo: d.subtitulo || '', instrumento: d.instrumento || '',
    version: d.version || '', fuente: d.fuente || '', origen: d.origen || '', tipo: d.tipo || '', estado: d.estado || 'vigente', tipoNorma: d.tipoNorma || '', tipoUnidad: d.tipoUnidad || 'articulo',
    articulos: (d.articulos || []).map(a => ({ i: a.id || '', n: a.num || '', t: a.titulo || '', g: a.grupo || '', x: a.texto || '' })),
  })));
  await b.close(); srv.close();

  fs.rmSync(SALIDA, { recursive: true, force: true });
  fs.mkdirSync(path.join(SALIDA, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(SALIDA, 'proyecto'), { recursive: true });
  const orden = new Map(fav.map((f, i) => [f.id, i]));
  docs.sort((a, b) => (orden.has(a.id) ? orden.get(a.id) : 999) - (orden.has(b.id) ? orden.get(b.id) : 999) || String(b.version).localeCompare(String(a.version)));
  const indice = [];
  for (const d of docs) {
    for (const a of d.articulos) { a.x = limpio(a.x); a.t = limpio(a.t); }
    const f = fav.find(x => x.id === d.id);
    if (f && f.sigla) d.sigla = f.sigla;
    const archivo = nombreArchivo(d.id) + '.json';
    fs.writeFileSync(path.join(SALIDA, 'docs', archivo), JSON.stringify(d));
    indice.push({ id: d.id, sigla: d.sigla, titulo: d.titulo, subtitulo: d.subtitulo, instrumento: d.instrumento, version: d.version, fuente: d.fuente, tipo: d.tipo, tipoUnidad: d.tipoUnidad, unidades: d.articulos.length, archivo });
  }
  fs.writeFileSync(path.join(SALIDA, 'indice.json'), JSON.stringify({ docs: indice }, null, 1));

  // ---- archivos de conocimiento para un Proyecto de Claude (texto plano, uno por norma; la PGE en uno solo)
  const cab = d => `${d.sigla ? d.sigla + ' — ' : ''}${d.titulo}\n${[d.instrumento, d.version && 'Versión / última reforma: ' + d.version, d.fuente && 'Fuente: ' + d.fuente].filter(Boolean).join('\n')}\nTEXTO VIGENTE tomado de la aplicación Normativa CP. Cita como [${d.sigla || d.id} Art. N].\n${'='.repeat(70)}\n`;
  const cuerpo = d => d.articulos.map(a => `${a.g ? '[' + a.g + ']\n' : ''}${a.n}${a.t ? ' — ' + a.t : ''}\n${a.x}`).join('\n\n');
  const pge = docs.filter(d => d.tipo === 'pge');
  for (const d of docs.filter(d => d.tipo !== 'pge')) fs.writeFileSync(path.join(SALIDA, 'proyecto', `${nombreArchivo(d.sigla || d.id)}.txt`), cab(d) + cuerpo(d) + '\n');
  if (pge.length) fs.writeFileSync(path.join(SALIDA, 'proyecto', 'PGE_pronunciamientos.txt'),
    'PGE — Extractos de pronunciamientos de la Procuraduría General del Estado (Registro Oficial)\nAdvertencia: los anteriores a la reforma de la LOSNCP de octubre de 2025 pueden referirse a textos derogados; prevalece la norma vigente.\n' + '='.repeat(70) + '\n'
    + pge.map(d => `#### ${d.titulo} · ${d.instrumento}\n${cuerpo(d)}`).join('\n\n') + '\n');
  const archivos = fs.readdirSync(path.join(SALIDA, 'proyecto')).filter(f => f.endsWith('.txt')).sort();
  fs.writeFileSync(path.join(SALIDA, 'proyecto', 'instrucciones.txt'), INSTRUCCIONES_PROYECTO);
  fs.writeFileSync(path.join(SALIDA, 'proyecto', 'indice.json'), JSON.stringify({ archivos: archivos.map(f => ({ archivo: f, bytes: fs.statSync(path.join(SALIDA, 'proyecto', f)).size })) }, null, 1));
  const total = docs.reduce((s, d) => s + d.articulos.length, 0);
  console.log(`corpus: ${docs.length} documentos, ${total} unidades`);
})().catch(e => { console.error(e); process.exit(1); });
