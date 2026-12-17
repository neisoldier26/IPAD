/*
 * Portero de Normativa CP (Cloudflare Worker).
 *
 * Entrega la app únicamente a equipos que el administrador autorizó:
 *  - Cada navegador crea una llave ECDSA que NO se puede exportar (queda guardada en ese
 *    navegador). La solicitud de acceso envía solo la parte pública.
 *  - El administrador autoriza, rechaza o revoca desde el panel «Accesos» de la app.
 *  - Para entrar, el navegador firma un reto con su llave; el portero comprueba la firma y que el
 *    equipo siga autorizado, y entrega una cookie de sesión. En cada petición se vuelve a
 *    comprobar que el equipo siga autorizado (revocar surte efecto de inmediato).
 *  - El administrador se reconoce porque su permiso de GitHub puede escribir en el repositorio.
 *    Ese permiso queda guardado aquí para leer los archivos del repositorio (que puede ser privado).
 *
 * Los archivos de la app se leen del repositorio de GitHub (siempre la última versión de la rama).
 */

import { atenderMCP, reiniciarCorpus } from './mcp.js';

const COOKIE = 'ncp_s';
const SESION_SEG = 14 * 24 * 3600;
const RETO_SEG = 300;
const PUBLICAS = [/^\/salud(\/|$)/]; // app de salud familiar: sigue abierta como antes
const PROTEGIDAS = [/^\/$/, /^\/index\.html$/, /^\/sw\.js$/, /^\/manifest\.webmanifest$/, /^\/(css|js|vendor|icons|data)\//];
const TIPOS = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon',
  pdf: 'application/pdf', gz: 'application/gzip', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', woff2: 'font/woff2',
};
const ORIGENES_MIGRACION = ['https://neisoldier26.github.io'];

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const desdeB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const aleatorio = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const ahora = () => Math.floor(Date.now() / 1000);

