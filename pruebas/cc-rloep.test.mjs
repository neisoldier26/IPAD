// Pruebas del Código Civil (CC), de normas nuevas con sigla propia, de los temas de empresas públicas y de que las normas existentes no cambian.
// Ejecutar:  node --test pruebas/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis.window || {};
require(path.join(RAIZ, 'js/importador.js'));
const NN = require(path.join(RAIZ, 'js/normas-nucleo.js'))(globalThis.window.Importador);
const { atenderMCP, reiniciarCorpus } = await import(path.join(RAIZ, 'portero/src/mcp.js'));

// Repositorio real, con archivos de data/ reemplazados o agregados encima.
function repo(encima = []) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ncp-'));
  for (const a of encima) { const f = path.join(tmp, a.ruta); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, a.contenido); }
  reiniciarCorpus();
  return async ruta => {
    const f = [path.join(tmp, ruta), path.join(RAIZ, ruta)].find(x => fs.existsSync(x));
    return f ? new Response(fs.readFileSync(f)) : new Response('no', { status: 404 });
  };
}
let n = 0;
async function h(leer, name, args) {
  const r = await atenderMCP(new Request('https://ncp.test/mcp/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }) }), leer);
  return (await r.json()).result.content[0].text;
}
const lineas = s => s.split('\n').filter(l => l.startsWith('- '));

// ---------------------------------------------------------------- núcleo: casos del Código Civil
test('núcleo: artículos con letra, citas partidas, parágrafos «1o.», notas y normas sin epígrafes', () => {
  const texto = ['Título Preliminar', 'Parágrafo 1o.', 'DE LA LEY',
    ...Array.from({ length: 24 }, (_, i) => `Art. ${i + 1}.- Texto del artículo ${i + 1} que remite a lo dispuesto en el`).flatMap((l, i) => i === 3 ? [l, 'Art. 2.'] : [l + ' artículo anterior.']),
    'Parágrafo 2o.', 'DE LOS PLAZOS',
    'Art. 25.- El deudor está en mora: 1.- Cuando no ha cumplido; y, 2.- En los demás casos.',
    'Art. 26.- (Sustituido por el Art. 2 de la Ley s/n, R.O. 526-2S, 19-VI-2015).- Los poseedores provisionales podrán vender.',
    'Art. 26 A.- (Agregado por el Art. 27 de la Ley s/n, R.O. 526-2S, 19-VI-2015).- La acción de impugnación.'].join('\n');
  const r = NN.analizar(NN.lineasDeTexto(texto));
  const A = Object.fromEntries(r.articulos.map(a => [a.num, a]));
  assert.ok(A['Art. 26 A'], 'Art. 26 A conserva su numeración');
  assert.equal(A['Art. 26 A'].id, 'art-26-a');
  assert.match(A['Art. 4'].texto, /remite a lo dispuesto en el Art\. 2\.$/, 'la cita partida «Art. 2.» se une al artículo');
  assert.equal(r.articulos.filter(a => a.num === 'Art. 2').length, 1);
  assert.equal(A['Art. 25'].grupo, 'Parágrafo 2 · De los plazos');
  assert.equal(A['Art. 25'].titulo, '', 'sin epígrafes: la primera frase no es título');
  assert.match(A['Art. 25'].texto, /^El deudor está en mora: 1\.- Cuando/);
  assert.equal(A['Art. 26'].titulo, '');
  assert.match(A['Art. 26'].notas[0], /^\(Sustituido por el Art\. 2/);
  assert.match(A['Art. 26'].texto, /\nLos poseedores/);
  assert.deepEqual(r.avisos.filter(v => v.tipo === 'repetido' || v.tipo === 'orden'), []);
});

// ---------------------------------------------------------------- Código Civil cargado
const CC = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/normas/cc.json'), 'utf8'));
test('CC: estructura completa (Título Preliminar, Libros I a IV, Art. 1 a 2424, disposiciones, notas)', () => {
  assert.equal(CC.sigla, 'CC');
  assert.equal(CC.version, '2025-06-17');
  assert.equal(CC.estado, 'vigente');
  assert.match(CC.registroOficial, /Registro Oficial 61, 17-VI-2025/);
  const nums = new Set(CC.articulos.map(a => a.num));
  for (let i = 1; i <= 2424; i++) assert.ok(nums.has('Art. ' + i), 'falta Art. ' + i);
  for (const x of ['Art. 233 A', 'Art. 242 A', 'Art. 242 B', 'DT Única', 'DF Única']) assert.ok(nums.has(x), x);
  const libros = new Set(CC.articulos.map(a => (a.padre || '').split(' › ')[0]).filter(Boolean));
  for (const l of ['Título preliminar', 'Libro I · De las personas', 'Libro II', 'Libro III', 'Libro IV · De las obligaciones en general y de los contratos']) assert.ok([...libros].some(x => x.startsWith(l)), l);
  assert.ok(CC.articulos.filter(a => a.notas && a.notas.length).length > 150, 'notas de reforma conservadas');
  const A = Object.fromEntries(CC.articulos.map(a => [a.num, a]));
  // Prioridad de verificación: Título Preliminar y Libro IV
  assert.match(A['Art. 7'].texto, /^La ley no dispone sino para lo venidero: no tiene efecto retroactivo/);
  assert.match(A['Art. 7'].texto, /18a\.- En todo contrato se entenderán incorporadas las leyes vigentes al tiempo de su celebración/);
  assert.match(A['Art. 18'].texto, /^Los jueces no pueden suspender ni denegar la administración de justicia/);
  assert.match(A['Art. 30'].texto, /^Se llama fuerza mayor o caso fortuito, el imprevisto a que no es posible resistir/);
  assert.match(A['Art. 33'].texto, /^Todos los plazos de días, meses o años/);
  assert.match(A['Art. 1561'].texto, /^Todo contrato legalmente celebrado es una ley para los contratantes/);
  assert.match(A['Art. 1567'].texto, /^El deudor está en mora: 1\.- Cuando no ha cumplido la obligación dentro del término estipulado/);
  assert.match(A['Art. 1572'].texto, /^La indemnización de perjuicios comprende el daño emergente y el lucro cesante/);
  assert.match(A['Art. 1576'].texto, /^Conocida claramente la intención de los contratantes/);
  assert.match(A['Art. 1583'].texto, /^Las obligaciones se extinguen/);
  assert.match(A['Art. 1671'].texto, /compensación/i);
  assert.match(A['Art. 2238'].texto, /^Fianza es una obligación accesoria/);
  assert.match(A['Art. 2392'].texto, /^Prescripción es un modo de adquirir las cosas ajenas, o de extinguir las acciones y derechos ajenos/);
  assert.match(A['Art. 1576'].padre + A['Art. 1576'].grupo, /Libro IV.*Título XIII · De la interpretación de los contratos/);
});

// ---------------------------------------------------------------- MCP con los datos reales
test('MCP: listar_normas devuelve CC; leer CC 7 y 30 completos; buscar «fuerza mayor caso fortuito» halla CC Art. 30', async () => {
  const leer = repo();
  const lista = await h(leer, 'listar_normas', {});
  assert.match(lista, /^- CC: Código Civil \(Codificación No\. 2005-010\) — versión\/última reforma 2025-06-17 \(24\d\d unidades\)$/m);
  assert.doesNotMatch(lista, /^- R\.E-SERCOP-2026-0008: /m, "la resolución ya no es norma fija: es documento del Registro Oficial");
  const leido = await h(leer, 'leer_articulos', { norma: 'CC', articulos: ['7', '30'] });
  const A = Object.fromEntries(CC.articulos.map(a => [a.num, a]));
  assert.ok(leido.includes(A['Art. 7'].texto), 'Art. 7 íntegro');
  assert.ok(leido.includes(A['Art. 30'].texto), 'Art. 30 íntegro');
  assert.match(leido, /Cita con enlace \(cópiala tal cual en tu respuesta\): \[CC Art\. 30\]\(https:\/\/ncp\.test\/#\/doc\/cc\/art-30\)/);
  assert.doesNotMatch(leido, /No constan/);
  const busq = await h(leer, 'buscar_normativa', { consulta: 'fuerza mayor caso fortuito', norma: 'CC' });
  assert.match(busq.split('\n- ')[1], /^\[CC Art\. 30\]/, 'el Art. 30 es el primer resultado');
  assert.match(busq, /Cita con enlace: \[CC Art\. 30\]\(https:\/\/ncp\.test\/#\/doc\/cc\/art-30\)/);
});

test('MCP: temas_relacionados vincula el Código Civil con la contratación pública', async () => {
  const leer = repo();
  const casos = [
    ['fuerza mayor caso fortuito terminación suspensión del contrato', /Fuerza mayor y caso fortuito/, ['CC Art. 30', 'LOSNCP Art. 108', 'RGLOSNCP Art. 356']],
    ['mora del contratista multas indemnización de perjuicios', /Mora del contratista, multas/, ['CC Art. 1567', 'CC Art. 1553', 'RGLOSNCP Art. 375']],
    ['fianza garantías contractuales', /Fianza \(Código Civil\) y garantías/, ['CC Art. 2238', 'LOSNCP Art. 85']],
    ['irretroactividad disposiciones transitorias contratos en curso', /Irretroactividad/, ['CC Art. 7', 'LOSNCP DT Primera', 'RGLOSNCP DT Cuarta']],
  ];
  for (const [q, tit, refs] of casos) {
    const r = await h(leer, 'temas_relacionados', { consulta: q, max: 3 });
    assert.match(r, tit, q);
    const bloque = r.split('\n## ').find(b => tit.test(b));
    for (const ref of refs) assert.ok(bloque.includes(ref), `${q}: falta ${ref}`);
  }
  // La disposición transitoria citada por id se puede leer tal cual
  const dt = await h(leer, 'leer_articulos', { norma: 'LOSNCP', articulos: ['dt-primera-2776'] });
  assert.match(dt, /Los procedimientos de contratación que hayan iniciado su fase preparatoria/);
});

// ---------------------------------------------------------------- reglamento nuevo con sigla propia (flujo «Incorporar» → MCP)
test('un reglamento incorporado con sigla propia queda separado de su ley y aparece en las cuatro herramientas', async () => {
  // Norma ficticia: solo prueba la ruta «Incorporar» → data/normas → conector.
  const texto = 'REGLAMENTO DE PRUEBA (norma ficticia)\nCAPÍTULO I\nDEL ÁMBITO\nArt. 1.- Objeto.- El presente Reglamento establece la normativa para la aplicación de la Ley Orgánica de Empresas Públicas.\nArt. 2.- Ámbito.- Se aplica a las empresas públicas.\nArt. 3.- Directorio.- El directorio sesionará según la Ley.\nArt. 4.- Gerencia.- La gerencia general ejerce la representación legal.\nArt. 5.- Contratación.- Las contrataciones observarán la Ley.';
  const meta = { sigla: 'RLPRUEBA', titulo: 'Reglamento de prueba (norma ficticia)', tipo: 'reglamento', emisor: 'Presidencia de la República', registroOficial: 'R.O. de prueba', ultimaReforma: '2024-01-01', estado: 'vigente' };
  assert.equal(NN.idNorma('RLPRUEBA'), 'rlprueba');
  assert.notEqual(NN.idNorma('RLPRUEBA'), NN.idNorma('LOEP'));
  const indice = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/normas/indice.json'), 'utf8'));
  const pq = NN.paquete(meta, NN.analizar(NN.lineasDeTexto(texto)).articulos, indice, null);
  const leer = repo(pq.archivos);
  const lista = await h(leer, 'listar_normas', {});
  assert.match(lista, /^- RLPRUEBA: Reglamento de prueba \(norma ficticia\) — versión\/última reforma 2024-01-01/m);
  assert.match(lista, /^- LOEP: Ley Orgánica de Empresas Públicas/m);
  assert.match(lista, /^- CC: /m);
  const leido = await h(leer, 'leer_articulos', { norma: 'RLPRUEBA', articulos: ['1'] });
  assert.match(leido, /### \[RLPRUEBA Art\. 1\] — Objeto/);
  assert.match(leido, /El presente Reglamento establece la normativa para la aplicación de la Ley Orgánica de Empresas Públicas\./);
  assert.match(leido, /\[RLPRUEBA Art\. 1\]\(https:\/\/ncp\.test\/#\/doc\/rlprueba\/art-1\)/);
  const loep = await h(leer, 'leer_articulos', { norma: 'LOEP', articulos: ['1'] });
  assert.match(loep, /### \[LOEP Art\. 1\]/);
  assert.doesNotMatch(loep, /RLPRUEBA/);
});

test('temas_relacionados: empresas públicas ↔ LOSNCP (régimen especial, giro específico) y COPFP (presupuesto)', async () => {
  const leer = repo();
  const r1 = await h(leer, 'temas_relacionados', { consulta: 'empresa pública giro específico del negocio régimen especial', max: 3 });
  const b1 = r1.split('\n## ').find(b => /Empresas públicas: régimen común, régimen especial y giro específico/.test(b));
  assert.ok(b1, 'tema de contratación de empresas públicas');
  for (const ref of ['LOEP Art. 34', 'LOSNCP Art. 38', 'RGLOSNCP Art. 143', 'RGLOSNCP Art. 145']) assert.ok(b1.includes(ref), ref);
  const r2 = await h(leer, 'temas_relacionados', { consulta: 'presupuesto de la empresa pública directorio aprobación', max: 3 });
  const b2 = r2.split('\n## ').find(b => /Presupuesto de las empresas públicas/.test(b));
  assert.ok(b2, 'tema de presupuesto de empresas públicas');
  for (const ref of ['LOEP Art. 9', 'COPFP Art. 112', 'RCOPFP Art. 72']) assert.ok(b2.includes(ref), ref);
});

test('LOEP: sin alerta general; la reforma de 2025 se avisa en el Art. 17', async () => {
  const leer = repo();
  const lista = await h(leer, 'listar_normas', {});
  assert.match(lista, /^- LOEP: Ley Orgánica de Empresas Públicas — versión\/última reforma 2020-01-10 \(84 unidades\)$/m);
  assert.doesNotMatch(lista, /PENDIENTE DE ACTUALIZAR/);
  const art = await h(leer, 'leer_articulos', { norma: 'LOEP', articulos: ['34', '17', '1'] });
  const [a34, a17, a1] = art.split('\n---\n');
  assert.doesNotMatch(a34, /ATENCIÓN/, 'el numeral 7 ya trae la reforma de 2013 (R.O. 100-2S)');
  assert.match(a34, /7\. PROHIBICIONES\.- \(Reformado por la Disposición Reformatoria Segunda de la Ley s\/n, R\.O\. 100-2S, 14-X-2013\)/);
  assert.match(a17, /ATENCIÓN — Reformado · Ley Orgánica Reformatoria de derechos laborales.*cuatro por ciento del talento humano/s);
  assert.doesNotMatch(a1, /ATENCIÓN/);
  const f = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/fuentes.json'), 'utf8')).favoritos.find(x => x.id === 'loep');
  assert.equal(f.ultimaReforma, undefined, 'sin alerta roja en la portada');
});

// ---------------------------------------------------------------- las 24 normas no cambian
test('las normas existentes responden igual con CC y la resolución cargadas', async () => {
  const sin = repo([{ ruta: 'data/normas/indice.json', contenido: '{"normas":[]}' }]);
  const nuevas = l => /^- (CC|R\.E-SERCOP-2026-0008):/.test(l);
  const antes = lineas(await h(sin, 'listar_normas', {})).filter(l => !nuevas(l));
  const corpus = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/mcp/indice.json'), 'utf8')).docs;
  const muestras = [];
  for (const d of corpus) {
    const doc = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/mcp/docs', d.archivo), 'utf8'));
    const arts = doc.articulos.filter(a => a.n);
    if (doc.id === 'r-e-sercop-2026-0008' || doc.id === 'cc' || doc.tipo === 'pge' || !arts.length) continue;
    muestras.push([doc.sigla || doc.id, [arts[0].n, arts[Math.floor(arts.length / 2)].n]]);
  }
  const r1 = {};
  for (const [norma, articulos] of muestras) r1[norma] = await h(sin, 'leer_articulos', { norma, articulos });
  const con = repo();
  const despues = lineas(await h(con, 'listar_normas', {}));
  assert.deepEqual(despues.filter(l => !nuevas(l)), antes, 'las demás líneas de listar_normas no cambian');
  assert.equal(despues.filter(l => /^- CC:/.test(l)).length, 1, 'CC aparece una sola vez');
  assert.equal(despues.filter(l => /^- R\.E-SERCOP-2026-0008:/.test(l)).length, 0, "la resolución ya no es norma fija");
  assert.equal(antes.length, muestras.length + 1, 'normas del corpus + la línea de la PGE');
  assert.ok(muestras.length >= 26, 'se prueban todas las normas del corpus (incluidas las tributarias)');
  muestras.push(['PGE', ['18561']]);
  r1.PGE = await h(sin, 'leer_articulos', { norma: 'PGE', articulos: ['18561'] });
  for (const [norma, articulos] of muestras) {
    const r2 = await h(con, 'leer_articulos', { norma, articulos });
    assert.equal(r2, r1[norma], norma + ' responde igual');
    assert.doesNotMatch(r2, /No constan|No hay ninguna norma/, norma);
  }
});
