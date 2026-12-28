// Módulo Rentas: cada cita de los temas debe existir en los textos vigentes del corpus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const leer = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const F = leer('data/fuentes.json');
const m = F.modulos.find(x => x.id === 'rentas');

test('el módulo Rentas existe y agrupa las normas tributarias', () => {
  assert.ok(m, 'falta el módulo rentas');
  assert.deepEqual(m.documentos, ['lrti', 'ralrti', 'rcv', 'lcia']);
  for (const id of m.documentos) {
    const fav = F.favoritos.find(f => f.id === id);
    assert.ok(fav, 'falta el favorito ' + id);
    assert.equal(fav.modulo, 'rentas');
    assert.equal(fav.modo, 'importar', id + ' debe actualizarse solo');
  }
  assert.ok(new RegExp(m.patronNovedades, 'i').test('Servicio de Rentas Internas: NAC-DGERCGC26-00000045'));
  assert.ok(new RegExp(m.patronNovedades, 'i').test('Superintendencia de Compañías, Valores y Seguros'));
});

test('todas las citas del módulo Rentas existen en el texto vigente', () => {
  const nums = {};
  for (const id of ['lrti', 'ralrti', 'rcv']) {
    const p = 'data/mcp/docs/' + id + '.json';
    if (!existsSync(new URL('../' + p, import.meta.url))) continue;
    nums[id] = new Set(leer(p).articulos.map(a => a.n));
  }
  let n = 0;
  for (const b of m.bloques) for (const t of b.temas) {
    assert.ok(t.resumen.length > 200, t.titulo);
    for (const r of t.refs) {
      const [doc, num] = r.split(':');
      assert.ok(m.documentos.includes(doc), r);
      if (!num || !nums[doc]) continue;
      assert.ok(nums[doc].has('Art. ' + num), 'cita inexistente: ' + r);
      n++;
    }
  }
  assert.ok(n >= 50, 'citas verificadas: ' + n);
});
