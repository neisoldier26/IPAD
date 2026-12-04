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
        set: async o => { await tx(col, 'readwrite', s => s.put(o, id)); emitir(col); },
        delete: async () => { await tx(col, 'readwrite', s => s.delete(id)); emitir(col); },
      }),
      onSnapshot: (cb, onErr) => { (oyentes[col] = oyentes[col] || []).push(cb); emitir(col).catch(e => onErr && onErr(e)); return () => { oyentes[col] = oyentes[col].filter(f => f !== cb); }; },
    }),
  };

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
    delete: async id => { await tx('blobs', 'readwrite', s => s.delete(id)); if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } },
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

  /* ---------- Interfaz pública ---------- */
  window.SALUD_LOCAL = {
    activo: true,
    url: id => urls.get(id) || '',
    tieneClave: () => !!clave(),
    guardarClave: k => { try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (e) { } },
    persistir: () => (navigator.storage && navigator.storage.persist ? navigator.storage.persist().catch(() => false) : Promise.resolve(false)),
    use: async nombre => {
      if (nombre === 'db') { await abrir(); await migrar(); await cargarBlobs(); return db; }
      if (nombre === 'assets') { await abrir(); return assets; }
      if (nombre === 'downloads') return downloads;
      if (nombre === 'sample') return sample;
      throw err('unknown_capability');
    },
  };
})();
