// Documentos del Registro Oficial (resoluciones, decretos, acuerdos) para consulta del conector:
// no son normas fijas; Claude los busca, los lee con aviso de vigencia y decide si le sirven.
// Ejecutar:  node --test pruebas/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { atenderMCP, reiniciarRO } = await import(path.join(RAIZ, 'portero/src/mcp.js'));

const AVISO = 'Documento publicado en el Registro Oficial, transcrito tal como se publicó (sin consolidar).';
const docs = [
  { id: 'a1', fecha: '2026-12-16', edicion: 'Sexto Suplemento No. 430', categoria: 'sercop', tipo: 'Resolución', institucion: 'Servicio Nacional de Contratación Pública', codigo: 'R.E-SERCOP-2026-0008', titulo: 'R.E-SERCOP-2026-0008 Se expide el Modelo obligatorio de pliego para licitación de obras', url: 'https://ro/430', pdf: 'https://ro/430.pdf', claves: ['pliego', 'licitacion', 'obras', 'oferta'] },
  { id: 'b2', fecha: '2027-01-10', edicion: 'Suplemento No. 440', categoria: 'sercop', tipo: 'Resolución', institucion: 'Servicio Nacional de Contratación Pública', codigo: 'R.E-SERCOP-2027-0001', titulo: 'R.E-SERCOP-2027-0001 Se reforma la Resolución No. R.E-SERCOP-2026-0008', url: '', pdf: '', claves: ['reforma'] },
  { id: 'c3', fecha: '2026-11-01', edicion: 'Registro Oficial No. 400', categoria: 'ley', tipo: 'Decretos', institucion: 'Presidencia de la República', codigo: '500', titulo: '500 Se expiden reformas al reglamento de viáticos', url: '', pdf: '', claves: ['viaticos'] },
];
const texto = 'RESOLUCIÓN Nro. R.E-SERCOP-2026-0008\nCONSIDERANDO:\nQue, el artículo 26 de la LOSNCP...\nRESUELVE:\nArtículo 1.- Expedir el modelo obligatorio de pliego versión LICO-2026-001 para Licitación de Obras.\nArtículo 2.- Expedir el Formulario Único de la Oferta.\n' + 'Anexo. '.repeat(8000);

function repo() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ncp-ro-'));
  fs.mkdirSync(path.join(tmp, 'data/ro-textos'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'data/ro-textos/indice.json'), JSON.stringify({ aviso: AVISO, documentos: docs }));
  fs.writeFileSync(path.join(tmp, 'data/ro-textos/a1.json'), JSON.stringify({ ...docs[0], aviso: AVISO, texto }));
  reiniciarRO();
  return async ruta => { const f = path.join(tmp, ruta); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('no', { status: 404 }); };
}
let n = 0;
async function h(leer, name, args) {
  const r = await atenderMCP(new Request('https://ncp.test/mcp/x', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }) }), leer);
  return (await r.json()).result.content[0].text;
}

test('el conector ofrece las herramientas de documentos del Registro Oficial', async () => {
  const r = await atenderMCP(new Request('https://ncp.test/mcp/x', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), repo());
  const nombres = (await r.json()).result.tools.map(t => t.name);
  for (const x of ['buscar_documentos_ro', 'leer_documento_ro', 'buscar_normativa']) assert.ok(nombres.includes(x), x);
});

test('buscar_documentos_ro: por tema y por número, con aviso de documentos posteriores', async () => {
  const leer = repo();
  const r = await h(leer, 'buscar_documentos_ro', { consulta: 'modelo pliego licitación obras' });
  assert.match(r, /NO son normas consolidadas/);
  assert.match(r, /id: a1 .*R\.E-SERCOP-2026-0008/);
  assert.match(r, /posteriores que lo mencionan.*R\.E-SERCOP-2027-0001/);
  assert.doesNotMatch(r, /viáticos/);
  const c = await h(leer, 'buscar_documentos_ro', { consulta: 'R.E-SERCOP-2026-0008' });
  assert.match(c.split('\n').find(l => l.startsWith('- ')), /a1/, 'el número exacto sale primero');
  assert.match(await h(leer, 'buscar_documentos_ro', { consulta: 'viáticos', categoria: 'sercop' }), /Ningún documento/);
  assert.match(await h(leer, 'buscar_documentos_ro', { consulta: 'viáticos' }), /id: c3/);
});

test('leer_documento_ro: aviso de vigencia, lectura por partes y por palabras', async () => {
  const leer = repo();
  const r = await h(leer, 'leer_documento_ro', { id: 'R.E-SERCOP-2026-0008' });
  assert.match(r, /ATENCIÓN: Documento publicado en el Registro Oficial/);
  assert.match(r, /revisa si lo reforman o derogan\): R\.E-SERCOP-2027-0001/);
  assert.match(r, /Artículo 1\.- Expedir el modelo obligatorio de pliego/);
  assert.match(r, /continúa: pide leer_documento_ro con desde=40000/);
  const b = await h(leer, 'leer_documento_ro', { id: 'a1', buscar: 'formulario oferta' });
  assert.match(b, /Artículo 2\.- Expedir el Formulario Único de la Oferta/);
  assert.ok(b.length < 3000);
  assert.match(await h(leer, 'leer_documento_ro', { id: 'zzz' }), /No hay un documento/);
});

test('robot: ubica cada documento por la página del sumario y lo corta antes del siguiente', () => {
  const py = `
import sys, json; sys.path.insert(0, 'scripts'); import ro_textos as r
pags = ["Tercer Suplemento\\nSUMARIO:\\nPágs.\\nFUNCIÓN EJECUTIVA\\nRESOLUCIÓN:\\nSERVICIO NACIONAL DE CONTRATACIÓN PÚBLICA:\\nR.E-SERCOP-2026-0009 Se expiden lineamientos.....................  2\\nACUERDO:\\nMINISTERIO DEL TRABAJO:\\nMDT-2026-0100 Se reforma el instructivo........... 3\\n",
        "Registro Oficial Nº 1\\nRESOLUCIÓN Nro. R.E-SERCOP-2026-0009\\nCONSIDERANDO:\\nQue, el artículo 9 de la Ley;\\nRESUELVE:\\nArtículo 1.- Lineamiento uno.\\n",
        "Registro Oficial Nº 1\\nArtículo 2.- Lineamiento dos.\\nACUERDO Nro. MDT-2026-0100\\nEL MINISTRO\\nArtículo 1.- Otra cosa.\\n",
        "Calle Mañosca 201 Atención ciudadana"]
e = r.sumario(pags)
print(json.dumps({"e": e, "t": r.extraer(pags, e, 0, "R.E-SERCOP-2026-0009"), "u": r.extraer(pags, e, 1, "MDT-2026-0100"),
  "i": r.entrada_de(e, {"codigo": "MDT-2026-0100", "texto": "x"})}))`;
  const o = JSON.parse(execFileSync('python3', ['-c', py], { cwd: RAIZ }).toString());
  assert.deepEqual(o.e.map(x => x.pagina), [2, 3]);
  assert.match(o.e[0].texto, /^R\.E-SERCOP-2026-0009 Se expiden lineamientos/);
  assert.match(o.t, /^RESOLUCIÓN Nro\. R\.E-SERCOP-2026-0009/);
  assert.match(o.t, /Lineamiento dos\./);
  assert.doesNotMatch(o.t, /MDT-2026-0100|Otra cosa/);
  assert.match(o.u, /^ACUERDO Nro\. MDT-2026-0100[\s\S]*Otra cosa\.$/);
  assert.doesNotMatch(o.u, /Mañosca/);
  assert.equal(o.i, 1);
});