function json(datos, estado = 200, extra = {}) {
  return new Response(JSON.stringify(datos), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
}

// ------------------------------------------------------------------ claves y firmas
async function claveSesion(env) {
  let k = await env.ACCESO.get('config:clave');
  if (!k) { k = aleatorio(32); await env.ACCESO.put('config:clave', k); }
  return crypto.subtle.importKey('raw', enc.encode(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function firmarHMAC(env, texto) { return b64u(await crypto.subtle.sign('HMAC', await claveSesion(env), enc.encode(texto))); }
async function verificarHMAC(env, texto, firma) {
  try { return await crypto.subtle.verify('HMAC', await claveSesion(env), desdeB64u(firma), enc.encode(texto)); } catch { return false; }
}

async function idDeLlave(jwk) {
  // Huella de la llave pública (RFC 7638).
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(canon))).slice(0, 32);
}

function leerCookie(req, nombre) {
  const c = req.headers.get('cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + nombre + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function equipo(env, id) {
  const v = id && await env.ACCESO.get('eq:' + id);
  return v ? JSON.parse(v) : null;
}
async function guardarEquipo(env, eq) { await env.ACCESO.put('eq:' + eq.id, JSON.stringify(eq)); }

async function sesion(req, env) {
  const v = leerCookie(req, COOKIE);
  const [id, exp, firma] = v.split('.');
  if (!id || !exp || !firma || +exp < ahora()) return null;
  if (!(await verificarHMAC(env, id + '.' + exp, firma))) return null;
  const eq = await equipo(env, id);
  if (!eq || eq.estado !== 'autorizado') return { revocado: true, eq };
  // Último uso (como mucho una escritura por hora y equipo).
  // Si la cuenta agotó su cupo diario de escrituras, la app debe seguir abriendo igual.
  if (!eq.ultimoUso || ahora() - eq.ultimoUso > 3600) { eq.ultimoUso = ahora(); try { await guardarEquipo(env, eq); } catch {} }
  return { eq };
}

// ------------------------------------------------------------------ GitHub
async function configGitHub(env) {
  const v = await env.ACCESO.get('config:github');
  return v ? JSON.parse(v) : null;
}

async function permisoGitHub(env, token) {
  if (!token) return null;
  if (env.PRUEBAS_TOKEN_ADMIN) return token === env.PRUEBAS_TOKEN_ADMIN ? { permissions: { push: true } } : null; // solo en pruebas locales
  const r = await fetch(`https://api.github.com/repos/${env.REPO}`, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'normativa-cp-portero' },
  });
  if (!r.ok) return null;
  const info = await r.json();
  return info.permissions && (info.permissions.admin || info.permissions.push) ? info : null;
}

async function archivoRepo(env, ruta, ctx) {
  const cache = caches.default;
  const clave = new Request(`https://portero.cache/${env.RAMA}/${ruta}`);
  const guardado = await cache.match(clave);
  if (guardado) return guardado;
  const cfg = await configGitHub(env);
  const base = env.PRUEBAS_ORIGEN || `https://raw.githubusercontent.com/${env.REPO}/${env.RAMA}`; // PRUEBAS_ORIGEN: solo en pruebas locales
  const url = `${base}/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  const pedir = conToken => fetch(url, {
    headers: { 'User-Agent': 'normativa-cp-portero', ...(conToken && cfg && cfg.token ? { Authorization: 'Bearer ' + cfg.token } : {}) },
    cf: { cacheTtl: 0 },
  });
  let r = await pedir(true);
  // Si el permiso guardado fue anulado (p. ej. tras perder un equipo), se intenta sin él:
  // mientras el repositorio sea público, la app sigue funcionando para todos.
  if (r.status === 401 && cfg && cfg.token) r = await pedir(false);
  if (!r.ok) return new Response(r.status === 404 ? 'No encontrado' : 'No se pudo leer el repositorio (' + r.status + ')', { status: r.status === 404 ? 404 : 502 });
  const ext = (ruta.split('.').pop() || '').toLowerCase();
  const resp = new Response(r.body, {
    headers: { 'content-type': TIPOS[ext] || 'application/octet-stream', 'cache-control': 'public, max-age=' + (ruta.startsWith('data/') ? 120 : 300) },
  });
  ctx.waitUntil(cache.put(clave, resp.clone()));
  return resp;
}

async function servirArchivo(req, env, ctx, ruta) {
  const r = await archivoRepo(env, ruta, ctx);
  const h = new Headers(r.headers);
  h.set('cache-control', 'no-cache'); // el navegador siempre consulta (la app maneja su copia sin conexión)
  h.set('x-robots-tag', 'noindex');
  return new Response(req.method === 'HEAD' ? null : r.body, { status: r.status, headers: h });
}

// Escribe varios archivos en un solo commit (API de datos de Git) sobre la rama de la app.
async function commitRepo(env, token, archivos, mensaje) {
  const gh = async (ruta, metodo = 'GET', cuerpo) => {
    const r = await fetch(`https://api.github.com/repos/${env.REPO}/${ruta}`, {
      method: metodo,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'normativa-cp-portero', ...(cuerpo ? { 'content-type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error((j && j.message) || 'HTTP ' + r.status); e.status = r.status; throw e; }
    return j;
  };
  const blobs = await Promise.all(archivos.map(a => gh('git/blobs', 'POST', { content: a.contenido, encoding: 'utf-8' })));
  for (let intento = 0; intento < 3; intento++) {
    const ref = await gh(`git/ref/heads/${env.RAMA}`);
    const base = await gh(`git/commits/${ref.object.sha}`);
    const arbol = await gh('git/trees', 'POST', { base_tree: base.tree.sha, tree: archivos.map((a, i) => ({ path: a.ruta, mode: '100644', type: 'blob', sha: blobs[i].sha })) });
    const commit = await gh('git/commits', 'POST', { message: mensaje, tree: arbol.sha, parents: [ref.object.sha] });
    try { await gh(`git/refs/heads/${env.RAMA}`, 'PATCH', { sha: commit.sha }); return commit.sha; } catch (e) { if (e.status !== 422 || intento === 2) throw e; } // otra publicación llegó antes: se reintenta
  }
}

// ------------------------------------------------------------------ API de acceso
async function api(req, env, ctx, url) {
  const ruta = url.pathname.replace(/^\/_acceso\/?/, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const ip = req.headers.get('cf-connecting-ip') || '';

  if (ruta === 'estado') {
    const s = await sesion(req, env);
    if (!s) return json({ estado: 'sin-sesion' });
    if (s.revocado) return json({ estado: s.eq ? s.eq.estado : 'desconocido' });
    const cfg = await configGitHub(env);
    return json({ estado: 'autorizado', admin: !!s.eq.admin, ia: puedeIA(s.eq), nombre: s.eq.nombre, equipo: s.eq.equipo, id: s.eq.id, repositorioConectado: !!(cfg && cfg.token) });
  }

  if (ruta === 'reto' && req.method === 'POST') {
    const valor = ahora() + '.' + aleatorio(16);
    return json({ reto: valor + '.' + await firmarHMAC(env, 'reto.' + valor) });
  }

  if (ruta === 'solicitar' && req.method === 'POST') {
    const jwk = cuerpo.jwk;
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) return json({ error: 'llave no válida' }, 400);
    const id = await idDeLlave(jwk);
    let eq = await equipo(env, id);
    // Un equipo al que se le quitó el acceso no puede volver a entrar por su cuenta
    // (ni con el permiso de GitHub guardado en él ni con el código): primero hay que
    // borrar su registro desde «Accesos».
    if (eq && eq.estado === 'revocado' && (cuerpo.github || cuerpo.recuperacion)) return json({ estado: 'revocado', id });
    const permiso = await permisoGitHub(env, cuerpo.github);
    if (permiso) {
      // Administrador: se autoriza solo y su permiso queda para leer el repositorio.
      eq = { ...(eq || {}), id, jwk, nombre: cuerpo.nombre || (eq && eq.nombre) || 'Administrador', nota: 'Administrador', equipo: cuerpo.equipo || (eq && eq.equipo) || '',
        estado: 'autorizado', admin: true, creado: (eq && eq.creado) || ahora(), decidido: ahora(), ua: req.headers.get('user-agent') || '', pais: (req.cf && req.cf.country) || '' };
      await guardarEquipo(env, eq);
      await env.ACCESO.put('config:github', JSON.stringify({ token: cuerpo.github, guardado: ahora(), por: id }));
      return json({ estado: 'autorizado', admin: true, id });
    }
    if (cuerpo.github) return json({ estado: 'github-invalido', id });
    if (cuerpo.recuperacion) {
      const intentos = +(await env.ACCESO.get('rlr:' + ip) || 0);
      if (intentos >= 5) return json({ error: 'Demasiados intentos. Espera una hora.' }, 429);
      const guardado = await env.ACCESO.get('config:recuperacion');
      const huella = hex(await crypto.subtle.digest('SHA-256', enc.encode(String(cuerpo.recuperacion).toUpperCase().replace(/[^A-Z0-9]/g, ''))));
      if (!guardado || guardado !== huella) {
        await env.ACCESO.put('rlr:' + ip, String(intentos + 1), { expirationTtl: 3600 });
        return json({ estado: 'codigo-invalido', id });
      }
      eq = { ...(eq || {}), id, jwk, nombre: cuerpo.nombre || (eq && eq.nombre) || 'Administrador', nota: 'Administrador (código de recuperación)', equipo: cuerpo.equipo || (eq && eq.equipo) || '',
        estado: 'autorizado', admin: true, creado: (eq && eq.creado) || ahora(), decidido: ahora(), ua: req.headers.get('user-agent') || '', pais: (req.cf && req.cf.country) || '' };
      await guardarEquipo(env, eq);
      return json({ estado: 'autorizado', admin: true, id });
    }
    if (eq) return json({ estado: eq.estado, id });
    const lim = +(await env.ACCESO.get('rl:' + ip) || 0);
    if (lim >= 5) return json({ error: 'Demasiadas solicitudes desde esta conexión. Intenta más tarde.' }, 429);
    await env.ACCESO.put('rl:' + ip, String(lim + 1), { expirationTtl: 3600 });
    const pendientes = (await env.ACCESO.list({ prefix: 'eq:' })).keys.length;
    if (pendientes > 300) return json({ error: 'No se reciben más solicitudes por ahora.' }, 429);
    const limpio = (s, n) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n);
    if (!limpio(cuerpo.nombre, 80)) return json({ error: 'Escribe tu nombre.' }, 400);
    eq = { id, jwk, nombre: limpio(cuerpo.nombre, 80), nota: limpio(cuerpo.nota, 200), equipo: limpio(cuerpo.equipo, 80),
      estado: 'pendiente', admin: false, creado: ahora(), ua: (req.headers.get('user-agent') || '').slice(0, 300), pais: (req.cf && req.cf.country) || '', ciudad: (req.cf && req.cf.city) || '' };
    await guardarEquipo(env, eq);
    return json({ estado: 'pendiente', id });
  }

  if (ruta === 'entrar' && req.method === 'POST') {
    const { id, reto, firma } = cuerpo;
    const partes = String(reto || '').split('.');
    if (partes.length !== 3 || ahora() - +partes[0] > RETO_SEG) return json({ error: 'reto vencido' }, 400);
    if (!(await verificarHMAC(env, 'reto.' + partes[0] + '.' + partes[1], partes[2]))) return json({ error: 'reto no válido' }, 400);
    const usado = 'usado:' + partes[1];
    if (await env.ACCESO.get(usado)) return json({ error: 'reto ya usado' }, 400);
    const eq = await equipo(env, id);
    if (!eq) return json({ estado: 'desconocido' }, 403);
    const llave = await crypto.subtle.importKey('jwk', eq.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, llave, desdeB64u(firma || ''), enc.encode(reto)).catch(() => false);
    if (!ok) return json({ error: 'firma no válida' }, 403);
    await env.ACCESO.put(usado, '1', { expirationTtl: RETO_SEG * 2 });
    if (eq.estado !== 'autorizado') return json({ estado: eq.estado }, 403);
    const exp = ahora() + SESION_SEG;
    const valor = id + '.' + exp + '.' + await firmarHMAC(env, id + '.' + exp);
    eq.ultimoUso = ahora(); await guardarEquipo(env, eq);
    return json({ estado: 'autorizado', admin: !!eq.admin }, 200, {
      'set-cookie': `${COOKIE}=${valor}; Path=/; Max-Age=${SESION_SEG}; HttpOnly; Secure; SameSite=Lax`,
    });
  }

  if (ruta === 'salir' && req.method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  }

  // Traslado de los datos guardados en el navegador desde la dirección anterior (github.io).
  if (ruta === 'migrar' && req.method === 'OPTIONS') {
    const o = req.headers.get('origin') || '';
    return new Response(null, { status: 204, headers: ORIGENES_MIGRACION.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } : {} });
  }
  if (ruta === 'migrar' && req.method === 'POST') {
    const o = req.headers.get('origin') || '';
    if (!ORIGENES_MIGRACION.includes(o)) return json({ error: 'origen no permitido' }, 403);
    const datos = JSON.stringify(cuerpo.datos || {});
    if (datos.length > 8e6) return json({ error: 'demasiado grande' }, 413, { 'access-control-allow-origin': o });
    const id = aleatorio(24);
    await env.ACCESO.put('mig:' + id, datos, { expirationTtl: 1800 });
    return json({ id }, 200, { 'access-control-allow-origin': o });
  }
  if (ruta.startsWith('migrar/') && req.method === 'POST') {
    const id = ruta.slice(7).replace(/[^a-f0-9]/g, '');
    const v = await env.ACCESO.get('mig:' + id);
    if (!v) return json({ error: 'no encontrado o vencido' }, 404);
    await env.ACCESO.delete('mig:' + id);
    return new Response(v, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }

  // ---- administración
  if (ruta === 'ia' && req.method === 'POST') return consultaIA(req, env, ctx, cuerpo);
  if (ruta === 'ia/uso') {
    const s = await sesion(req, env);
    if (!s || s.revocado) return json({ error: 'Acceso no autorizado' }, 401);
    if (!puedeIA(s.eq)) return json({ permitido: false });
    return json(await usoIA(env));
  }

  if (ruta.startsWith('admin/')) {
    const s = await sesion(req, env);
    if (!s || s.revocado || !s.eq.admin) return json({ error: 'solo el administrador' }, 403);
    const accion = ruta.slice(6);
    if (accion === 'lista') {
      const claves = [];
      let cursor;
      do { const l = await env.ACCESO.list({ prefix: 'eq:', cursor }); claves.push(...l.keys); cursor = l.list_complete ? null : l.cursor; } while (cursor);
      const equipos = (await Promise.all(claves.map(k => env.ACCESO.get(k.name)))).filter(Boolean).map(v => { const e = JSON.parse(v); delete e.jwk; return e; });
      const cfg = await configGitHub(env);
      const recup = await env.ACCESO.get('config:recuperacion-fecha');
      const usoPer = (await leerUso(env)).p;
      for (const e of equipos) { e.ia = puedeIA(e); e.iaConsultas = (usoPer.equipos && usoPer.equipos[e.id]) || 0; }
      return json({ equipos: equipos.sort((a, b) => (b.creado || 0) - (a.creado || 0)), yo: s.eq.id, iaPeriodo: { desde: usoPer.desde || clavesUso().periodo }, repositorioConectado: !!(cfg && cfg.token), repositorioDesde: cfg && cfg.guardado, recuperacionDesde: recup ? +recup : null });
    }
    if (accion === 'decidir' && req.method === 'POST') {
      const eq = await equipo(env, cuerpo.id);
      if (!eq) return json({ error: 'no existe' }, 404);
      if (eq.id === s.eq.id && cuerpo.accion !== 'renombrar') return json({ error: 'No puedes quitarte el acceso a ti mismo.' }, 400);
      if (cuerpo.accion === 'eliminar') { await env.ACCESO.delete('eq:' + eq.id); return json({ ok: true }); }
      const estados = { autorizar: 'autorizado', rechazar: 'rechazado', revocar: 'revocado' };
      if (estados[cuerpo.accion]) { eq.estado = estados[cuerpo.accion]; eq.decidido = ahora(); }
      if (cuerpo.accion === 'admin') eq.admin = !!cuerpo.valor;
      if (cuerpo.accion === 'ia') eq.ia = !!cuerpo.valor;
      if (cuerpo.nombre !== undefined) eq.nombre = String(cuerpo.nombre).slice(0, 80);
      if (cuerpo.nota !== undefined) eq.nota = String(cuerpo.nota).slice(0, 200);
      await guardarEquipo(env, eq);
      return json({ ok: true, estado: eq.estado });
    }
    if (accion === 'mcp' && req.method === 'POST') {
      // Conector para Claude: la dirección secreta /mcp/<clave> da acceso de solo lectura a la normativa.
      if (cuerpo.accion === 'crear') {
        const clave = aleatorio(24);
        await env.ACCESO.put('config:mcp', JSON.stringify({ clave, creado: ahora(), por: s.eq.id }));
        MCP_CACHE = null;
      } else if (cuerpo.accion === 'desactivar') {
        await env.ACCESO.delete('config:mcp');
        MCP_CACHE = null;
      }
      const v = await env.ACCESO.get('config:mcp');
      const c = v ? JSON.parse(v) : null;
      return json(c ? { activo: true, url: new URL(req.url).origin + '/mcp/' + c.clave, creado: c.creado } : { activo: false });
    }
    if (accion === 'normas/publicar' && req.method === 'POST') {
      // Módulo «Normas nuevas»: publica en data/normas/ (un solo commit) con el permiso de GitHub guardado.
      const archivos = Array.isArray(cuerpo.archivos) ? cuerpo.archivos : [];
      if (!archivos.length || archivos.length > 5) return json({ error: 'Paquete de norma inválido.' }, 400);
      const rutaOk = r => typeof r === 'string' && /^data\/normas\/[a-z0-9][a-z0-9\-_/.]*\.json$/.test(r) && !r.includes('..');
      let total = 0;
      for (const a of archivos) {
        if (!rutaOk(a.ruta) || typeof a.contenido !== 'string') return json({ error: 'Ruta no permitida: ' + a.ruta }, 400);
        try { JSON.parse(a.contenido); } catch { return json({ error: 'JSON inválido en ' + a.ruta }, 400); }
        total += a.contenido.length;
      }
      if (total > 25e6) return json({ error: 'La norma es demasiado grande (máximo 25 MB).' }, 413);
      const cfg = await configGitHub(env);
      if (!cfg || !cfg.token) return json({ error: 'Falta conectar GitHub: en Biblioteca → «Compartir en todos tus equipos» pega tu permiso de GitHub una vez.' }, 400);
      try {
        const sha = await commitRepo(env, cfg.token, archivos, String(cuerpo.mensaje || 'Norma nueva').slice(0, 120));
        reiniciarCorpus(); // el conector de esta instancia toma la norma de inmediato
        return json({ ok: true, commit: sha });
      } catch (e) { return json({ error: 'GitHub rechazó la publicación: ' + e.message }, 502); }
    }
    if (accion === 'recuperacion' && req.method === 'POST') {
      const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const codigo = [...bytes].map(b => letras[b % letras.length]).join('');
      await env.ACCESO.put('config:recuperacion', hex(await crypto.subtle.digest('SHA-256', enc.encode(codigo))));
      await env.ACCESO.put('config:recuperacion-fecha', String(ahora()));
      return json({ codigo: codigo.match(/.{4}/g).join('-') });
    }
    if (accion === 'github' && req.method === 'POST') {
      if (!(await permisoGitHub(env, cuerpo.token))) return json({ error: 'El permiso de GitHub no es válido o no puede escribir en el repositorio.' }, 400);
      await env.ACCESO.put('config:github', JSON.stringify({ token: cuerpo.token, guardado: ahora(), por: s.eq.id }));
      return json({ ok: true });
    }
    return json({ error: 'acción desconocida' }, 404);
  }
  return json({ error: 'no encontrado' }, 404);
}

// ------------------------------------------------------------------ IA gratuita (Workers AI)
// Responde preguntas legales usando solo los artículos que la app encontró. Requiere sesión.
const MODELOS_IA = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const SISTEMA_IA = `Eres un asistente jurídico que apoya a un servidor público del Ecuador (director de área técnica, administrador o fiscalizador de contratos) en contratación pública, planificación y presupuesto, vivienda, discapacidad y catastro.
Reglas obligatorias:
- Responde SOLO con base en los artículos que recibes en el mensaje. No uses otras leyes ni conocimientos externos.
- Cita cada afirmación con la sigla y el número exactamente como aparecen en el encabezado de cada artículo, entre corchetes, por ejemplo [LOSNCP Art. 81] o [NCI 402-02].
- Nunca cites un artículo que no esté en los textos recibidos ni inventes plazos, montos o requisitos.
- Si los artículos no bastan para responder, dilo claramente y sugiere qué norma revisar o que use el análisis con Claude.
- Copia cifras, plazos (días término o calendario), porcentajes y responsables exactamente como están en el texto. No agregues mínimos, máximos ni condiciones que el texto no diga.
- Si el texto distingue casos (por ejemplo bienes, servicios u obras), usa el que corresponde a la pregunta.
- Prioriza la Ley y el Reglamento vigentes. Si usas un pronunciamiento de la Procuraduría (PGE), indica su fecha y advierte que, si es anterior a la reforma de la LOSNCP de octubre de 2025, prevalece el texto vigente.
- Escribe en español claro y práctico.
Formato (Markdown sencillo):
## Respuesta
Dos a cuatro líneas que contesten directamente.
## Procedimiento
Pasos numerados con su cita (omite esta sección si no aplica).
## Base legal
Lista de los artículos usados con una línea sobre qué establece cada uno.
## Observaciones
Solo si aplica: plazos, riesgos o aspectos que conviene verificar.`;

// Neuronas por millón de tokens (tarifas públicas de Workers AI) y precio por cada 1.000 neuronas.
const TARIFAS_IA = {
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26668, 204805],
  '@cf/meta/llama-4-scout-17b-16e-instruct': [24545, 77273],
  '@cf/mistralai/mistral-small-3.1-24b-instruct': [31876, 50488],
};
const IA_GRATIS_DIA = 10000;      // neuronas gratuitas por día (se reinicia a las 00:00 UTC)
const IA_USD_1000 = 0.011;        // USD por cada 1.000 neuronas adicionales
const IA_DIA_CORTE = 15;          // el período de facturación empieza el día 15

