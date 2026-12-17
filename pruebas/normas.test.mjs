// Pruebas del módulo «Normas nuevas».  Ejecutar:  node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis.window || {};
require(path.join(RAIZ, 'js/importador.js'));
const NN = require(path.join(RAIZ, 'js/normas-nucleo.js'))(globalThis.window.Importador);
const { atenderMCP, reiniciarCorpus } = await import(path.join(RAIZ, 'portero/src/mcp.js'));

const EJEMPLO = fs.readFileSync(path.join(RAIZ, 'pruebas/norma-ejemplo.txt'), 'utf8');
const META = { sigla: 'RLOP', titulo: 'Reglamento General de Ejemplo a la Ley Orgánica de Pruebas', tipo: 'reglamento', emisor: 'Presidencia de la República', registroOficial: 'Suplemento del R.O. 123, 5-mar-2024', ultimaReforma: '2026-10-10', estado: 'vigente' };

// ---------------------------------------------------------------- 1. ingesta
test('ingesta: separa preámbulo, artículos, innumerados y disposiciones con su estructura', () => {
  const r = NN.analizar(NN.lineasDeTexto(EJEMPLO));
  const nums = r.articulos.map(a => a.num);
  assert.deepEqual(nums, ['Preámbulo', 'Art. 1', 'Art. 2', 'Art. 2 innumerado 1', 'Art. 3', 'Art. 4', 'Art. 4.1', 'Art. 6', 'Art. 6', 'DG Primera', 'DG Segunda', 'DT Única', 'DD Única', 'DF Única']);
  const a1 = r.articulos[1];
  assert.equal(a1.titulo, 'Objeto');
  assert.equal(a1.grupo, 'Capítulo I · Del objeto y ámbito');
  assert.match(a1.padre, /^Título I/);
  assert.equal(r.articulos.find(a => a.num === 'Art. 4').grupo, 'Sección 1 · Del inicio');
  assert.equal(r.articulos[2].notas.length, 1, 'la nota de reforma del Art. 2 se detecta');
  assert.match(r.articulos[4].texto, /legalidad/);
  // ids únicos y enlazables
  const ids = r.articulos.map(a => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('art-6-2') && ids.includes('art-2-innumerado-1') && ids.includes('dg-primera'));
  // avisos de la revisión previa
  const tipos = r.avisos.map(v => v.tipo).sort();
  assert.deepEqual(tipos, ['innumerado', 'repetido', 'salto']);
  assert.match(r.avisos.find(v => v.tipo === 'salto').texto, /faltan el 5/);
});

test('ingesta: la revisión corrige números repetidos, une y divide cortes', () => {
  let l = NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos;
  const i = l.findIndex(a => a.id === 'art-6-2');
  l = NN.cambiar(l, i, { num: '7' });
  assert.equal(l[i].num, 'Art. 7');
  assert.equal(l[i].id, 'art-7');
  assert.ok(!NN.validar(l).some(v => v.tipo === 'repetido'));
  const n = l.length;
  const unido = NN.unirConSiguiente(l, 1);
  assert.equal(unido.length, n - 1);
  assert.match(unido[1].texto, /Art\. 2\.- Ámbito/);
  const dividido = NN.dividirEn(unido, 1, unido[1].texto.indexOf('Art. 2.-'), '2');
  assert.equal(dividido.length, n);
  assert.equal(dividido[2].num, 'Art. 2');
  assert.deepEqual(NN.validarMeta({ ...META, sigla: '' }).length, 1);
  assert.deepEqual(NN.validarMeta(META), []);
});

