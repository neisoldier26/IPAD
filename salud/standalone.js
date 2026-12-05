/* Salud Familiar: modo independiente (GitHub Pages u otro sitio web).
   Dentro de Claude, la página usa window.claude (nube privada, archivos y asesor integrado).
   Fuera de Claude, este archivo ofrece la misma interfaz con:
   - IndexedDB del navegador para perfiles, registros y documentos (quedan solo en este dispositivo),
   - el SDK oficial de Anthropic con la clave de API del usuario para el asesor IA,
   - descargas directas del navegador. */
(function () {
  'use strict';
  const DBN = 'salud-familiar', COLS = ['perfiles', 'registros', 'chats', 'informes'], KEY = 'salud.claveApi';
  const MODELO = 'claude-opus-5-5';
  let dbP = null;
  const abrir = () => dbP || (dbP = new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => { const d = r.result; [...COLS, 'blobs'].forEach(c => { if (!d.objectStoreNames.contains(c)) d.createObjectStore(c); }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (st, modo, fn) => { const d = await abrir(); return new Promise((res, rej) => { const t = d.transaction(st, modo), s = t.objectStore(st); let out; const q = fn(s); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort')); }); };
  const todos = async st => { const d = await abrir(); return new Promise((res, rej) => { const out = [], q = d.transaction(st).objectStore(st).openCursor(); q.onsuccess = () => { const c = q.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; q.onerror = () => rej(q.error); }); };
  const err = (code, msg) => Object.assign(new Error(msg || code), { code });

  /* ---------- Base de datos local con la forma de la nube ---------- */
  const oyentes = {};
  const emitir = async col => { const filas = await todos(col); const snap = { docs: filas.map(([k, v]) => ({ id: String(k), data: () => v })), metadata: { fromCache: false } }; (oyentes[col] || []).forEach(f => { try { f(snap); } catch (e) { console.error(e); } }); };
  async function migrar() {
    try {
      if (localStorage.getItem('salud.migrado')) return;
      const vieja = JSON.parse(localStorage.getItem('salud-familiar-v1') || 'null');
      if (vieja) for (const c of COLS) for (const o of (vieja[c] || [])) if (o && o.id) await tx(c, 'readwrite', s => s.put(o, o.id));
      localStorage.setItem('salud.migrado', '1');
    } catch (e) { }
  }
  const db = {
    collection: col => ({
      doc: id => ({
        set: async o => { await tx(col, 'readwrite', s => s.put(o, id)); emitir(col); drive.cambio(); },
        delete: async () => { await tx(col, 'readwrite', s => s.delete(id)); lapida(col, id); emitir(col); drive.cambio(); },
      }),
      onSnapshot: (cb, onErr) => { (oyentes[col] = oyentes[col] || []).push(cb); emitir(col).catch(e => onErr && onErr(e)); return () => { oyentes[col] = oyentes[col].filter(f => f !== cb); }; },
    }),
  };

  const LAP = 'salud.borrados';
  const lapidas = () => { try { return JSON.parse(localStorage.getItem(LAP) || '{}'); } catch (e) { return {}; } };
  const lapida = (col, id) => { const l = lapidas(); l[col + '/' + id] = Date.now(); try { localStorage.setItem(LAP, JSON.stringify(l)); } catch (e) { } };

  /* ---------- Archivos (documentos y fotos) ---------- */
  const urls = new Map();
  const cargarBlobs = async () => { for (const [k, v] of await todos('blobs')) if (v && v.blob && !urls.has(k)) urls.set(k, URL.createObjectURL(v.blob)); };
  const assets = {
    upload: async f => {
      const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const blob = f.slice(0, f.size, f.type);
      await tx('blobs', 'readwrite', s => s.put({ blob, type: f.type, size: f.size, name: f.name || '' }, id));
      urls.set(id, URL.createObjectURL(blob));
      return { id, url: urls.get(id), contentType: f.type, sizeBytes: f.size };
    },
    delete: async id => { lapida('blobs', id); await tx('blobs', 'readwrite', s => s.delete(id)); if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } },
  };

  /* ---------- Descargas ---------- */
  const downloads = {
    save: async ({ filename, data, mimeType }) => {
      const tipo = mimeType || (/\.html?$/i.test(filename) ? 'text/html' : /\.json$/i.test(filename) ? 'application/json' : 'application/octet-stream');
      const b = data instanceof Blob ? data : new Blob([data], { type: tipo + ';charset=utf-8' });
      const u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = filename; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    },
  };

  /* ---------- Asesor IA con la clave de API del usuario ---------- */
  let sdkP = null;
  const cargarSdk = () => window.AnthropicSDK ? Promise.resolve() : sdkP || (sdkP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/anthropic-sdk.min.js'; s.onload = res; s.onerror = () => { sdkP = null; rej(err('network', 'No se pudo cargar el SDK')); }; document.head.appendChild(s); }));
  const clave = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  async function cliente() {
    const k = clave(); if (!k) throw err('no_key');
    await cargarSdk();
    return new window.AnthropicSDK.default({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 2 });
  }
  const MEDIOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  async function prepararImagen(blob) {
    // Reduce fotos grandes (y convierte formatos como HEIC cuando el navegador los puede abrir) a JPEG de hasta 1600 px.
    if (MEDIOS.includes(blob.type) && blob.size < 3.5e6) return { type: 'image', source: { type: 'base64', media_type: blob.type, data: await b64(blob) } };
    let bmp; try { bmp = await createImageBitmap(blob); } catch (e) { throw err('image_rejected'); }
    const sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const j = await new Promise(r => cv.toBlob(r, 'image/jpeg', .88));
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(j) } };
  }
  const SISTEMA = 'Eres el asesor médico pediátrico de la aplicación Salud Familiar, usada por una familia en Ecuador. Respondes en español, con rigor clínico y lenguaje claro para los padres. Basa tus respuestas en guías vigentes (OMS, CDC, AAP, NICE, ESPGHAN, Ministerio de Salud Pública del Ecuador) y en fichas técnicas de medicamentos. Cuando una recomendación dependa de información actual (esquemas de vacunación, alertas de seguridad de medicamentos, guías recientes), usa la búsqueda web en fuentes oficiales y cita la fuente. Indica siempre las señales de alarma que requieren atención inmediata. No sustituyes la valoración del pediatra.';
  const mapear = e => {
    if (!e) return err('unknown');
    if (e.code) return e;
    const S = window.AnthropicSDK || {};
    if (e.name === 'APIUserAbortError' || e.name === 'AbortError' || (S.APIUserAbortError && e instanceof S.APIUserAbortError)) return err('cancelled');
    const st = e.status;
    if (st === 401 || st === 403) return err('bad_key');
    if (st === 429) return err('rate_limited');
    if (st === 413) return err('prompt_too_large');
    if (st === 400 && /too long|too large|exceed/i.test(e.message || '')) return err('prompt_too_large');
    if (st === 400 && /image/i.test(e.message || '')) return err('image_rejected');
    if (st === 529 || st >= 500) return err('overloaded');
    if (!st) return err('network', e.message);
    return err('api_error', e.message);
  };
  async function llamar(input, op = {}, json = false) {
    const api = await cliente();
    const imgs = [];
    for (const b of (op.images || []).slice(0, 5)) imgs.push(await prepararImagen(b));
    let mensajes = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ role: m.role, content: m.content }));
    if (imgs.length) { const u = mensajes[mensajes.length - 1]; u.content = [...imgs, { type: 'text', text: String(u.content) }]; }
    const web = !json && op.web !== false;
    let texto = '', truncated = false;
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const params = {
        model: MODELO,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: json ? 'medium' : 'high' },
        system: SISTEMA + (json ? ' En esta tarea responde únicamente con el objeto JSON pedido, sin texto adicional ni bloques de código.' : ''),
        messages: mensajes,
      };
      if (web) params.tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }];
      const stream = api.beta.messages.stream(params, { signal: op.signal });
      stream.on('text', d => { texto += d; op.onText && op.onText({ text: texto }); });
      let msg;
      try { msg = await stream.finalMessage(); } catch (e) { const m = mapear(e); m.text = texto; throw m; }
      if (msg.stop_reason === 'refusal') { const m = err('refused'); m.text = texto; throw m; }
      if (msg.stop_reason === 'max_tokens') { truncated = true; break; }
      if (msg.stop_reason !== 'pause_turn') break;
      mensajes = [...mensajes, { role: 'assistant', content: msg.content }];
    }
    return { text: texto, truncated };
  }
  const sample = (input, op) => llamar(input, op, false);
  sample.json = async (input, op = {}) => {
    const r = await llamar(input, op, true);
    const t = r.text.replace(/```(?:json)?/g, ''), i = t.indexOf('{'), j = t.lastIndexOf('}');
    try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { throw err('invalid_json'); }
  };
  sample.limits = async () => ({ images: { maxCount: 5, mediaTypes: MEDIOS } });

  /* ---------- Sincronización con Google Drive ----------
     Carpeta visible «Salud Familiar» en el Drive del usuario: un archivo JSON con todos los
     registros y un archivo por documento. Permiso drive.file: la app solo ve lo que ella creó.
     Cada dispositivo descarga, combina (gana la versión más reciente de cada elemento, y los
     borrados se respetan) y vuelve a subir. */
  const GCID = 'salud.googleCliente', GCON = 'salud.drive', API = 'https://www.googleapis.com';
  const drive = (() => {
    let token = null, vence = 0, carpeta = null, timer = null, ocupado = null, pend = false;
    const est = { estado: 'off', ultima: +localStorage.getItem('salud.driveUltima') || 0, error: '' };
    const avisos = [];
    const avisar = () => avisos.forEach(f => { try { f(est); } catch (e) { } });
    const poner = (k, v) => { Object.assign(est, k, v); avisar(); };
    const cid = () => (window.SALUD_GOOGLE_CLIENT_ID || localStorage.getItem(GCID) || '').trim();
    const vivo = () => token && Date.now() < vence - 60000;
    let gisP = null;
    const gis = () => (window.google && google.accounts && google.accounts.oauth2) ? Promise.resolve() : gisP || (gisP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = res; sc.onerror = () => { gisP = null; rej(err('network')); }; document.head.appendChild(sc); }));
    async function pedirToken(interactivo) {
      await gis();
      return new Promise((res, rej) => {
        const c = google.accounts.oauth2.initTokenClient({
          client_id: cid(), scope: 'https://www.googleapis.com/auth/drive.file',
          callback: r => { if (r.error) return rej(err('google', r.error_description || r.error)); token = r.access_token; vence = Date.now() + (+r.expires_in || 3600) * 1000; res(); },
          error_callback: e => rej(err('google', (e && (e.message || e.type)) || 'cancelado')),
        });
        c.requestAccessToken({ prompt: interactivo ? '' : 'none' });
      });
    }
    const g = async (url, op = {}) => {
      const r = await fetch(url.startsWith('http') ? url : API + url, { ...op, headers: { Authorization: 'Bearer ' + token, ...(op.headers || {}) } });
      if (r.status === 401) { token = null; throw err('google_expirado'); }
      if (!r.ok) throw err('google', 'Drive respondió ' + r.status);
      return r;
    };
    const q = s => encodeURIComponent(s);
    async function buscar(consulta, campos = 'files(id,name,appProperties,modifiedTime)') { const out = []; let pt = ''; do { const r = await (await g(`/drive/v3/files?q=${q(consulta)}&fields=nextPageToken,${campos}&pageSize=1000&spaces=drive${pt ? '&pageToken=' + pt : ''}`)).json(); out.push(...(r.files || [])); pt = r.nextPageToken; } while (pt); return out; }
    async function obtenerCarpeta() {
      if (carpeta) return carpeta;
      const f = await buscar(`name='Salud Familiar' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      if (f.length) return carpeta = f[0].id;
      const r = await (await g('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Salud Familiar', mimeType: 'application/vnd.google-apps.folder' }) })).json();
      return carpeta = r.id;
    }
    async function subir(meta, blob, id) {
      const fd = new FormData();
      fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
      fd.append('file', blob);
      const url = id ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id` : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
      return (await g(url, { method: id ? 'PATCH' : 'POST', body: fd })).json();
    }
    async function ciclo() {
      const dir = await obtenerCarpeta();
      const archivos = await buscar(`'${dir}' in parents and trashed=false`);
      const datosF = archivos.find(f => f.name === 'salud-familiar-datos.json');
      let remoto = { lapidas: {} };
      if (datosF) { try { remoto = await (await g(`/drive/v3/files/${datosF.id}?alt=media`)).json(); } catch (e) { if (e.code === 'google_expirado') throw e; } }
      // Lápidas combinadas: el borrado más reciente gana sobre versiones anteriores.
      const lap = { ...(remoto.lapidas || {}) }; for (const [k, t] of Object.entries(lapidas())) lap[k] = Math.max(lap[k] || 0, t);
      try { localStorage.setItem(LAP, JSON.stringify(lap)); } catch (e) { }
      const salida = { app: 'salud-familiar', version: 1, actualizado: new Date().toISOString(), lapidas: lap };
      for (const c of COLS) {
        const loc = new Map((await todos(c)).map(([k, v]) => [String(k), v]));
        const mapa = new Map(loc);
        for (const o of (remoto[c] || [])) { if (!o || !o.id) continue; const l = mapa.get(o.id); if (!l || (+o.mod || 0) > (+l.mod || 0)) mapa.set(o.id, o); }
        for (const [id, o] of [...mapa]) { const t = lap[c + '/' + id]; if (t && t >= (+o.mod || 0)) mapa.delete(id); }
        const cambios = [...mapa].filter(([id, o]) => loc.get(id) !== o), borrar = [...loc.keys()].filter(id => !mapa.has(id));
        if (cambios.length || borrar.length) { await tx(c, 'readwrite', s => { cambios.forEach(([id, o]) => s.put(o, id)); borrar.forEach(id => s.delete(id)); }); emitir(c); }
        salida[c] = [...mapa.values()];
      }
      // Documentos: subir los que faltan en Drive, bajar los que faltan aquí, borrar los eliminados.
      const enDrive = new Map(archivos.filter(f => f.appProperties && f.appProperties.asset).map(f => [f.appProperties.asset, f.id]));
      const usados = new Set(salida.registros.flatMap(r => [r.asset]).concat(salida.perfiles.map(p => p.foto)).filter(Boolean));
      const locales = new Map(await todos('blobs'));
      for (const [aid, fid] of enDrive) if (lap['blobs/' + aid]) { await g(`/drive/v3/files/${fid}`, { method: 'DELETE' }).catch(() => { }); enDrive.delete(aid); }
      for (const [aid, v] of locales) {
        if (lap['blobs/' + aid]) { await tx('blobs', 'readwrite', s => s.delete(aid)); continue; }
        if (!enDrive.has(aid) && v && v.blob) { poner({ estado: 'sync', detalle: 'Subiendo documentos…' }); await subir({ name: (v.name || aid), parents: [dir], appProperties: { asset: aid } }, v.blob); }
      }
      for (const aid of usados) if (!locales.has(aid) && enDrive.has(aid)) {
        poner({ estado: 'sync', detalle: 'Descargando documentos…' });
        const b = await (await g(`/drive/v3/files/${enDrive.get(aid)}?alt=media`)).blob();
        await tx('blobs', 'readwrite', s => s.put({ blob: b, type: b.type, size: b.size, name: '' }, aid));
        urls.set(aid, URL.createObjectURL(b));
      }
      const cuerpo = new Blob([JSON.stringify(salida)], { type: 'application/json' });
      await subir(datosF ? {} : { name: 'salud-familiar-datos.json', parents: [dir], mimeType: 'application/json' }, cuerpo, datosF && datosF.id);
      COLS.forEach(c => emitir(c));
    }
    async function sincronizar(interactivo) {
      if (!cid()) { poner({ estado: 'sin_id' }); return; }
      if (ocupado) { pend = true; return ocupado; }
      ocupado = (async () => {
        try {
          if (!vivo()) { if (!interactivo) { poner({ estado: 'tocar' }); return; } await pedirToken(true); }
          localStorage.setItem(GCON, '1');
          poner({ estado: 'sync', detalle: 'Sincronizando…', error: '' });
          await ciclo();
          est.ultima = Date.now(); localStorage.setItem('salud.driveUltima', String(est.ultima));
          poner({ estado: 'ok', detalle: '' });
        } catch (e) {
          if (e.code === 'google_expirado') poner({ estado: 'tocar' });
          else poner({ estado: 'error', error: e.message || 'Error de conexión' });
        } finally { ocupado = null; if (pend) { pend = false; setTimeout(() => sincronizar(false), 500); } }
      })();
      return ocupado;
    }
    return {
      est, cid, vivo,
      guardarId: v => { localStorage.setItem(GCID, (v || '').trim()); },
      conectado: () => !!localStorage.getItem(GCON),
      al: f => avisos.push(f),
      sincronizar,
      desconectar: () => { try { if (token && window.google) google.accounts.oauth2.revoke(token, () => { }); } catch (e) { } token = null; carpeta = null; localStorage.removeItem(GCON); poner({ estado: 'off' }); },
      precargar: () => cid() ? gis().catch(() => { }) : Promise.resolve(),
      iniciar: () => { if (cid()) gis().catch(() => { }); if (localStorage.getItem(GCON) && cid()) poner({ estado: 'tocar' }); const traer = () => { if (vivo() && localStorage.getItem(GCON)) sincronizar(false); }; window.addEventListener('focus', traer); document.addEventListener('visibilitychange', () => { if (!document.hidden) traer(); }); setInterval(() => { if (!document.hidden) traer(); }, 90000); },
      cambio: () => { if (!localStorage.getItem(GCON)) return; clearTimeout(timer); timer = setTimeout(() => sincronizar(false), 2500); },
    };
  })();

  /* ---------- Interfaz pública ---------- */
  window.SALUD_LOCAL = {
    activo: true,
    drive,
    url: id => urls.get(id) || '',
    tieneClave: () => !!clave(),
    guardarClave: k => { try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (e) { } },
    persistir: () => (navigator.storage && navigator.storage.persist ? navigator.storage.persist().catch(() => false) : Promise.resolve(false)),
    use: async nombre => {
      if (nombre === 'db') { await abrir(); await migrar(); await cargarBlobs(); drive.iniciar(); return db; }
      if (nombre === 'assets') { await abrir(); return assets; }
      if (nombre === 'downloads') return downloads;
      if (nombre === 'sample') return sample;
      throw err('unknown_capability');
    },
  };
})();