function clavesUso(fecha = new Date()) {
  const dia = fecha.toISOString().slice(0, 10);
  const y = fecha.getUTCFullYear(), m = fecha.getUTCMonth();
  const ini = fecha.getUTCDate() >= IA_DIA_CORTE ? new Date(Date.UTC(y, m, IA_DIA_CORTE)) : new Date(Date.UTC(y, m - 1, IA_DIA_CORTE));
  const fin = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, IA_DIA_CORTE));
  return { dia, periodo: ini.toISOString().slice(0, 10), periodoFin: fin.toISOString().slice(0, 10) };
}

async function leerUso(env) {
  const k = clavesUso();
  let d = null, p = null;
  try { d = JSON.parse(await env.ACCESO.get('ia:dia:' + k.dia) || 'null'); p = JSON.parse(await env.ACCESO.get('ia:per:' + k.periodo) || 'null'); } catch { }
  return { k, d: d || { consultas: 0, neuronas: 0 }, p: p || { consultas: 0, neuronas: 0, extra: 0 } };
}

function resumenUso({ k, d, p }) {
  const porConsulta = d.consultas ? d.neuronas / d.consultas : (p.consultas ? p.neuronas / p.consultas : 350);
  return {
    estimado: true,
    gratisDia: IA_GRATIS_DIA, usdPor1000: IA_USD_1000,
    hoy: { fecha: k.dia, consultas: d.consultas, neuronas: Math.round(d.neuronas), extra: Math.round(Math.max(0, d.neuronas - IA_GRATIS_DIA)) },
    porConsulta: { neuronas: Math.round(porConsulta), usd: +(porConsulta / 1000 * IA_USD_1000).toFixed(4) },
    restantesHoy: Math.max(0, Math.floor((IA_GRATIS_DIA - d.neuronas) / porConsulta)),
    periodo: { desde: k.periodo, hasta: k.periodoFin, consultas: p.consultas, neuronas: Math.round(p.neuronas), extra: Math.round(p.extra), usdExtra: +(p.extra / 1000 * IA_USD_1000).toFixed(2) },
  };
}