// DOCX mínimo (un párrafo por línea), comprimido con deflate como los de Word.
function crc32(b) { let c, crc = 0xffffffff; for (const x of b) { c = (crc ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function docx(texto) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const xml = Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${texto.split('\n').map(l => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  const datos = zlib.deflateRawSync(xml), nombre = Buffer.from('word/document.xml');
  const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(8, 8); loc.writeUInt32LE(crc32(xml), 14); loc.writeUInt32LE(datos.length, 18); loc.writeUInt32LE(xml.length, 22); loc.writeUInt16LE(nombre.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(crc32(xml), 16); cen.writeUInt32LE(datos.length, 20); cen.writeUInt32LE(xml.length, 24); cen.writeUInt16LE(nombre.length, 28); cen.writeUInt32LE(0, 42);
  const offCen = loc.length + nombre.length + datos.length;
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10); fin.writeUInt32LE(cen.length + nombre.length, 12); fin.writeUInt32LE(offCen, 16);
  return Buffer.concat([loc, nombre, datos, cen, nombre, fin]);
}

test('ingesta: un DOCX produce la misma división que el texto', async () => {
  const txt = await NN.textoDeDOCX(docx(EJEMPLO));
  const a = NN.analizar(NN.lineasDeTexto(txt)).articulos.map(x => x.num);
  const b = NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos.map(x => x.num);
  assert.deepEqual(a, b);
});

// ---------------------------------------------------------------- 2. versiones
test('versiones: la anterior pasa a histórica y se informa qué cambió', () => {
  const v1 = NN.paquete(META, NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos, { normas: [] }, null);
  assert.deepEqual(v1.archivos.map(a => a.ruta), ['data/normas/rlop.json', 'data/normas/indice.json']);
  assert.ok(v1.archivos.every(a => NN.rutaPermitida(a.ruta)));
  const indice1 = JSON.parse(v1.archivos[1].contenido);
  const texto2 = EJEMPLO.replace('en el término de diez (10) días', 'en el término de cinco (5) días').replace('Art. 3.- Principios.-', 'Art. 3.- Principios rectores.-').replace(/DISPOSICIONES GENERALES[\s\S]*?SEGUNDA\.-[^\n]*\n/, m => m + 'TERCERA.- Nueva disposición general.\n');
  const v2 = NN.paquete({ ...META, ultimaReforma: '2026-12-01' }, NN.analizar(NN.lineasDeTexto(texto2)).articulos, indice1, v1.doc);
  assert.equal(v2.archivos.length, 3);
  assert.match(v2.archivos[1].ruta, /^data\/normas\/historico\/rlop\/2026-10-10-\d+\.json$/);
  assert.deepEqual(v2.cambios.modificados.sort(), ['Art. 3', 'Art. 4']);
  assert.deepEqual(v2.cambios.agregados, ['DG Tercera']);
  assert.equal(v2.cambios.desde, '2026-10-10');
  const ind2 = JSON.parse(v2.archivos[2].contenido);
  assert.equal(ind2.normas.length, 1);
  assert.equal(ind2.normas[0].versiones.length, 1);
  assert.equal(ind2.normas[0].ultimaReforma, '2026-12-01');
});

// ---------------------------------------------------------------- 3. MCP: la norma nueva queda expuesta
function repoConNorma(extra) {
  // Copia mínima: se leen los archivos reales del repositorio y, encima, los de data/normas generados aquí.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'normas-'));
  for (const a of extra) { const f = path.join(tmp, a.ruta); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, a.contenido); }
  reiniciarCorpus();
  return async ruta => {
    const f = [path.join(tmp, ruta), path.join(RAIZ, ruta)].find(x => fs.existsSync(x));
    return f ? new Response(fs.readFileSync(f)) : new Response('no', { status: 404 });
  };
}
let n = 0;
async function rpc(leer, method, params) {
  const r = await atenderMCP(new Request('https://ncp.test/mcp/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) }), leer);
  return r.json();
}
const herramienta = async (leer, name, args) => (await rpc(leer, 'tools/call', { name, arguments: args })).result.content[0].text;

test('MCP: listar_normas, buscar_normativa, leer_articulos y temas_relacionados incluyen la norma nueva', async t => {
  const pq = NN.paquete(META, NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos, { normas: [] }, null);
  const derog = NN.paquete({ ...META, sigla: 'RVIEJO', titulo: 'Reglamento derogado de prueba', estado: 'derogada' }, NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos, JSON.parse(pq.archivos[1].contenido), null);
  const leer = repoConNorma([pq.archivos[0], ...derog.archivos]);
  const lista = await herramienta(leer, 'listar_normas', {});
  assert.match(lista, /- RLOP: Reglamento General de Ejemplo a la Ley Orgánica de Pruebas — versión\/última reforma 2026-10-10/);
  assert.match(lista, /- RVIEJO: .*DEROGADA/);
  const busq = await herramienta(leer, 'buscar_normativa', { consulta: 'expedientes archivo diez años', norma: 'RLOP' });
  assert.match(busq, /\[RLOP Art\. 6\] Archivo/);
  assert.match(busq, /Cita con enlace: \[RLOP Art\. 6\]\(https:\/\/ncp\.test\/#\/doc\/rlop\/art-6-2\)/);
  const leido = await herramienta(leer, 'leer_articulos', { norma: 'rlop', articulos: ['4', '2 innumerado 1', 'DT Única', 'DF Única'] });
  assert.match(leido, /### \[RLOP Art\. 4\] — Inicio/);
  assert.match(leido, /Cita con enlace \(cópiala tal cual en tu respuesta\): \[RLOP Art\. 4\]\(https:\/\/ncp\.test\/#\/doc\/rlop\/art-4\)/);
  assert.match(leido, /\[RLOP Art\. 2 innumerado 1\] — Definiciones/);
  assert.match(leido, /\[RLOP DT Única\]/);
  assert.match(leido, /\[RLOP DF Única\]/);
  assert.doesNotMatch(leido, /No constan/);
  const temas = await herramienta(leer, 'temas_relacionados', { consulta: 'procedimiento inicio plazo emergencia reglamento pruebas' });
  assert.match(temas, /RLOP Art\. 4/);
  const viejo = await herramienta(leer, 'leer_articulos', { norma: 'RVIEJO', articulos: ['1'] });
  assert.match(viejo, /NORMA DEROGADA/);
  t.diagnostic('la norma nueva aparece en las cuatro herramientas');
});

// ---------------------------------------------------------------- 4. no se rompen las normas existentes
test('MCP: las normas existentes siguen iguales con normas nuevas cargadas', async () => {
  const pq = NN.paquete(META, NN.analizar(NN.lineasDeTexto(EJEMPLO)).articulos, { normas: [] }, null);
  const sinNuevas = repoConNorma([{ ruta: 'data/normas/indice.json', contenido: '{"normas":[]}' }]);
  const r = {};
  const pedir = [['listar_normas', {}], ...[['LOSNCP', '109'], ['RGLOSNCP', '376'], ['NCI', '408-10'], ['COA', '99']].map(([norma, art]) => ['leer_articulos', { norma, articulos: [art] }]), ['buscar_normativa', { consulta: 'multas incumplimiento planilla', norma: 'RGLOSNCP' }]];
  for (const [h, a] of pedir) r['antes ' + JSON.stringify(a) + h] = await herramienta(sinNuevas, h, a);
  const conNuevas = repoConNorma(pq.archivos);
  for (const [h, a] of pedir) r['despues ' + JSON.stringify(a) + h] = await herramienta(conNuevas, h, a);
  const antes = r['antes {}listar_normas'], despues = r['despues {}listar_normas'];
  const lineas = s => s.split('\n').filter(l => l.startsWith('- '));
  assert.deepEqual(lineas(despues).filter(l => !l.startsWith('- RLOP:')), lineas(antes), 'las demás normas no cambian');
  assert.equal(lineas(despues).length, lineas(antes).length + 1);
  for (const [h, a] of pedir.slice(1)) {
    const k = JSON.stringify(a) + h;
    assert.equal(r['despues ' + k], r['antes ' + k], k + ' igual');
    assert.doesNotMatch(r['despues ' + k], /No constan|Sin resultados/);
  }
});

test('el formato de la app no cambió para los PDF oficiales (mismo divisor)', () => {
  // La LOSNCP del corpus se generó con Importador.dividir: volver a dividir su texto da los mismos números.
  const d = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/mcp/docs/losncp.json'), 'utf8'));
  assert.ok(d.articulos.length > 150);
  assert.equal(globalThis.window.Importador.FORMATO, 9, 'el divisor de los PDF oficiales no se tocó');
});
