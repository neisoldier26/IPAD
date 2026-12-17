// Prueba del portero: publicación de normas (solo administrador, solo data/normas/, un commit).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const llamadas = [];
globalThis.fetch = async (url, o = {}) => {
  llamadas.push(`${o.method || 'GET'} ${String(url).replace('https://api.github.com/repos/x/y/', '')}`);
  const u = String(url);
  const r = j => new Response(JSON.stringify(j), { status: 200 });
  if (u.endsWith('git/blobs')) return r({ sha: 'blob' + llamadas.length });
  if (u.includes('git/ref/heads/main')) return r({ object: { sha: 'c0' } });
  if (u.endsWith('git/commits/c0')) return r({ tree: { sha: 't0' } });
  if (u.endsWith('git/trees')) return r({ sha: 't1' });
  if (u.endsWith('git/commits')) return r({ sha: 'c1' });
  if (u.endsWith('git/refs/heads/main')) return r({ ref: 'main' });
  return new Response('?', { status: 404 });
};
const w = (await import(path.join(RAIZ, 'portero/src/index.js'))).default;
const kv = new Map([['config:clave', 'clave'], ['config:github', JSON.stringify({ token: 't' })]]);
const ACCESO = { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
for (const [id, admin] of [['adm', true], ['uno', false]]) kv.set('eq:' + id, JSON.stringify({ id, estado: 'autorizado', admin, ultimoUso: Math.floor(Date.now() / 1000) }));
const env = { ACCESO, REPO: 'x/y', RAMA: 'main' };
const enc = new TextEncoder();
async function cookie(id) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const key = await crypto.subtle.importKey('raw', enc.encode('clave'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `ncp_s=${id}.${exp}.${Buffer.from(await crypto.subtle.sign('HMAC', key, enc.encode(id + '.' + exp))).toString('base64url')}`;
}
const publicar = async (id, archivos) => {
  const r = await w.fetch(new Request('https://x/_acceso/admin/normas/publicar', { method: 'POST', headers: { cookie: await cookie(id), 'content-type': 'application/json' }, body: JSON.stringify({ archivos, mensaje: 'Norma nueva: RLOP' }) }), env, { waitUntil() {} });
  return [r.status, await r.json()];
};

test('portero: solo el administrador publica, solo en data/normas/ y en un único commit', async () => {
  const ok = [{ ruta: 'data/normas/rlop.json', contenido: '{"id":"rlop"}' }, { ruta: 'data/normas/indice.json', contenido: '{"normas":[]}' }];
  assert.equal((await publicar('uno', ok))[0], 403);
  assert.equal((await publicar('adm', [{ ruta: 'js/app.js', contenido: '{}' }]))[0], 400);
  assert.equal((await publicar('adm', [{ ruta: 'data/normas/../x.json', contenido: '{}' }]))[0], 400);
  assert.equal((await publicar('adm', [{ ruta: 'data/normas/a.json', contenido: 'no es json' }]))[0], 400);
  llamadas.length = 0;
  const [st, j] = await publicar('adm', ok);
  assert.equal(st, 200);
  assert.equal(j.commit, 'c1');
  assert.deepEqual(llamadas, ['POST git/blobs', 'POST git/blobs', 'GET git/ref/heads/main', 'GET git/commits/c0', 'POST git/trees', 'POST git/commits', 'PATCH git/refs/heads/main']);
});