async function usoIA(env) { return resumenUso(await leerUso(env)); }

// La IA gratuita la usan solo los administradores y los equipos a los que el administrador se la habilitó.
function puedeIA(eq) { return !!(eq && (eq.admin || eq.ia)); }

async function registrarUso(env, modelo, entrada, salida, eqId) {
  const t = TARIFAS_IA[modelo] || TARIFAS_IA[MODELOS_IA[0]];
  const neuronas = entrada / 1e6 * t[0] + salida / 1e6 * t[1];
  const u = await leerUso(env);
  const extraAntes = Math.max(0, u.d.neuronas - IA_GRATIS_DIA);
  u.d.consultas++; u.d.neuronas += neuronas;
  const extraDespues = Math.max(0, u.d.neuronas - IA_GRATIS_DIA);
  u.p.consultas++; u.p.neuronas += neuronas; u.p.extra += extraDespues - extraAntes;
  if (eqId) { u.p.equipos = u.p.equipos || {}; u.p.equipos[eqId] = (u.p.equipos[eqId] || 0) + 1; }
  try {
    await env.ACCESO.put('ia:dia:' + u.k.dia, JSON.stringify(u.d), { expirationTtl: 40 * 86400 });
    await env.ACCESO.put('ia:per:' + u.k.periodo, JSON.stringify(u.p), { expirationTtl: 400 * 86400 });
  } catch { }
  return resumenUso(u);
}

async function consultaIA(req, env, ctx, cuerpo) {
  const s = await sesion(req, env);
  if (!s || s.revocado) return json({ error: 'Acceso no autorizado' }, 401);
  if (!puedeIA(s.eq)) return json({ error: 'El administrador no ha habilitado la IA gratuita en este equipo.', sinPermiso: true }, 403);
  if (!env.AI) return json({ error: 'El motor de IA gratuito no está configurado en el servidor.' }, 503);
  const pregunta = String(cuerpo.pregunta || '').trim().slice(0, 1500);
  const contexto = String(cuerpo.contexto || '').slice(0, 30000);
  if (pregunta.length < 8) return json({ error: 'Pregunta demasiado corta.' }, 400);
  const mensajes = [
    { role: 'system', content: SISTEMA_IA },
    { role: 'user', content: `ARTÍCULOS ENCONTRADOS EN LA NORMATIVA VIGENTE CARGADA EN LA APP:\n\n${contexto || '(ninguno)'}\n\nPREGUNTA: ${pregunta}` },
  ];
  let ultimoError = '';
  for (const modelo of MODELOS_IA) {
    try {
      const flujo = await env.AI.run(modelo, { messages: mensajes, stream: true, max_tokens: 1800, temperature: 0.2 });
      // Se reenvía la respuesta tal cual y, al final, se agrega un evento con el consumo (estimado).
      const { readable, writable } = new TransformStream();
      const largoEntrada = SISTEMA_IA.length + mensajes[1].content.length;
      ctx.waitUntil((async () => {
        const w = writable.getWriter();
        const lector = flujo.getReader();
        const dec = new TextDecoder(), cod = new TextEncoder();
        let buf = '', chars = 0, uso = null;
        try {
          for (;;) {
            const { value, done } = await lector.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i, pasar = '';
            while ((i = buf.indexOf('\n')) >= 0) {
              const linea = buf.slice(0, i + 1); buf = buf.slice(i + 1);
              const t = linea.trim();
              if (t === 'data: [DONE]') continue; // se envía al final, tras el consumo
              pasar += linea;
              if (!t.startsWith('data:')) continue;
              try {
                const j = JSON.parse(t.slice(5).trim());
                if (typeof j.response === 'string') chars += j.response.length;
                else if (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) chars += j.choices[0].delta.content.length;
                if (j.usage && j.usage.prompt_tokens) uso = j.usage;
              } catch { }
            }
            if (pasar) await w.write(cod.encode(pasar));
          }
          const entrada = uso ? uso.prompt_tokens : Math.ceil(largoEntrada / 3.5);
          const salida = uso && uso.completion_tokens ? uso.completion_tokens : Math.ceil(chars / 3.5);
          const resumen = await registrarUso(env, modelo, entrada, salida, s.eq.id);
          await w.write(cod.encode('data: ' + JSON.stringify({ ncp_uso: resumen }) + '\n\ndata: [DONE]\n\n'));
        } catch (e) { }
        try { await w.close(); } catch { }
      })());
      return new Response(readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-modelo': modelo } });
    } catch (e) { ultimoError = (e && e.message) || String(e); }
  }
  return json({ error: 'El motor de IA gratuito no respondió: ' + ultimoError }, 502);
}

// ------------------------------------------------------------------ conector para Claude (MCP)
let MCP_CACHE = null; // { clave, t }: evita leer el KV en cada llamada
async function claveMCP(env) {
  if (MCP_CACHE && Date.now() - MCP_CACHE.t < 60000) return MCP_CACHE.clave;
  const v = await env.ACCESO.get('config:mcp');
  MCP_CACHE = { clave: v ? JSON.parse(v).clave : '', t: Date.now() };
  return MCP_CACHE.clave;
}
function igualSeguro(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function conectorMCP(req, env, ctx, resto) {
  const clave = resto.replace(/\/+$/, '');
  if (!igualSeguro(clave, await claveMCP(env))) return new Response('No encontrado', { status: 404, headers: { 'cache-control': 'no-store' } });
  return atenderMCP(req, ruta => archivoRepo(env, ruta, ctx));
}

// ------------------------------------------------------------------ página de acceso
function paginaAcceso() {
  return new Response(PAGINA, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

export default {
  async fetch(req, env, ctx) {
    try { return await atender(req, env, ctx); } catch (e) {
      return new Response('Normativa CP no está disponible en este momento (' + ((e && e.message) || 'error') + '). Inténtalo de nuevo en unos minutos.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
  },
};

async function atender(req, env, ctx) {
  {
    const url = new URL(req.url);
    const p = url.pathname;
    if (p === '/_acceso' || p === '/_acceso/') return paginaAcceso();
    if (p.startsWith('/_acceso/')) return api(req, env, ctx, url);
    if (p.startsWith('/mcp/')) return conectorMCP(req, env, ctx, p.slice(5));
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } });
    if (!['GET', 'HEAD'].includes(req.method)) return new Response('Método no permitido', { status: 405 });
    const ruta = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1));
    if (ruta.includes('..')) return new Response('No encontrado', { status: 404 });
    if (PUBLICAS.some(r => r.test(p))) return servirArchivo(req, env, ctx, ruta.endsWith('/') || ruta === 'salud' ? ruta.replace(/\/?$/, '/index.html') : ruta);
    if (!PROTEGIDAS.some(r => r.test(p))) return new Response('No encontrado', { status: 404 });
    const s = await sesion(req, env);
    if (s && !s.revocado) return servirArchivo(req, env, ctx, ruta);
    const esPagina = req.headers.get('sec-fetch-mode') === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
    if (esPagina) return Response.redirect(url.origin + '/_acceso/?volver=' + encodeURIComponent(p + url.search), 302);
    return new Response('Acceso no autorizado', { status: 401, headers: { 'cache-control': 'no-store' } });
  }
}

const PAGINA = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0e2545"><meta name="robots" content="noindex">
<title>Normativa CP · Acceso</title>
<style>
:root{--azul:#0e2545;--azul-3:#2a5285;--oro:#c9973f;--fondo:#f4f2ee;--papel:#fff;--texto:#1b2230;--texto-2:#586174;--borde:#e2ddd3;--verde:#1f7a4d;--rojo:#b3261e;
--sans:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif;--serif:"New York",ui-serif,Georgia,serif}
@media (prefers-color-scheme:dark){:root{--fondo:#0b1424;--papel:#132036;--texto:#e8ecf3;--texto-2:#9aa6ba;--borde:#24344f}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:var(--fondo);color:var(--texto);font:16px/1.5 var(--sans);display:flex;flex-direction:column;align-items:center;padding:env(safe-area-inset-top) 16px 32px}
header{width:100%;max-width:460px;padding:36px 0 18px;text-align:center}
.logo{width:56px;height:56px;border-radius:14px;background:var(--azul);display:inline-flex;align-items:center;justify-content:center;color:var(--oro);font:700 22px var(--serif)}
h1{font:600 26px var(--serif);margin:14px 0 2px}.firma{color:var(--oro);font-size:13px;letter-spacing:.08em;text-transform:uppercase;font-weight:600}
main{width:100%;max-width:460px;background:var(--papel);border:1px solid var(--borde);border-radius:16px;padding:22px;box-shadow:0 4px 16px rgba(14,37,69,.06)}
p{margin:0 0 12px;color:var(--texto-2)}label{display:block;font-size:14px;font-weight:600;margin:12px 0 4px}
input,textarea{width:100%;font:16px var(--sans);padding:11px 12px;border:1px solid var(--borde);border-radius:10px;background:var(--fondo);color:var(--texto)}
textarea{min-height:70px;resize:vertical}
button{margin-top:18px;width:100%;padding:13px;border:0;border-radius:12px;background:var(--azul);color:#fff;font:600 16px var(--sans);cursor:pointer}
@media (prefers-color-scheme:dark){button{background:var(--oro);color:#1b1b1b}}
button:disabled{opacity:.6}.estado{text-align:center}.estado b{display:block;font:600 19px var(--serif);margin:6px 0;color:var(--texto)}
.ok{color:var(--verde)}.mal{color:var(--rojo)}.spin{width:26px;height:26px;border:3px solid var(--borde);border-top-color:var(--oro);border-radius:50%;animation:g 1s linear infinite;margin:6px auto}
@keyframes g{to{transform:rotate(360deg)}}small{display:block;margin-top:14px;color:var(--texto-2);font-size:12.5px;text-align:center}
</style></head><body>
<header><div class="logo">§</div><h1>Normativa CP</h1><div class="firma">by Hernando Mendoza</div></header>
<main id="caja"><div class="estado"><div class="spin"></div><p>Comprobando este equipo…</p></div></main>
<small>Acceso privado. Cada equipo debe ser autorizado por el administrador.</small>
<script>
(function(){
'use strict';
var caja=document.getElementById('caja');
var params=new URLSearchParams(location.search);
var volver=params.get('volver')||'/';
if(!/^\\/[^\\/]/.test(volver)&&volver!=='/')volver='/';
var esc=function(s){return String(s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function bd(){return new Promise(function(ok,mal){var r=indexedDB.open('ncp-acceso',1);r.onupgradeneeded=function(){r.result.createObjectStore('llave')};r.onsuccess=function(){ok(r.result)};r.onerror=function(){mal(r.error)}})}
function leer(){return bd().then(function(db){return new Promise(function(ok,mal){var q=db.transaction('llave').objectStore('llave').get('equipo');q.onsuccess=function(){ok(q.result)};q.onerror=function(){mal(q.error)}})})}
function escribir(v){return bd().then(function(db){return new Promise(function(ok,mal){var t=db.transaction('llave','readwrite');t.objectStore('llave').put(v,'equipo');t.oncomplete=function(){ok()};t.onerror=function(){mal(t.error)}})})}
function post(ruta,datos){return fetch('/_acceso/'+ruta,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(datos||{}),credentials:'same-origin'}).then(function(r){return r.json().then(function(j){j._status=r.status;return j})})}
function b64u(buf){return btoa(String.fromCharCode.apply(null,new Uint8Array(buf))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}
function equipoProbable(){var u=navigator.userAgent;var d=/iPad|Macintosh/.test(u)&&navigator.maxTouchPoints>1?'iPad':/iPhone/.test(u)?'iPhone':/Android/.test(u)?'Android':/Mac/.test(u)?'Mac':/Windows/.test(u)?'Windows':'Equipo';var n=/CriOS|Chrome/.test(u)?'Chrome':/FxiOS|Firefox/.test(u)?'Firefox':/Edg/.test(u)?'Edge':/Safari/.test(u)?'Safari':'';return d+(n?' · '+n:'')}
function pintar(h){caja.innerHTML=h}
function espera(t){pintar('<div class="estado"><div class="spin"></div><p>'+esc(t)+'</p></div>')}

// Datos traídos desde la dirección anterior (se guardan en este navegador).
function migracion(){
  var m=location.hash.match(/migrar=([a-f0-9]+)/);
  var v=volver.match(/migrar=([a-f0-9]+)/);
  var id=(m&&m[1])||(v&&v[1]);
  if(!id)return Promise.resolve(null);
  return fetch('/_acceso/migrar/'+id,{method:'POST'}).then(function(r){return r.ok?r.json():null}).then(function(d){
    if(d){Object.keys(d).forEach(function(k){try{localStorage.setItem(k,d[k])}catch(e){}})}
    volver=volver.replace(/[#&]?migrar=[a-f0-9]+/,'');
    return d;
  }).catch(function(){return null});
}
function tokenGitHub(){try{var t=localStorage.getItem('ncp.tokenGitHub');return t?JSON.parse(t):''}catch(e){return ''}}

function entrar(eq){
  return post('reto').then(function(r){
    return crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},eq.llaves.privateKey,new TextEncoder().encode(r.reto)).then(function(f){
      return post('entrar',{id:eq.id,reto:r.reto,firma:b64u(f)});
    });
  });
}

function formulario(err){
  pintar('<p><b style="color:var(--texto)">Solicitar acceso</b><br>Esta aplicación es privada. Escribe tus datos; el administrador recibirá tu solicitud y podrá autorizar <b>este equipo y este navegador</b>.</p>'
   +(err?'<p class="mal">'+esc(err)+'</p>':'')
   +'<form id="f"><label for="n">Tu nombre</label><input id="n" required maxlength="80" autocomplete="name">'
   +'<label for="r">Relación o motivo</label><textarea id="r" maxlength="200" placeholder="Ej.: hermana de Hernando, para consultar el Reglamento"></textarea>'
   +'<label for="e">Este equipo</label><input id="e" maxlength="80" value="'+esc(equipoProbable())+'">'
   +'<button id="b">Enviar solicitud</button></form>'
   +'<p style="margin:16px 0 0;text-align:center;font-size:14px"><a href="#" id="adm">¿Eres el administrador?</a></p>');
  document.getElementById('f').onsubmit=function(ev){ev.preventDefault();solicitar({nombre:document.getElementById('n').value,nota:document.getElementById('r').value,equipo:document.getElementById('e').value})};
  document.getElementById('adm').onclick=function(ev){ev.preventDefault();formularioAdmin()};
}

function formularioAdmin(err){
  pintar('<p><b style="color:var(--texto)">Entrar como administrador</b><br>Escribe tu <b>código de recuperación</b> (XXXX-XXXX-XXXX-XXXX) o pega tu permiso de GitHub. Este equipo quedará autorizado como administrador.</p>'
   +(err?'<p class="mal">'+esc(err)+'</p>':'')
   +'<form id="fa"><label for="t">Código de recuperación o permiso de GitHub</label><input id="t" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required>'
   +'<button>Entrar</button></form><p style="margin:16px 0 0;text-align:center;font-size:14px"><a href="#" id="vol">Volver</a></p>');
  document.getElementById('vol').onclick=function(ev){ev.preventDefault();formulario()};
  document.getElementById('fa').onsubmit=function(ev){ev.preventDefault();var t=document.getElementById('t').value.trim();
    var esCodigo=/^[A-Za-z0-9]{4}(-?[A-Za-z0-9]{4}){3}$/.test(t);
    if(!esCodigo){try{localStorage.setItem('ncp.tokenGitHub',JSON.stringify(t))}catch(e){}}
    espera('Comprobando…');
    leer().then(function(eq){return eq||crearLlave()}).then(function(eq){
      var datos={jwk:eq.jwk,nombre:'Administrador',equipo:equipoProbable()};
      if(esCodigo)datos.recuperacion=t;else datos.github=t;
      return post('solicitar',datos).then(function(r){
        if(r.error){formularioAdmin(r.error);return}
        if(r.estado==='revocado'){seguir(eq,'revocado');return}
        if(!r.admin){try{if(!esCodigo)localStorage.removeItem('ncp.tokenGitHub')}catch(e){}formularioAdmin(esCodigo?'El código de recuperación no es correcto.':'Ese permiso no es válido o no puede escribir en el repositorio.');return}
        eq.id=r.id;return escribir(eq).then(function(){seguir(eq,'autorizado')});
      });
    }).catch(function(e){formularioAdmin(e.message)});
  };
}

function crearLlave(){
  return crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']).then(function(ll){
    return crypto.subtle.exportKey('jwk',ll.publicKey).then(function(jwk){return {llaves:ll,jwk:{kty:jwk.kty,crv:jwk.crv,x:jwk.x,y:jwk.y}}});
  });
}

function solicitar(datos){
  espera('Enviando solicitud…');
  leer().then(function(eq){return eq||crearLlave()}).then(function(eq){
    return post('solicitar',{jwk:eq.jwk,nombre:datos.nombre,nota:datos.nota,equipo:datos.equipo,github:datos.github||''}).then(function(r){
      if(r.error){formulario(r.error);return}
      eq.id=r.id;return escribir(eq).then(function(){seguir(eq,r.estado)});
    });
  }).catch(function(e){formulario('No se pudo enviar: '+e.message)});
}

var sondeo;
function seguir(eq,estado){
  clearTimeout(sondeo);
  if(estado==='autorizado'){
    espera('Entrando…');
    entrar(eq).then(function(r){
      if(r.estado==='autorizado'){location.replace(volver)}
      else seguir(eq,r.estado||'error');
    }).catch(function(){pintar('<div class="estado"><b class="mal">Sin conexión</b><p>Vuelve a intentarlo cuando tengas internet.</p><button onclick="location.reload()">Reintentar</button></div>')});
  }else if(estado==='pendiente'){
    pintar('<div class="estado"><div class="spin"></div><b>Solicitud enviada</b><p>Espera a que el administrador autorice este equipo. Esta página se abrirá sola cuando lo haga; también puedes cerrarla y volver luego.</p></div>');
    sondeo=setTimeout(function(){entrar(eq).then(function(r){seguir(eq,r.estado||'pendiente')}).catch(function(){seguir(eq,'pendiente')})},20000);
  }else if(estado==='rechazado'||estado==='revocado'){
    if(estado==='revocado'){try{Object.keys(localStorage).filter(function(k){return k.indexOf('ncp.')===0}).forEach(function(k){localStorage.removeItem(k)})}catch(e){}try{indexedDB.deleteDatabase('normativa-cp')}catch(e){}try{caches.keys().then(function(ks){ks.forEach(function(k){caches.delete(k)})})}catch(e){}}
    pintar('<div class="estado"><b class="mal">'+(estado==='rechazado'?'Solicitud no autorizada':'Acceso retirado')+'</b><p>El administrador '+(estado==='rechazado'?'no autorizó':'retiró el acceso de')+' este equipo. Si crees que es un error, comunícate con él.</p></div>');
  }else{
    formulario();
  }
}

function iniciar(){
  if(!window.crypto||!crypto.subtle||!window.indexedDB){pintar('<div class="estado"><b class="mal">Navegador no compatible</b><p>Abre este enlace en Safari o Chrome actualizado.</p></div>');return}
  migracion().then(function(){return Promise.all([leer().catch(function(){return null}),fetch('/_acceso/estado',{cache:'no-store'}).then(function(r){return r.json()})])}).then(function(res){
    var eq=res[0],est=res[1];
    if(est.estado==='autorizado'){location.replace(volver);return}
    var gh=tokenGitHub();
    if(gh){
      espera('Comprobando permiso de administrador…');
      (eq?Promise.resolve(eq):crearLlave()).then(function(e2){
        return post('solicitar',{jwk:e2.jwk,nombre:'Administrador',equipo:equipoProbable(),github:gh}).then(function(r){
          e2.id=r.id;return escribir(e2).then(function(){
            if(r.admin){seguir(e2,'autorizado');return}
            if(eq&&eq.id){entrar(eq).then(function(x){seguir(eq,x.estado||'desconocido')}).catch(function(){formulario()});return}
            formularioAdmin('Tu permiso de GitHub guardado en este equipo ya no es válido. Pega uno vigente.');
          });
        });
      }).catch(function(){formulario()});
      return;
    }
    if(eq&&eq.id){espera('Comprobando autorización…');entrar(eq).then(function(r){seguir(eq,r.estado||(r._status===403?'desconocido':'pendiente'))}).catch(function(){seguir(eq,'pendiente')});return}
    formulario();
  }).catch(function(e){formulario()});
}
iniciar();
})();
</script></body></html>`;
