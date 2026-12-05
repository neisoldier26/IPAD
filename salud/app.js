/* Salud Familiar — aplicación. Datos: base privada del artefacto (db) o, fuera de Claude, este navegador. */
{
const E = window.ENG, R = window.REFS;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fF = s => { const d = E.parse(s); return d ? d.getDate() + ' ' + MESES[d.getMonth()] + ' ' + d.getFullYear() : '—'; };
const fN = (v, d = 1) => v == null || v === '' || isNaN(v) ? '—' : (+v).toLocaleString('es', { maximumFractionDigits: d });
const COLORES = ['#257de0', '#f47230', '#00a888', '#e0568f', '#6a4ce2', '#0a8a2a', '#c98a00', '#dc3c3d'];
const LV = { urg: ['Urgente', '!'], att: ['Atención', '!'], info: ['Seguimiento', 'i'], ok: ['Bien', '✓'] };
const IC = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', pill: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  ai: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', send: '<path d="M4 12 20 4l-6 16-3-7z"/>', scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10"/>'
};
const ic = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

/* ================= Estado y almacenamiento ================= */
const ST = { perfiles: [], registros: [], chats: [], informes: [], modo: 'cargando', db: null, assets: null, sample: null, dl: null, img: false, imgMax: 1, lento: false, stream: {}, ctl: {} };
const V = { pid: null, tab: 'resumen', ind: 'wfa', lvl: 'todas', docCat: 'Todos' };
const LKEY = 'salud-familiar-v1';
const SL = () => ST.disp ? window.SALUD_LOCAL : null;
const burl = id => SL() ? SL().url(id) : '/_blob/' + encodeURIComponent(id);
const cargarLocal = () => { try { const d = JSON.parse(localStorage.getItem(LKEY) || '{}'); ['perfiles', 'registros', 'chats', 'informes'].forEach(k => ST[k] = Array.isArray(d[k]) ? d[k] : []); } catch (e) { } };
const guardarLocal = () => { try { localStorage.setItem(LKEY, JSON.stringify({ perfiles: ST.perfiles, registros: ST.registros, chats: ST.chats, informes: ST.informes })); } catch (e) { toast('No se pudo guardar en este navegador.'); } };
const colas = {};
const errTxt = e => ({ quota_exceeded: 'Se alcanzó el límite de almacenamiento: elimine documentos o registros antiguos.', invalid_argument: 'No tiene permiso para modificar estos datos o el registro es demasiado grande.', revoked: 'Se retiró el acceso a los datos.', resource_exhausted: 'Demasiadas operaciones seguidas; espere un momento.' }[e && e.code] || 'No se pudo guardar. Intente de nuevo.');
async function guardar(col, obj) {
  obj.mod = Date.now();
  const limpio = JSON.parse(JSON.stringify(obj));
  if (ST.modo === 'nube') {
    const k = col + '/' + obj.id;
    colas[k] = (colas[k] || Promise.resolve()).then(() => ST.db.collection(col).doc(obj.id).set(limpio)).catch(e => { toast(errTxt(e)); throw e; });
    return colas[k];
  }
  const arr = ST[col], i = arr.findIndex(x => x.id === obj.id);
  if (i >= 0) arr[i] = limpio; else arr.push(limpio);
  guardarLocal(); render();
}
async function borrar(col, id) {
  if (ST.modo === 'nube') { try { await ST.db.collection(col).doc(id).delete(); } catch (e) { toast(errTxt(e)); } return; }
  ST[col] = ST[col].filter(x => x.id !== id); guardarLocal(); render();
}
function suscribir() {
  const cargado = {}, t = setTimeout(() => { ST.lento = true; render(); }, 10000);
  ['perfiles', 'registros', 'chats', 'informes'].forEach(col => {
    ST.db.collection(col).onSnapshot(s => {
      ST[col] = s.docs.map(d => ({ ...d.data(), id: d.id }));
      cargado[col] = true;
      if (!s.metadata.fromCache) { clearTimeout(t); ST.lento = false; }
      if (cargado.perfiles && cargado.registros && ST.modo === 'cargando') ST.modo = 'nube';
      render();
    }, e => { clearTimeout(t); cargado[col] = true; if (col === 'perfiles' || col === 'registros') { ST.err = errTxt(e); if (ST.modo === 'cargando') ST.modo = 'nube'; } render(); });
  });
}
async function iniciar() {
  let C = window.claude;
  if (!(C && typeof C.use === 'function') && window.SALUD_LOCAL) { C = window.SALUD_LOCAL; ST.disp = true; C.persistir(); C.drive.al(() => render()); }
  let db = null;
  if (C && typeof C.use === 'function') { try { db = await C.use('db'); } catch (e) { db = null; } }
  if (db) { ST.db = db; suscribir(); } else { ST.modo = 'local'; cargarLocal(); render(); }
  if (C && typeof C.use === 'function') {
    C.use('assets').then(a => { ST.assets = a; render(); }).catch(() => { });
    C.use('downloads').then(d => { ST.dl = d; render(); }).catch(() => { });
    C.use('sample').then(async s => { ST.sample = s; if (s) { try { const l = await s.limits(); ST.img = !!l.images; ST.imgMax = (l.images && l.images.maxCount) || 1; ST.imgTipos = (l.images && l.images.mediaTypes) || []; } catch (e) { } } render(); }).catch(() => { });
  }
}
const recsDe = pid => ST.registros.filter(r => r.pid === pid);
const perfil = pid => ST.perfiles.find(p => p.id === pid);
const perfilesOrd = () => [...ST.perfiles].sort((a, b) => (a.nacimiento || '') < (b.nacimiento || '') ? -1 : 1);

/* ================= Interfaz general ================= */
let tT;
const toast = (m, ms) => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(tT); tT = setTimeout(() => t.style.display = 'none', ms || 3600); };
let modalCierre = null;
function abrirModal(html, onClose) { $('#dlg').innerHTML = html; $('#modal').classList.add('on'); modalCierre = onClose || null; setTimeout(() => { const tactil = matchMedia('(pointer:coarse)').matches; const f = tactil ? $('#dlg [data-a=cerrar]') || $('#dlg button') : $('#dlg input:not([type=hidden]),#dlg select,#dlg textarea,#dlg button'); f && f.focus({ preventScroll: true }); }, 30); }
function cerrarModal() { $('#modal').classList.remove('on'); $('#dlg').innerHTML = ''; const c = modalCierre; modalCierre = null; c && c(); }
/* Fechas: el calendario nativo de iPhone/iPad pierde el día o cambia el año al elegir.
   Cada <input type=date|datetime-local> se acompaña de selectores Día / Mes / Año (y hora);
   el input original queda oculto y sigue guardando el valor (AAAA-MM-DD o AAAA-MM-DDTHH:MM). */
const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const VALOR = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
function mejorarFecha(inp) {
  if (inp.dataset.fx) return; inp.dataset.fx = '1';
  const conHora = inp.type === 'datetime-local', req = inp.required;
  const w = document.createElement('div'); w.className = 'fx' + (conHora ? ' fxh' : '');
  const sel = (cls, lab) => { const s = document.createElement('select'); s.className = cls; s.setAttribute('aria-label', lab); if (req) s.required = true; w.appendChild(s); return s; };
  const sd = sel('fx-d', 'Día'), sm = sel('fx-m', 'Mes'), sa = sel('fx-a', 'Año');
  let th = null; if (conHora) { th = document.createElement('input'); th.type = 'time'; th.className = 'fx-h'; th.setAttribute('aria-label', 'Hora'); if (req) th.required = true; w.appendChild(th); }
  if (inp.id) { sd.id = inp.id + '__d'; const lb = document.querySelector(`label[for="${inp.id}"]`); if (lb) lb.htmlFor = sd.id; }
  inp.required = false; inp.tabIndex = -1; inp.classList.add('fx-oculto'); inp.setAttribute('aria-hidden', 'true');
  inp.after(w);
  const y0 = new Date().getFullYear();
  sm.innerHTML = '<option value="">Mes</option>' + MESES_L.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}">${m}</option>`).join('');
  const anios = extra => { const ys = new Set(); for (let y = y0 + 3; y >= y0 - 30; y--) ys.add(y); if (extra) ys.add(+extra); sa.innerHTML = '<option value="">Año</option>' + [...ys].sort((a, b) => b - a).map(y => `<option value="${y}">${y}</option>`).join(''); };
  const dias = () => { const y = +sa.value || 2000, m = +sm.value || 1, n = new Date(y, m, 0).getDate(), v = sd.value; sd.innerHTML = '<option value="">Día</option>' + Array.from({ length: n }, (_, i) => `<option value="${String(i + 1).padStart(2, '0')}">${i + 1}</option>`).join(''); sd.value = v && +v > n ? String(n).padStart(2, '0') : v; };
  const pintar = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/); anios(m && m[1]); sa.value = m ? m[1] : ''; sm.value = m ? m[2] : ''; dias(); sd.value = m ? m[3] : ''; if (th) th.value = m && m[4] ? m[4] : ''; };
  const escribir = () => { dias(); const ok = sd.value && sm.value && sa.value; let v = ok ? `${sa.value}-${sm.value}-${sd.value}` : ''; if (ok && th) v += 'T' + (th.value || '00:00'); VALOR.set.call(inp, v); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  [sd, sm, sa].forEach(s => s.addEventListener('change', escribir)); if (th) th.addEventListener('change', escribir);
  // Si el código o una prueba cambia el valor del input, los selectores lo reflejan.
  Object.defineProperty(inp, 'value', { configurable: true, get() { return VALOR.get.call(this); }, set(v) { VALOR.set.call(this, v); pintar(v); } });
  inp.addEventListener('input', e => { if (e.target === inp && !w.contains(document.activeElement)) pintar(VALOR.get.call(inp)); });
  pintar(VALOR.get.call(inp));
}
const mejorarFechas = root => (root.querySelectorAll ? root.querySelectorAll('input[type=date]:not([data-fx]),input[type=datetime-local]:not([data-fx])') : []).forEach(mejorarFecha);
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches('input[type=date],input[type=datetime-local]')) mejorarFecha(n); else mejorarFechas(n); } }))).observe(document.body, { childList: true, subtree: true });
mejorarFechas(document);
document.addEventListener('input', e => { const el = e.target; if (!el.matches || !el.matches('input[inputmode=decimal]')) return; const v = el.value.replace(/,/g, '.').replace(/[^0-9.\-]/g, ''); if (v !== el.value) el.value = v; }, true);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').classList.contains('on')) cerrarModal(); });
const preguntar = (titulo, texto, ok = 'Confirmar', peligro = true) => new Promise(res => {
  abrirModal(`<header><h2>${esc(titulo)}</h2></header><p>${esc(texto)}</p><footer><button class="btn" data-r="0">Cancelar</button><button class="btn ${peligro ? 'danger' : 'p'}" data-r="1">${esc(ok)}</button></footer>`, () => res(false));
  $('#dlg').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { modalCierre = null; cerrarModal(); res(b.dataset.r === '1'); });
});
const avatar = (p, cls = '') => p.foto ? `<span class="av ${cls}" style="background-image:url('${esc(burl(p.foto))}')" aria-hidden="true"></span>` : `<span class="av ${cls}" style="background:${esc(p.color || COLORES[0])}" aria-hidden="true">${esc((p.nombre || '?').trim().charAt(0).toUpperCase())}</span>`;

let rf = 0, AL = {};
const render = () => { cancelAnimationFrame(rf); rf = requestAnimationFrame(dibujar); };
function dibujar() {
  AL = {}; ST.perfiles.forEach(p => { try { AL[p.id] = E.alertas(p, recsDe(p.id), ST.perfiles); } catch (e) { AL[p.id] = []; console.error(e); } });
  const act = document.activeElement, keepId = act && act.id && $('#main').contains(act) ? act.id : null, keepVal = keepId ? act.value : null, sel = keepId && act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
  const q = $('#q'), qv = q ? q.value : null;
  dibujarLateral();
  if (ST.modo === 'cargando') $('#main').innerHTML = `<div class="loading"><div><div class="spin"></div>Abriendo la historia clínica familiar…${ST.lento ? '<p class="note">La conexión está tardando más de lo normal. Los datos aparecerán en cuanto respondan.</p>' : ''}</div></div>`;
  else if (V.pid && perfil(V.pid)) dibujarPerfil(perfil(V.pid));
  else dibujarFamilia();
  if (qv != null && $('#q')) $('#q').value = qv;
  if (keepId) { const el = document.getElementById(keepId); if (el) { if (keepVal != null && el.value !== undefined && el.id !== 'q') el.value = keepVal; el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { } } }
}
function dibujarLateral() {
  const ps = perfilesOrd();
  const cuenta = p => { const a = AL[p.id] || []; const u = a.filter(x => x.lvl === 'urg').length, t = a.filter(x => x.lvl === 'att').length; return u ? `<span class="dot urg" title="${u} urgentes">${u}</span>` : t ? `<span class="dot att" title="${t} de atención">${t}</span>` : ''; };
  $('#nav').innerHTML = `<button class="nv mob" data-a="ajustes" aria-label="Ajustes, Google Drive y respaldos">${ic('menu', 20)}</button><a class="nv ${!V.pid ? 'on' : ''}" href="#familia">${ic('home', 20)}<span class="t">Familia<small>Panel general</small></span></a>
    <div class="lbl">Perfiles</div>
    ${ps.map(p => `<a class="nv ${V.pid === p.id ? 'on' : ''}" href="#${esc(p.id)}">${avatar(p)}<span class="t">${esc(p.nombre)}<small>${esc(E.edadTexto(E.edadMeses(p.nacimiento)))}${p.tea && p.tea.dx ? ' · TEA' : ''}</small></span>${cuenta(p)}</a>`).join('')}
    <button class="nv add" data-a="nuevo-perfil">${ic('plus', 20)}<span class="t">Nuevo perfil</span></button>`;
  $('#foot').innerHTML = `<div class="stat ${ST.modo === 'local' ? 'local' : ''}"><i></i><span>${ST.disp ? 'Datos guardados solo en este dispositivo (no se envían a ningún servidor). Exporte un respaldo con frecuencia.' : ST.modo === 'local' ? 'Modo local: los datos se guardan solo en este navegador. Abra la página en Claude para guardarlos en la nube privada.' : 'Datos privados guardados en la nube de este artefacto. Solo usted y los editores que invite pueden verlos.'}</span></div>
    ${ST.disp ? `<button data-a="drive">${ic('up', 16)} Google Drive · ${esc(estDrive())}</button>` : ''}${ST.disp ? `<button data-a="clave">${ic('ai', 16)} ${SL().tieneClave() ? 'Clave del asesor IA' : 'Activar asesor IA'}</button>` : ''}<button data-a="exportar">${ic('down', 16)} Exportar respaldo</button><button data-a="importar">${ic('up', 16)} Importar respaldo</button>`;
}

/* ================= Gráficos ================= */
const niceStep = r => { const p = Math.pow(10, Math.floor(Math.log10(r / 5))), m = r / 5 / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
const observadores = [];
function figura(el, dibuja) {
  if (!el) return;
  const pinta = () => { const W = el.clientWidth, H = el.clientHeight; if (W > 10) dibuja(W, H); };
  const ro = new ResizeObserver(pinta); ro.observe(el); observadores.push(ro); pinta();
}
const limpiarObs = () => { while (observadores.length) observadores.pop().disconnect(); };
function tip(el, x, y, html) { let t = el.querySelector('.tip'); if (!t) { t = document.createElement('div'); t.className = 'tip'; el.appendChild(t); } if (html == null) { t.style.display = 'none'; return; } t.innerHTML = html; t.style.display = 'block'; const w = t.offsetWidth, W = el.clientWidth; t.style.left = Math.max(w / 2, Math.min(W - w / 2, x)) + 'px'; t.style.top = y + 'px'; }
const IND = { wfa: ['Peso para la edad', 'kg', 'peso'], hfa: ['Talla para la edad', 'cm', 'talla'], bmi: ['IMC para la edad', 'kg/m²', 'imc'], hc: ['Perímetro cefálico', 'cm', 'pc'] };
const Z5 = [-1.881, -1.036, 0, 1.036, 1.881], P5 = ['P3', 'P15', 'P50', 'P85', 'P97'];
const edadEje = m => m < 24 ? Math.round(m) + ' m' : (Math.round(m / 12 * 10) / 10) + ' a';

function graficoCrec(el, p, ind) {
  const a = E.edadCrec(p), maxR = E.rangoInd(ind);
  const ms = E.mediciones(p, recsDe(p.id)).filter(x => x[ind] != null && x.m >= 0 && x.m <= maxR);
  const val = x => ind === 'bmi' ? x.imc : +x.r[IND[ind][2]];
  if (a == null) { el.innerHTML = '<div class="empty">Agregue la fecha de nacimiento.</div>'; return; }
  if (a > maxR + 1 && !ms.length) { el.innerHTML = `<div class="empty"><b>Fuera del rango del patrón</b>${ind === 'wfa' ? 'La OMS publica peso para la edad hasta los 10 años; a partir de entonces use el IMC para la edad.' : 'El perímetro cefálico se evalúa hasta los 5 años.'}</div>`; return; }
  const ages = ms.map(x => x.m);
  const ref = Math.min(Math.max(a, ...ages, 0), maxR);
  let lo = a < 60 ? 0 : Math.max(0, Math.min(ref, ...ages) - 18);
  let hi = Math.min(maxR, ref + (ref < 24 ? 3 : ref < 60 ? 6 : 12));
  if (hi - lo < 12) lo = Math.max(0, hi - 24);
  const cv = E.curva(ind, p.sexo, lo, hi, Z5);
  figura(el, (W, H) => {
    const pl = 44, pr = 46, pt = 12, pb = 30, w = W - pl - pr, h = H - pt - pb;
    const vals = ms.map(val);
    let y0 = Math.min(...cv.map(c => c[1]), ...vals), y1 = Math.max(...cv.map(c => c[5]), ...vals); const pad = (y1 - y0) * 0.04; y0 -= pad; y1 += pad;
    const X = m => pl + (m - lo) / (hi - lo) * w, Y = v => pt + h - (v - y0) / (y1 - y0) * h;
    const st = niceStep(y1 - y0); let g = '';
    for (let v = Math.ceil(y0 / st) * st; v <= y1; v += st) g += `<line x1="${pl}" x2="${pl + w}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--grid)"/><text x="${pl - 8}" y="${Y(v) + 4}" text-anchor="end" style="fill:var(--mut);font-size:12px">${fN(v, 1)}</text>`;
    const span = hi - lo, xs = span <= 30 ? 3 : span <= 60 ? 6 : span <= 120 ? 12 : 24, narrow = W < 520;
    for (let m = Math.ceil(lo / xs) * xs; m <= hi; m += xs * (narrow && span > 30 ? 2 : 1)) g += `<line x1="${X(m)}" x2="${X(m)}" y1="${pt}" y2="${pt + h}" style="stroke:var(--grid)"/><text x="${X(m)}" y="${pt + h + 19}" text-anchor="middle" style="fill:var(--mut);font-size:12px">${edadEje(m)}</text>`;
    const path = k => cv.map((c, i) => (i ? 'L' : 'M') + X(c[0]).toFixed(1) + ' ' + Y(c[k]).toFixed(1)).join('');
    const banda = (a1, b1, op) => `<path d="${path(b1)}${cv.slice().reverse().map(c => 'L' + X(c[0]).toFixed(1) + ' ' + Y(c[a1]).toFixed(1)).join('')}Z" style="fill:var(--pri);opacity:${op}"/>`;
    let s = g + banda(1, 5, .09) + banda(2, 4, .14);
    s += `<path d="${path(1)}" style="fill:none;stroke:var(--pri);stroke-width:1;opacity:.5"/><path d="${path(5)}" style="fill:none;stroke:var(--pri);stroke-width:1;opacity:.5"/><path d="${path(3)}" style="fill:none;stroke:var(--pri);stroke-width:1.6"/>`;
    const last = cv[cv.length - 1]; let ly = -99;
    [5, 4, 3, 2, 1].forEach(k => { const yy = Y(last[k]); if (Math.abs(yy - ly) >= 14 || k === 3) { s += `<text x="${pl + w + 6}" y="${yy + 4}" style="fill:var(--mut);font-size:12px">${P5[k - 1]}</text>`; ly = yy; } });
    if (a >= lo && a <= hi) s += `<line x1="${X(a)}" x2="${X(a)}" y1="${pt}" y2="${pt + h}" style="stroke:var(--mut);stroke-dasharray:3 4"/><text x="${X(a) + 4}" y="${pt + 12}" style="fill:var(--mut);font-size:12px">hoy</text>`;
    if (ms.length) {
      s += `<path d="${ms.map((x, i) => (i ? 'L' : 'M') + X(x.m).toFixed(1) + ' ' + Y(val(x)).toFixed(1)).join('')}" style="fill:none;stroke:var(--ink);stroke-width:2"/>`;
      s += ms.map(x => `<circle cx="${X(x.m)}" cy="${Y(val(x))}" r="4.5" style="fill:var(--ink);stroke:var(--card);stroke-width:2"/>`).join('');
      // Percentil escrito junto a cada punto (se omiten los que se encimarían; el último siempre se muestra).
      let ultX = -1e9; const etq = [];
      for (let i = ms.length - 1; i >= 0; i--) { const x = ms[i], cx = X(x.m); if (i === ms.length - 1 || ultX - cx >= 38) { etq.push(x); ultX = cx; } }
      s += etq.map(x => { const cx = X(x.m), cy = Y(val(x)), arriba = cy > pt + 22, t = E.pctTxt(x[ind]); return `<text x="${Math.min(cx, pl + w - 4)}" y="${arriba ? cy - 10 : cy + 20}" text-anchor="middle" style="fill:var(--ink);font-size:12px;font-weight:700;paint-order:stroke;stroke:var(--card);stroke-width:4px;stroke-linejoin:round">${t}</text>`; }).join('');
    }
    s += `<circle id="hov" r="7" style="fill:none;stroke:var(--ink);stroke-width:2;display:none"/><rect x="${pl}" y="${pt}" width="${w}" height="${h}" fill="transparent" id="cap"/>`;
    el.innerHTML = `<svg role="img" aria-label="${esc(IND[ind][0])} con percentiles OMS">${s}</svg>` + (ms.length ? '' : '<div class="empty" style="position:absolute;inset:auto 0 40% 0;pointer-events:none"><b>Sin mediciones todavía</b>Registre peso y talla para ver su curva.</div>');
    const cap = el.querySelector('#cap'), hov = el.querySelector('#hov');
    const verPunto = e => {
      if (!ms.length) return; const r = el.getBoundingClientRect(), mx = e.clientX - r.left;
      const x = ms.reduce((b, c) => Math.abs(X(c.m) - mx) < Math.abs(X(b.m) - mx) ? c : b);
      hov.setAttribute('cx', X(x.m)); hov.setAttribute('cy', Y(val(x))); hov.style.display = '';
      tip(el, X(x.m), Y(val(x)), `<b>${fN(val(x), 2)} ${IND[ind][1]}</b> · ${E.pctTxt(x[ind])} (z ${x[ind].toFixed(2)})<br>${fF(x.fecha)} · ${esc(E.edadTexto(x.m))}`);
    };
    cap.addEventListener('pointermove', verPunto); cap.addEventListener('pointerdown', verPunto);
    cap.addEventListener('pointerleave', () => { hov.style.display = 'none'; tip(el); });
  });
}

/* Gráfico de líneas genérico (eje temporal) */
function grafLinea(el, o) {
  const series = o.series.filter(s => s.pts.length);
  if (!series.length) { el.innerHTML = `<div class="empty">${esc(o.vacio || 'Sin datos')}</div>`; return; }
  const ts = series.flatMap(s => s.pts.map(p => p[0])), tA = o.t0 || Math.min(...ts), t1 = o.t1 || Math.max(...ts), solo = t1 === tA, t0 = solo ? tA - 15 * 864e5 : tA, tt1 = solo ? t1 + 15 * 864e5 : t1;
  let ys = series.flatMap(s => s.pts.map(p => p[1])); if (o.band) ys = ys.concat(o.band);
  let y0 = o.y ? o.y[0] : Math.min(...ys), y1 = o.y ? o.y[1] : Math.max(...ys); if (y1 === y0) { y0 -= 1; y1 += 1; } if (!o.y) { const pd = (y1 - y0) * .1; y0 -= pd; y1 += pd; if (o.min0) y0 = Math.max(0, y0); }
  figura(el, (W, H) => {
    const pl = 40, pr = o.dl ? 84 : 14, pt = 10, pb = 26, w = W - pl - pr, h = H - pt - pb;
    const X = t => pl + (t - t0) / (tt1 - t0) * w, Y = v => pt + h - (v - y0) / (y1 - y0) * h;
    let s = ''; const st = o.step || niceStep(y1 - y0);
    for (let v = Math.ceil(y0 / st) * st; v <= y1 + 1e-9; v += st) s += `<line x1="${pl}" x2="${pl + w}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--grid)"/><text x="${pl - 7}" y="${Y(v) + 4}" text-anchor="end" style="fill:var(--mut);font-size:12px">${fN(v, 1)}${o.ysuf || ''}</text>`;
    if (o.band) s += `<rect x="${pl}" width="${w}" y="${Y(o.band[1])}" height="${Math.max(0, Y(o.band[0]) - Y(o.band[1]))}" style="fill:var(--pri);opacity:.12"/>`;
    const n = W < 520 ? 3 : 5, larga = (tt1 - t0) > 400 * 864e5;
    for (let i = 0; i <= n; i++) { const t = t0 + (tt1 - t0) * i / n, d = new Date(t); s += `<text x="${X(t)}" y="${pt + h + 18}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}" style="fill:var(--mut);font-size:12px">${larga ? MESES[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2) : (tt1 - t0) < 6 * 864e5 ? d.getDate() + ' ' + MESES[d.getMonth()] + ' ' + String(d.getHours()).padStart(2, '0') + 'h' : d.getDate() + ' ' + MESES[d.getMonth()]}</text>`; }
    const etiq = [];
    series.forEach(se => {
      const pts = se.pts.slice().sort((a, b) => a[0] - b[0]);
      if (pts.length > 1) s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('')}" style="fill:none;stroke:${se.c};stroke-width:2"/>`;
      s += pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${pts.length > 40 ? 2.5 : 4}" style="fill:${se.c};stroke:var(--card);stroke-width:2"/>`).join('');
      if (o.dl) { const l = pts[pts.length - 1]; etiq.push({ x: X(l[0]) + 8, y: Y(l[1]) + 4, t: se.corto || se.n }); }
    });
    // Etiquetas directas sin encimarse: se ordenan por altura y se separan al menos 15 px.
    etiq.sort((a, b) => a.y - b.y).forEach((e, i, a) => { if (i && e.y - a[i - 1].y < 15) e.y = a[i - 1].y + 15; });
    const sobra = etiq.length ? etiq[etiq.length - 1].y - (pt + h + 4) : 0; if (sobra > 0) etiq.forEach(e => { e.y -= sobra; });
    etiq.forEach(e => { s += `<text x="${e.x}" y="${e.y}" style="fill:var(--ink);font-size:12px">${esc(e.t)}</text>`; });
    s += `<line id="xh" y1="${pt}" y2="${pt + h}" style="stroke:var(--mut);display:none"/><rect x="${pl}" y="${pt}" width="${w}" height="${h}" fill="transparent" id="cap"/>`;
    el.innerHTML = `<svg role="img" aria-label="${esc(o.titulo || '')}">${s}</svg>`;
    const cap = el.querySelector('#cap'), xh = el.querySelector('#xh'), todos = [...new Set(ts)].sort((a, b) => a - b);
    const verT = e => {
      const r = el.getBoundingClientRect(), mx = e.clientX - r.left, t = todos.reduce((b, c) => Math.abs(X(c) - mx) < Math.abs(X(b) - mx) ? c : b);
      xh.setAttribute('x1', X(t)); xh.setAttribute('x2', X(t)); xh.style.display = '';
      const filas = series.map(se => { const p = se.pts.find(q => q[0] === t); return p ? `<br><span style="color:${se.c}">●</span> ${esc(se.n)}: <b>${o.fmt ? o.fmt(p[1], p) : fN(p[1], 1)}</b>` : ''; }).join('');
      const d = new Date(t); tip(el, X(t), pt + 20, d.getDate() + ' ' + MESES[d.getMonth()] + ' ' + d.getFullYear() + filas);
    };
    cap.addEventListener('pointermove', verT); cap.addEventListener('pointerdown', verT);
    cap.addEventListener('pointerleave', () => { xh.style.display = 'none'; tip(el); });
  });
}
/* Columnas */
function grafCol(el, o) {
  if (!o.d.length || !o.d.some(x => x.v > 0)) { el.innerHTML = `<div class="empty">${esc(o.vacio || 'Sin datos')}</div>`; return; }
  figura(el, (W, H) => {
    const pl = 30, pr = 8, pt = 10, pb = 26, w = W - pl - pr, h = H - pt - pb, mx = Math.max(...o.d.map(x => x.v), 1), st = Math.max(1, niceStep(mx));
    const bw = w / o.d.length, Y = v => pt + h - v / (Math.ceil(mx / st) * st) * h;
    let s = ''; for (let v = 0; v <= Math.ceil(mx / st) * st; v += st) s += `<line x1="${pl}" x2="${pl + w}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--grid)"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" style="fill:var(--mut);font-size:12px">${v}</text>`;
    const cada = Math.ceil(o.d.length / (W < 520 ? 4 : 8));
    o.d.forEach((x, i) => {
      const bx = pl + i * bw + 1, ww = Math.max(2, bw - 2), y = Y(x.v), hh = pt + h - y;
      if (x.v > 0) s += `<path d="M${bx} ${pt + h}V${y + Math.min(4, hh)}q0 -4 4 -4h${Math.max(0, ww - 8)}q4 0 4 4V${pt + h}Z" style="fill:${o.c || 'var(--pri)'}"/>`;
      if (i % cada === 0) s += `<text x="${bx + ww / 2}" y="${pt + h + 18}" text-anchor="middle" style="fill:var(--mut);font-size:12px">${esc(x.l)}</text>`;
      s += `<rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${h}" fill="transparent" data-i="${i}"/>`;
    });
    el.innerHTML = `<svg role="img" aria-label="${esc(o.titulo || '')}">${s}</svg>`;
    el.querySelectorAll('rect[data-i]').forEach(r => { r.addEventListener('pointerenter', () => { const x = o.d[+r.dataset.i]; tip(el, pl + (+r.dataset.i + .5) * bw, Y(x.v), esc(x.tip || (x.l + ': ' + x.v))); }); r.addEventListener('pointerleave', () => tip(el)); });
  });
}

/* ================= Vista familia ================= */
const ilustracion = `<svg viewBox="0 0 420 300" width="100%" role="img" aria-label="Curva de crecimiento ilustrativa"><rect x="0" y="0" width="420" height="300" rx="16" style="fill:var(--card2)"/>${[60, 110, 160, 210, 260].map(y => `<line x1="30" x2="400" y1="${y}" y2="${y}" style="stroke:var(--grid)"/>`).join('')}<path d="M30 250 C120 170 220 110 400 70 L400 150 C230 185 130 220 30 270Z" style="fill:var(--pri);opacity:.1"/><path d="M30 258 C120 190 220 140 400 102 L400 128 C230 160 130 205 30 264Z" style="fill:var(--pri);opacity:.16"/><path d="M30 261 C120 198 220 150 400 114" style="fill:none;stroke:var(--pri);stroke-width:2"/><path d="M50 255 L110 214 L170 186 L235 158 L300 141" style="fill:none;stroke:var(--ink);stroke-width:2.5"/>${[[50, 255], [110, 214], [170, 186], [235, 158], [300, 141]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" style="fill:var(--ink);stroke:var(--card2);stroke-width:3"/>`).join('')}<text x="404" y="74" text-anchor="end" style="fill:var(--mut);font-size:13px">P97</text><text x="404" y="110" text-anchor="end" style="fill:var(--mut);font-size:13px">P50</text><text x="404" y="146" text-anchor="end" style="fill:var(--mut);font-size:13px">P3</text></svg>`;
function resumenNino(p) {
  const ms = E.mediciones(p, recsDe(p.id)), uP = E.ultimo(ms, 'peso'), uT = E.ultimo(ms, 'talla');
  const uB = [...ms].reverse().find(x => x.bmi != null);
  return { ms, uP, uT, uB, v: E.vacunas(p, recsDe(p.id)), meds: recsDe(p.id).filter(r => E.activo(r)) };
}
function dibujarFamilia() {
  limpiarObs();
  const ps = perfilesOrd();
  if (!ps.length) {
    $('#main').innerHTML = `${bannerModo()}<section class="hero"><div><h1>La salud de cada hija, en un solo lugar</h1><p>Cree un perfil por cada niña para llevar su historia completa desde el nacimiento.</p><ul><li>Curvas de crecimiento con los patrones de la OMS</li><li>Medicamentos con verificación de dosis por peso y edad</li><li>Esquema de vacunación, consultas y laboratorio</li><li>Documentos, recetas y carnés, leídos por el asesor IA</li><li>Seguimiento especializado de TEA según guías internacionales</li></ul><button class="btn p" data-a="nuevo-perfil">${ic('plus')} Crear el primer perfil</button></div><div>${ilustracion}</div></section>`;
    return;
  }
  const todas = ps.flatMap(p => (AL[p.id] || []).filter(a => a.lvl === 'urg' || a.lvl === 'att').map(a => ({ ...a, p })));
  todas.sort((a, b) => E.NIVEL[a.lvl] - E.NIVEL[b.lvl]);
  const agenda = [];
  const hoy = E.hoyISO(), hoyD = E.parse(hoy);
  ps.forEach(p => {
    const nac = E.parse(p.nacimiento);
    if (nac) E.vacunas(p, recsDe(p.id)).filas.forEach(f => { if (f.anual || f.estado === 'puesta' || f.estado === 'pendiente') return; const d = new Date(nac.getTime() + f.edad * 30.4375 * 864e5); const dd = (d - hoyD) / 864e5; if (dd >= -31 && dd <= 60) agenda.push({ f: d, p, t: 'Vacuna: ' + f.v.n + ' (dosis ' + f.n + ')' }); });
    recsDe(p.id).forEach(r => { if (r.tipo === 'consulta' && r.proxima && r.proxima >= hoy && E.dias(hoy, r.proxima) <= 60) agenda.push({ f: E.parse(r.proxima), p, t: 'Próxima cita' + (r.especialidad ? ' · ' + r.especialidad : r.medico ? ' · ' + r.medico : '') }); if (E.activo(r) && r.fin && E.dias(hoy, r.fin) <= 60) agenda.push({ f: E.parse(r.fin), p, t: 'Termina ' + r.nombre }); });
  });
  agenda.sort((a, b) => a.f - b.f);
  const fecha = new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#main').innerHTML = `${bannerModo()}<div class="top"><div><h1>Familia</h1><div class="note" style="font-size:15px;margin-top:6px">${esc(fecha.charAt(0).toUpperCase() + fecha.slice(1))} · ${ps.length} ${ps.length === 1 ? 'perfil' : 'perfiles'}</div></div><button class="btn p" data-a="nuevo-perfil">${ic('plus')} Nuevo perfil</button></div>
  ${window.TRAT ? TRAT.familia(ps) : ''}<div class="fam">${ps.map(p => {
    const r = resumenNino(p), a = AL[p.id] || [], u = a.filter(x => x.lvl === 'urg').length, t = a.filter(x => x.lvl === 'att').length;
    const cb = r.uB ? E.clasif('bmi', r.uB.bmi, r.uB.m) : null;
    return `<a class="kid" href="#${esc(p.id)}" style="text-decoration:none;color:inherit"><div class="h">${avatar(p, 'lg')}<div><b>${esc(p.nombre)}</b><small>${esc(E.edadTexto(E.edadMeses(p.nacimiento)))}${p.sangre ? ' · ' + esc(p.sangre) : ''}</small><div class="chips">${p.tea && p.tea.dx ? `<span class="chip pri">TEA${p.tea.nivel ? ' nivel ' + esc(p.tea.nivel) : ''}</span>` : ''}${u ? `<span class="chip urg">${u} urgente${u > 1 ? 's' : ''}</span>` : ''}${t ? `<span class="chip att">${t} atención</span>` : ''}${!u && !t ? '<span class="chip ok">Sin alertas</span>' : ''}</div></div></div>
      <div class="ms"><div><span>Peso</span><strong class="num">${r.uP ? fN(r.uP.r.peso) + ' kg' : '—'}</strong><span>${r.uP && r.uP.wfa != null && r.uP.m <= 120 ? E.pctTxt(r.uP.wfa) : '&nbsp;'}</span></div><div><span>Talla</span><strong class="num">${r.uT ? fN(r.uT.r.talla) + ' cm' : '—'}</strong><span>${r.uT && r.uT.hfa != null ? E.pctTxt(r.uT.hfa) : '&nbsp;'}</span></div><div><span>IMC</span><strong class="num">${r.uB ? fN(r.uB.imc) : '—'}</strong><span>${cb ? esc(cb[0]) : '&nbsp;'}</span></div></div>
      <div><div style="display:flex;justify-content:space-between;font-size:13px;color:var(--mut);margin-bottom:5px"><span>Vacunas registradas</span><span class="num">${r.v.ok}/${r.v.debidas}</span></div><div class="meter"><i style="width:${r.v.pct}%"></i></div></div>
      <div class="note">${r.meds.length ? r.meds.length + ' medicamento' + (r.meds.length > 1 ? 's' : '') + ' activo' + (r.meds.length > 1 ? 's' : '') + ': ' + esc(r.meds.map(m => m.nombre).join(', ')) : 'Sin medicamentos activos'}</div></a>`;
  }).join('')}</div>
  <div class="grid g2"><section class="card"><header><div><h2>Atención prioritaria</h2><p>Alertas urgentes y de atención de toda la familia</p></div></header>${todas.length ? `<div class="alist">${todas.slice(0, 12).map(a => alertaHTML(a, true)).join('')}</div>` : '<div class="empty"><b>Todo en orden</b>No hay alertas urgentes ni de atención.</div>'}</section>
  <section class="card"><header><div><h2>Próximos 60 días</h2><p>Vacunas, citas y fin de tratamientos</p></div></header>${agenda.length ? agenda.slice(0, 14).map(x => `<div class="vrow"><span style="display:flex;gap:10px;align-items:center">${avatar(x.p)}<span>${esc(x.t)}<br><span class="note">${esc(x.p.nombre)}</span></span></span><span class="num note" style="white-space:nowrap">${x.f.getDate()} ${MESES[x.f.getMonth()]}</span></div>`).join('') : '<div class="empty">Nada programado. Registre la próxima cita en cada consulta.</div>'}</section></div>`;
}
const estDrive = () => { const d = SL().drive, e = d.est; return { off: 'conectar', sin_id: 'configurar', tocar: 'tocar para sincronizar', sync: 'sincronizando…', ok: 'al día' + (e.ultima ? ' ' + new Date(e.ultima).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) : ''), error: 'error' }[e.estado] || 'conectar'; };
const bannerDrive = () => { if (!ST.disp) return ''; const e = SL().drive.est; if (e.estado === 'tocar') return `<div class="banner" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span><b>Google Drive.</b> Toque para traer los cambios hechos en sus otros dispositivos.</span><button class="btn sm p" data-a="drive-sync">Sincronizar ahora</button></div>`; if (e.estado === 'error') return `<div class="banner"><b>No se pudo sincronizar con Google Drive:</b> ${esc(e.error)}. <button class="btn sm" data-a="drive-sync">Reintentar</button></div>`; if (e.estado === 'sync') return `<div class="banner">${esc(e.detalle || 'Sincronizando con Google Drive…')}</div>`; return ''; };
const bannerModo = () => bannerDrive() + (ST.modo === 'local' ? `<div class="banner"><b>Modo local.</b>&nbsp;Esta copia de la página se ejecuta fuera de Claude: los datos quedan solo en este navegador y el asesor IA no está disponible. Abra el enlace de la aplicación en claude.ai para usar la nube privada.</div>` : '') + (ST.err ? `<div class="banner">${esc(ST.err)}</div>` : '');
const alertaHTML = (a, conNombre) => `<div class="al ${a.lvl}"><span class="ic" aria-label="${LV[a.lvl][0]}">${LV[a.lvl][1]}</span><div>${conNombre && a.p ? `<div class="who2">${esc(a.p.nombre)} · ${esc(a.cat)}</div>` : `<div class="who2">${LV[a.lvl][0]} · ${esc(a.cat)}</div>`}<b>${esc(a.t)}</b>${a.d ? `<p>${esc(a.d)}</p>` : ''}${a.src ? `<div class="src">Referencia: ${esc(a.src)}</div>` : ''}</div></div>`;

/* ================= Vista perfil ================= */
const TABS = [['resumen', 'Resumen'], ['crecimiento', 'Crecimiento'], ['medicacion', 'Medicación'], ['enfermedad', 'Enfermedades'], ['terapias', 'Terapias y conducta'], ['vacunas', 'Vacunas'], ['consultas', 'Consultas'], ['condiciones', 'Condiciones y alergias'], ['laboratorio', 'Laboratorio'], ['documentos', 'Documentos'], ['diario', 'Diario'], ['desarrollo', 'Desarrollo'], ['ia', 'Asesor'], ['ficha', 'Ficha']];
function dibujarPerfil(p) {
  limpiarObs();
  const m = E.edadMeses(p.nacimiento), mc = E.edadCrec(p), recs = recsDe(p.id);
  const alerg = recs.filter(r => r.tipo === 'condicion' && r.clase === 'alergia' && r.estado !== 'resuelta');
  const cron = recs.filter(r => r.tipo === 'condicion' && r.clase !== 'alergia' && r.estado !== 'resuelta');
  const tabs = TABS.filter(([k]) => k !== 'desarrollo' || m < 72 || (p.hitos && Object.keys(p.hitos).length));
  if (!tabs.some(t => t[0] === V.tab)) V.tab = 'resumen';
  $('#main').innerHTML = `${bannerModo()}<div class="top"><div class="who">${avatar(p, 'lg')}<div><h1>${esc(p.nombre)}</h1><div class="meta"><span>${esc(E.edadTexto(m))}</span><span>Nació el ${fF(p.nacimiento)}</span><span>${p.sexo === 'M' ? 'Masculino' : 'Femenino'}</span>${p.sangre ? `<span>Grupo ${esc(p.sangre)}</span>` : ''}${mc != null && Math.abs(mc - m) > 0.2 ? `<span>Edad corregida ${esc(E.edadTexto(mc))}</span>` : ''}</div>
    <div class="chips">${p.tea && p.tea.dx ? `<span class="chip pri">TEA${p.tea.nivel ? ' · nivel ' + esc(p.tea.nivel) : ''}${p.tea.comunicacion ? ' · ' + esc(p.tea.comunicacion) : ''}</span>` : ''}${alerg.map(a => `<span class="chip urg">Alergia: ${esc(a.nombre)}</span>`).join('')}${cron.slice(0, 4).map(c => `<span class="chip">${esc(c.nombre)}</span>`).join('')}</div></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="pdf">${ic('down')} PDF</button><button class="btn" data-a="tab" data-v="ia">${ic('ai')} Asesor</button><button class="btn p" data-a="registrar">${ic('plus')} Registrar</button></div></div>
    <nav class="tabs" role="tablist">${tabs.map(([k, l]) => `<button class="tab ${V.tab === k ? 'on' : ''}" role="tab" aria-selected="${V.tab === k}" data-a="tab" data-v="${k}">${l}</button>`).join('')}</nav><div id="tabc"></div>`;
  const T = { resumen: tabResumen, crecimiento: tabCrec, medicacion: tabMed, enfermedad: (p, el) => window.TRAT ? TRAT.tab(p, el) : '', terapias: (p, el) => window.TERA ? TERA.tab(p, el) : '', vacunas: tabVac, consultas: tabCons, condiciones: tabCond, laboratorio: tabLab, documentos: tabDocs, diario: tabDiario, desarrollo: tabDes, ia: tabIA, ficha: tabFicha }[V.tab];
  T(p, $('#tabc'));
}
const segInd = (p) => { const m = E.edadCrec(p); return `<div class="seg" role="group" aria-label="Indicador">${Object.entries(IND).filter(([k]) => !(k === 'hc' && m > 66) && !(k === 'wfa' && m > 126)).map(([k, v]) => `<button class="${V.ind === k ? 'on' : ''}" data-a="ind" data-v="${k}">${v[0].replace(' para la edad', '')}</button>`).join('')}</div>`; };
const legendCrec = `<div class="legend"><span><i style="background:var(--ink)"></i>Mediciones</span><span><i style="background:var(--pri)"></i>Mediana (P50)</span><span><i class="band" style="background:var(--pri);opacity:.3"></i>P15–P85</span><span><i class="band" style="background:var(--pri);opacity:.15"></i>P3–P97</span></div>`;
function ajustaInd(p) { const m = E.edadCrec(p); if (V.ind === 'wfa' && m > 126) V.ind = 'bmi'; if (V.ind === 'hc' && m > 66) V.ind = 'hfa'; }

function tabResumen(p, el) {
  ajustaInd(p);
  const r = resumenNino(p), a = AL[p.id] || [], m = E.edadMeses(p.nacimiento);
  const prevP = r.ms.filter(x => x.r.peso).slice(-2), dP = prevP.length === 2 ? +prevP[1].r.peso - +prevP[0].r.peso : null;
  const cb = r.uB ? E.clasif('bmi', r.uB.bmi, r.uB.m) : null;
  const u = a.filter(x => x.lvl === 'urg').length, t = a.filter(x => x.lvl === 'att').length;
  const lv = V.lvl === 'todas' ? a : a.filter(x => x.lvl === V.lvl);
  el.innerHTML = `${window.TRAT ? TRAT.resumen(p) : ''}<div class="kpis">
    <div class="kpi"><div class="l">Edad</div><div class="v">${esc(E.edadTexto(m))}</div><div class="s">${fF(p.nacimiento)}</div></div>
    <div class="kpi"><div class="l">Peso</div><div class="v num">${r.uP ? fN(r.uP.r.peso, 2) + '<small>kg</small>' : '—'}</div><div class="s">${r.uP ? (r.uP.wfa != null && r.uP.m <= 120 ? '<b>' + E.pctTxt(r.uP.wfa) + '</b> · ' : '') + (dP != null ? `<span class="${dP >= 0 ? 'up' : 'dn'}">${dP >= 0 ? '+' : ''}${fN(dP, 2)} kg</span>` : fF(r.uP.fecha)) : 'Sin registro'}</div></div>
    <div class="kpi"><div class="l">Talla</div><div class="v num">${r.uT ? fN(r.uT.r.talla) + '<small>cm</small>' : '—'}</div><div class="s">${r.uT && r.uT.hfa != null ? '<b>' + E.pctTxt(r.uT.hfa) + '</b> · ' + fF(r.uT.fecha) : 'Sin registro'}</div></div>
    <div class="kpi"><div class="l">IMC</div><div class="v num">${r.uB ? fN(r.uB.imc) + '<small>kg/m²</small>' : '—'}</div><div class="s">${cb ? `<span class="chip ${cb[1]}">${esc(cb[0])}</span> ${E.pctTxt(r.uB.bmi)}` : 'Necesita peso y talla'}</div></div>
    <div class="kpi"><div class="l">Vacunas</div><div class="v num">${r.v.ok}<small>/ ${r.v.debidas}</small></div><div class="s"><div class="meter" style="margin-top:6px"><i style="width:${r.v.pct}%"></i></div></div></div>
    <div class="kpi"><div class="l">Medicamentos activos</div><div class="v num">${r.meds.length}</div><div class="s">${r.meds.length ? esc(r.meds.map(x => x.nombre).join(', ')) : 'Ninguno'}</div></div>
    <div class="kpi"><div class="l">Alertas</div><div class="v num">${u + t}</div><div class="s">${u ? `<b class="dn">${u} urgente${u > 1 ? 's' : ''}</b> · ` : ''}${t} de atención</div></div></div>
  <div class="grid g2"><section class="card"><header><div><h2>${IND[V.ind][0]}</h2><p>Patrones de crecimiento OMS · ${p.sexo === 'M' ? 'niños' : 'niñas'}</p></div>${segInd(p)}</header>${legendCrec}<div class="fig" id="figC"></div></section>
  <section class="card"><header><div><h2>Estado clínico</h2><p>Revisión automática con guías internacionales</p></div>${ST.sample ? `<button class="btn sm" data-a="tab" data-v="ia">${ic('ai', 16)} Revisión IA</button>` : ''}</header>
  <div class="lvls" style="margin-bottom:12px">${[['todas', 'Todas', a.length], ['urg', 'Urgente', u], ['att', 'Atención', t], ['info', 'Seguimiento', a.filter(x => x.lvl === 'info').length], ['ok', 'Bien', a.filter(x => x.lvl === 'ok').length]].map(([k, l, n]) => `<button class="${V.lvl === k ? 'on' : ''}" data-a="lvl" data-v="${k}">${l} ${n}</button>`).join('')}</div>
  <div class="alist" style="max-height:520px;overflow-y:auto">${lv.length ? lv.map(x => alertaHTML(x)).join('') : '<div class="empty">Nada en esta categoría.</div>'}</div></section></div>
  <div class="grid g2e" style="margin-top:16px"><section class="card"><header><div><h2>Evolución de percentiles</h2><p>Si se mantiene en su carril, el crecimiento es estable</p></div></header><div class="legend"><span><i style="background:var(--s1)"></i>Peso</span><span><i style="background:var(--s2)"></i>Talla</span><span><i style="background:var(--s3)"></i>IMC</span><span><i class="band" style="background:var(--pri);opacity:.25"></i>P15–P85</span></div><div class="fig sm" id="figP"></div></section>
  <section class="card"><header><div><h2>Medicación</h2><p>Últimos 12 meses</p></div><button class="btn sm" data-a="nuevo" data-v="medicamento">${ic('plus', 16)} Agregar</button></header>${gantt(p)}</section></div>
  <div class="grid g2e" style="margin-top:16px"><section class="card"><header><div><h2>Vacunación</h2><p>${esc(r.v.esq.nombre)}</p></div><button class="btn sm" data-a="tab" data-v="vacunas">Ver esquema</button></header>${vacResumen(p, r.v)}</section>
  <section class="card"><header><div><h2>Consultas recientes</h2><p>Últimas atenciones registradas</p></div><button class="btn sm" data-a="nuevo" data-v="consulta">${ic('plus', 16)} Agregar</button></header>${consultasMini(p)}</section></div>
  ${diarioCard(p, true)}${labsCard(p, true)}`;
  graficoCrec($('#figC'), p, V.ind);
  graficoPct($('#figP'), r.ms, m);
  diarioGraficos(p);
  labsGraficos(p);
}
function graficoPct(el, ms, m) {
  const t = x => E.parse(x.fecha).getTime();
  const ult = (f, k) => { const v = ms.filter(f); return v.length ? ' ' + E.pctTxt(v[v.length - 1][k]) : ''; };
  grafLinea(el, { titulo: 'Evolución de percentiles', y: [0, 100], step: 25, band: [15, 85], dl: true, vacio: 'Se necesitan mediciones de peso y talla.', fmt: v => 'P' + Math.round(v), ysuf: '', series: [
    { n: 'Peso', corto: 'Peso' + ult(x => x.wfa != null && x.m <= 120, 'wfa'), c: 'var(--s1)', pts: ms.filter(x => x.wfa != null && x.m <= 120).map(x => [t(x), E.pct(x.wfa)]) },
    { n: 'Talla', corto: 'Talla' + ult(x => x.hfa != null, 'hfa'), c: 'var(--s2)', pts: ms.filter(x => x.hfa != null).map(x => [t(x), E.pct(x.hfa)]) },
    { n: 'IMC', corto: 'IMC' + ult(x => x.bmi != null, 'bmi'), c: 'var(--s3)', pts: ms.filter(x => x.bmi != null).map(x => [t(x), E.pct(x.bmi)]) }] });
}
function gantt(p) {
  const meds = recsDe(p.id).filter(r => r.tipo === 'medicamento').sort((a, b) => (a.inicio || '') < (b.inicio || '') ? 1 : -1);
  if (!meds.length) return '<div class="empty"><b>Sin medicamentos</b>Registre tratamientos para verificar dosis e interacciones.</div>';
  const hoy = E.parse(E.hoyISO()).getTime(), t0 = hoy - 365 * 864e5, pos = t => Math.max(0, Math.min(100, (t - t0) / (hoy - t0) * 100));
  const vis = meds.filter(r => !r.fin || E.parse(r.fin).getTime() >= t0).slice(0, 10);
  if (!vis.length) return '<div class="empty">Sin tratamientos en los últimos 12 meses.</div>';
  return `<div class="gantt">${vis.map(r => { const a = r.inicio ? E.parse(r.inicio).getTime() : t0, b = r.fin ? E.parse(r.fin).getTime() : hoy, act = E.activo(r); return `<div class="gr"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.nombre)}">${esc(r.nombre)}<br><span class="note">${act ? 'Activo' : 'Finalizado'}${r.dosis ? ' · ' + esc(E.dosisTxt(r)) + (r.frecuencia && !E.horarioDe(r).length ? ' × ' + esc(r.frecuencia) + '/día' : '') : ''}</span></span><div class="tr" title="${esc(r.nombre)}: ${esc(r.inicio ? fF(r.inicio) : 'sin fecha')} → ${esc(r.fin ? fF(r.fin) : 'en curso')}"><i class="${act ? '' : 'end'}" style="left:${pos(a)}%;width:${Math.max(1, pos(b) - pos(a))}%"></i></div></div>`; }).join('')}</div><div class="gax" style="margin-top:6px"><span>hace 12 meses</span><span>hace 6 meses</span><span>hoy</span></div>`;
}
function vacResumen(p, v) {
  const pend = v.filas.filter(f => f.estado === 'pendiente' && !f.anual), prox = v.filas.filter(f => f.estado === 'proxima');
  return `<div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px"><span>${v.ok} de ${v.debidas} dosis registradas para la edad</span><b class="num">${v.pct}%</b></div><div class="meter"><i style="width:${v.pct}%"></i></div>
  <div style="margin-top:12px">${pend.slice(0, 5).map(f => `<div class="vrow"><span>${esc(f.v.n)}<br><span class="note">Dosis ${f.n} · ${esc(E.edadDosis(f.edad))}</span></span><span class="chip att">Sin registro</span></div>`).join('')}${prox.map(f => `<div class="vrow"><span>${esc(f.v.n)}<br><span class="note">Dosis ${f.n} · ${esc(E.edadDosis(f.edad))}</span></span><span class="chip info">Próxima</span></div>`).join('')}${!pend.length && !prox.length ? '<div class="empty">Sin pendientes para la edad.</div>' : ''}${pend.length > 5 ? `<p class="note">y ${pend.length - 5} más en la pestaña Vacunas.</p>` : ''}</div>`;
}
const CLASE_C = { control: 'Control niño sano', enfermedad: 'Enfermedad', urgencia: 'Urgencia', especialista: 'Especialista', terapia: 'Terapia', odontologia: 'Odontología', hospitalizacion: 'Hospitalización' };
function consultasMini(p) {
  const c = recsDe(p.id).filter(r => r.tipo === 'consulta').sort((a, b) => a.fecha < b.fecha ? 1 : -1).slice(0, 6);
  return c.length ? c.map(r => `<div class="vrow"><span>${esc(r.motivo || r.diagnostico || CLASE_C[r.clase] || 'Consulta')}<br><span class="note">${esc(CLASE_C[r.clase] || '')}${r.especialidad ? ' · ' + esc(r.especialidad) : ''}${r.medico ? ' · ' + esc(r.medico) : ''}</span></span><span class="note num" style="white-space:nowrap">${fF(r.fecha)}</span></div>`).join('') : '<div class="empty"><b>Sin consultas</b>Registre controles, urgencias y terapias.</div>';
}
function diarioCard(p, mini) {
  const d = recsDe(p.id).filter(r => r.tipo === 'diario');
  if (mini && !d.length && !(p.tea && p.tea.dx)) return '';
  return `<section class="card" style="margin-top:16px"><header><div><h2>Seguimiento diario · 30 días</h2><p>Sueño, crisis y deposiciones${p.tea && p.tea.dx ? ' · indicadores clave en TEA (AAP 2020)' : ''}</p></div><button class="btn sm" data-a="nuevo" data-v="diario">${ic('plus', 16)} Registrar día</button></header>
    <div class="grid g2e"><div><h3 style="margin-bottom:6px">Horas de sueño</h3><div class="legend"><span><i style="background:var(--s1)"></i>Horas dormidas</span><span><i class="band" style="background:var(--pri);opacity:.25"></i>Recomendado para la edad</span></div><div class="fig sm" id="figS"></div></div><div><h3 style="margin-bottom:6px">Crisis o desregulaciones por día</h3><div class="legend"><span><i class="band" style="background:var(--s2)"></i>Episodios</span></div><div class="fig sm" id="figK"></div></div></div></section>`;
}
function diarioGraficos(p) {
  const el = $('#figS'); if (!el) return;
  const d = recsDe(p.id).filter(r => r.tipo === 'diario' && E.dias(r.fecha, E.hoyISO()) <= 30 && E.dias(r.fecha, E.hoyISO()) >= 0).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  const m = E.edadMeses(p.nacimiento), s = R.SUENO.find(x => m >= x[0] && m <= x[1]);
  grafLinea(el, { titulo: 'Horas de sueño', band: s ? [s[2], s[3]] : null, min0: true, vacio: 'Sin registros de sueño en 30 días.', fmt: v => fN(v) + ' h', series: [{ n: 'Sueño', c: 'var(--s1)', pts: d.filter(r => +r.sueno > 0).map(r => [E.parse(r.fecha).getTime(), +r.sueno]) }] });
  const hoy = E.parse(E.hoyISO()), dias = [];
  for (let i = 29; i >= 0; i--) { const f = new Date(hoy.getTime() - i * 864e5), iso = f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0'); const r = d.find(x => x.fecha === iso); dias.push({ l: f.getDate() + ' ' + MESES[f.getMonth()], v: r ? +r.crisis || 0 : 0, tip: f.getDate() + ' ' + MESES[f.getMonth()] + ': ' + (r ? (+r.crisis || 0) + ' episodios' + (r.autolesion ? ' · autolesión' : '') : 'sin registro') }); }
  grafCol($('#figK'), { titulo: 'Crisis por día', d: dias, c: 'var(--s2)', vacio: 'Sin crisis registradas en 30 días.' });
}
function labsCard(p, mini) {
  const l = recsDe(p.id).filter(r => r.tipo === 'laboratorio' && !isNaN(+r.valor));
  const g = {}; l.forEach(r => (g[E.norm(r.prueba)] = g[E.norm(r.prueba)] || []).push(r));
  const k = Object.keys(g).filter(x => g[x].length >= 2).slice(0, 6);
  if (!k.length) return mini ? '' : '';
  return `<section class="card" style="margin-top:16px"><header><div><h2>Tendencias de laboratorio</h2><p>Banda sombreada: rango de referencia</p></div></header><div class="grid g3">${k.map((x, i) => `<div><h3>${esc(g[x][0].prueba)}</h3><div class="note">${esc(g[x][0].unidad || '')}</div><div class="fig xs" id="lab${i}" data-k="${esc(x)}"></div></div>`).join('')}</div></section>`;
}
function labsGraficos(p) {
  document.querySelectorAll('[id^=lab][data-k]').forEach(el => {
    const rs = recsDe(p.id).filter(r => r.tipo === 'laboratorio' && E.norm(r.prueba) === el.dataset.k && !isNaN(+r.valor));
    const b = rs.find(r => r.min !== '' && r.min != null && r.max !== '' && r.max != null);
    grafLinea(el, { titulo: rs[0].prueba, band: b ? [+b.min, +b.max] : null, series: [{ n: rs[0].prueba, c: 'var(--s1)', pts: rs.map(r => [E.parse(r.fecha).getTime(), +r.valor]) }] });
  });
}

/* --- pestañas --- */
const tabla = (cols, filas, vacio) => filas.length ? `<div class="scroll"><table class="stack"><thead><tr>${cols.map(c => `<th class="${c[1] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${filas.join('')}</tbody></table></div>` : `<div class="empty">${vacio}</div>`;
const acciones = r => `<td class="acts"><button class="ib" data-a="editar" data-v="${esc(r.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(r.id)}" aria-label="Eliminar">${ic('del')}</button></td>`;
const ordDesc = (arr, k = 'fecha') => arr.sort((a, b) => (a[k] || '') < (b[k] || '') ? 1 : -1);

function tabCrec(p, el) {
  ajustaInd(p);
  const ms = E.mediciones(p, recsDe(p.id)).reverse();
  const z = (x, k) => x[k] != null ? `<div class="sub">${E.pctTxt(x[k])} · z ${x[k].toFixed(2)}</div>` : '';
  el.innerHTML = `<section class="card"><header><div><h2>${IND[V.ind][0]}</h2><p>Patrones OMS 2006 (0–5 años) y referencia OMS 2007 (5–19 años)${(p.parto || {}).semanas && +p.parto.semanas < 37 ? ' · edad corregida por prematuridad hasta los 24 meses' : ''}</p></div>${segInd(p)}</header>${legendCrec}<div class="fig" id="figC" style="min-height:440px"></div></section>
  <section class="card" style="margin-top:16px"><header><div><h2>Mediciones y signos vitales</h2><p>${ms.length} registros</p></div><button class="btn p sm" data-a="nuevo" data-v="medida">${ic('plus', 16)} Nueva medición</button></header>
  ${tabla([['Fecha'], ['Edad'], ['Peso', 'n'], ['Talla', 'n'], ['IMC', 'n'], ['P. cefálico', 'n'], ['Signos vitales'], ['']], ms.map(x => `<tr><td class="num">${fF(x.fecha)}</td><td>${esc(E.edadTexto(x.m))}</td><td class="n">${x.r.peso ? fN(x.r.peso, 2) + ' kg' + z(x, 'wfa') : ''}</td><td class="n">${x.r.talla ? fN(x.r.talla) + ' cm' + z(x, 'hfa') : ''}</td><td class="n">${x.imc ? fN(x.imc) + z(x, 'bmi') : ''}</td><td class="n">${x.r.pc ? fN(x.r.pc) + ' cm' + z(x, 'hc') : ''}</td><td>${[x.r.temp ? x.r.temp + ' °C' : '', x.r.fc ? x.r.fc + ' lpm' : '', x.r.spo2 ? 'SpO₂ ' + x.r.spo2 + ' %' : '', x.r.pas ? 'PA ' + x.r.pas + '/' + (x.r.pad || '—') : ''].filter(Boolean).map(esc).join(' · ')}${x.r.notas ? `<div class="sub">${esc(x.r.notas)}</div>` : ''}</td>${acciones(x.r)}</tr>`), 'Sin mediciones. Empiece por el peso y la talla al nacer.')}</section>`;
  graficoCrec($('#figC'), p, V.ind);
}
function calcRef(d, kg, m) {
  const f = v => fN(v, 1), o = [];
  if (d.dk && kg) o.push('Por dosis: ' + f(d.dk[0] * kg) + '–' + f(Math.min(d.dk[1] * kg, d.md || 1e9)) + ' mg (' + d.dk[0] + '–' + d.dk[1] + ' mg/kg)');
  if (d.dd && kg) o.push('Por día: ' + (d.dd[0] ? f(d.dd[0] * kg) + '–' : 'hasta ') + f(Math.min(d.dd[1] * kg, d.mday || 1e9)) + ' ' + (d.u || 'mg') + ' (' + (d.dd[0] ? d.dd[0] + '–' : '≤ ') + d.dd[1] + ' ' + (d.u || 'mg') + '/kg/día)');
  if (d.ab && m != null) { const b = d.ab.find(x => m >= x[0] && m <= x[1]); if (b) o.push('Para la edad: ' + (b[2] === b[3] ? b[3] : b[2] + '–' + b[3]) + ' ' + (d.u || 'mg') + '/día'); }
  if (d.abUL && m != null) { const b = d.abUL.find(x => m >= x[0] && m <= x[1]); if (b) o.push('Límite superior tolerable: ' + b[2] + ' UI/día'); }
  if (d.wbDose && kg) { const b = d.wbDose.find(x => kg >= x[0] && kg <= x[1]); if (b) o.push('Dosis por toma para ' + f(kg) + ' kg: ' + b[2] + ' mg'); }
  if (d.md) o.push('Máximo por dosis: ' + d.md + ' ' + (d.u || 'mg')); if (d.mday) o.push('Máximo diario: ' + d.mday + ' ' + (d.u || 'mg'));
  if (d.minA) o.push('Edad mínima habitual: ' + E.edadTexto(d.minA));
  if (d.prohibe) o.push((m != null && m < d.prohibe[0] ? 'NO RECOMENDADO A ESTA EDAD. ' : '') + d.prohibe[2]);
  if (d.nt) o.push(d.nt); if (d.mon) o.push('Vigilancia: ' + d.mon);
  return o;
}
function tabMed(p, el) {
  const recs = recsDe(p.id), ms = E.mediciones(p, recs), uP = E.ultimo(ms, 'peso'), kg = uP ? +uP.r.peso : null, m = E.edadMeses(p.nacimiento);
  const act = recs.filter(r => E.activo(r)), hist = ordDesc(recs.filter(r => r.tipo === 'medicamento' && !E.activo(r)), 'inicio');
  const tarjeta = r => { const ev = E.evalDosis(r, p, kg, m), mg = ev.mg; return `<div class="card" style="box-shadow:none;padding:14px 16px"><div style="display:flex;justify-content:space-between;gap:10px"><div><h3>${esc(r.nombre)}</h3><div class="note">${esc(E.dosisTxt(r) || '—')}${(r.unidad === 'mL' || r.unidad === 'cc') && r.conc && mg ? ' (' + fN(mg, 1) + ' mg)' : ''}${r.frecuencia && !E.horarioDe(r).length ? ' × ' + esc(r.frecuencia) + ' al día' : ''}${r.via ? ' · ' + esc(r.via) : ''}${r.indicacion ? ' · ' + esc(r.indicacion) : ''}</div><div class="note">Desde ${fF(r.inicio)}${r.fin ? ' hasta ' + fF(r.fin) : r.continuo ? ' · <b>uso permanente</b>' : ' · uso continuo'}${r.prescriptor ? ' · ' + esc(r.prescriptor) : ''}</div><button class="btn sm p" style="margin-top:8px" data-a="t-dar" data-v="${esc(r.id)}">${ic('check', 16)} Registrar toma</button></div><div style="display:flex">${'<button class="ib" data-a="editar" data-v="' + esc(r.id) + '" aria-label="Editar">' + ic('edit') + '</button><button class="ib" data-a="eliminar" data-v="' + esc(r.id) + '" aria-label="Eliminar">' + ic('del') + '</button>'}</div></div>
    <div class="alist" style="margin-top:10px">${(AL[p.id] || []).filter(x => (x.lvl === 'urg' || x.lvl === 'att') && (x.cat === 'Medicación' || x.cat === 'Interacciones') && x.t.includes(r.nombre) && !ev.res.some(o => o.t === x.d)).map(x => alertaHTML(x)).join('')}${ev.res.length ? ev.res.map(o => alertaHTML({ lvl: o.lvl, cat: ev.d ? ev.d.n : 'Dosis', t: o.t })).join('') : `<p class="note">${ev.d ? 'Sin rangos de dosis automáticos para este medicamento; consulte al asesor IA.' : 'Medicamento no reconocido en la base local; el asesor IA puede verificarlo.'}</p>`}</div></div>`; };
  el.innerHTML = `<div class="grid g2"><section class="card"><header><div><h2>Medicamentos activos</h2><p>${kg ? 'Verificación con el último peso: ' + fN(kg, 2) + ' kg (' + fF(uP.fecha) + ')' : 'Registre el peso para verificar dosis por kg'}</p></div><button class="btn p sm" data-a="nuevo" data-v="medicamento">${ic('plus', 16)} Nuevo medicamento</button></header><div class="grid">${act.length ? act.map(tarjeta).join('') : `<div class="empty"><b>Sin medicamentos activos</b>${(() => { const hoy = E.hoyISO(), fut = hist.filter(r => r.inicio && r.inicio > hoy), ter = hist.filter(r => !(r.inicio && r.inicio > hoy)); return (ter.length ? `<p>Hay ${ter.length} en el historial (más abajo) con fecha de fin ya pasada: ${esc(ter.slice(0, 4).map(r => r.nombre + (r.fin ? ' hasta ' + fF(r.fin) : '')).join(', '))}. Si alguno se sigue dando, ábralo con ✏️ y marque «Medicación permanente».</p>` : '') + (fut.length ? `<p>${esc(fut.map(r => r.nombre + ' empieza el ' + fF(r.inicio)).join(', '))}.</p>` : '') || 'Toque «Nuevo medicamento» y, si lo toma siempre, marque «Medicación permanente».'; })()}</div>`}</div></section>
  <section class="card"><header><div><h2>Calculadora de dosis</h2><p>Rangos pediátricos de referencia para ${kg ? fN(kg, 1) + ' kg y ' : ''}${esc(E.edadTexto(m))}</p></div></header><div class="f sugw"><label for="calcq">Medicamento</label><input id="calcq" data-sug="dlMed" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Ej.: paracetamol, amoxicilina, melatonina" autocomplete="off"><div class="sug" hidden></div></div><div id="calcr" style="margin-top:12px"></div><p class="note" style="margin-top:12px">Referencia orientativa de formularios pediátricos. La dosis exacta la indica su médico según la presentación y el cuadro clínico.</p></section></div>
  <section class="card" style="margin-top:16px"><header><div><h2>Línea de tiempo</h2><p>Últimos 12 meses</p></div></header>${gantt(p)}</section>
  <section class="card" style="margin-top:16px"><header><div><h2>Historial de medicamentos</h2><p>${hist.length} tratamientos finalizados</p></div></header>${tabla([['Medicamento'], ['Dosis'], ['Periodo'], ['Indicación'], ['']], hist.map(r => `<tr><td>${esc(r.nombre)}</td><td>${esc(E.dosisTxt(r))}${r.frecuencia && !E.horarioDe(r).length ? ' × ' + esc(r.frecuencia) + '/día' : ''}</td><td class="num">${fF(r.inicio)} → ${fF(r.fin)}</td><td>${esc(r.indicacion || '')}</td>${acciones(r).replace('<td class="acts">', `<td class="acts"><button class="ib" data-a="t-dar" data-v="${esc(r.id)}" data-k="" title="Registrar toma" aria-label="Registrar toma de ${esc(r.nombre)}">${ic('check')}</button>`)}</tr>`), 'Sin tratamientos anteriores.')}</section>${dlMed()}`;
  const q = $('#calcq'), out = $('#calcr');
  const calc = () => { const d = E.buscarMed(q.value); out.innerHTML = !q.value.trim() ? '' : d ? `<h3>${esc(d.n)}</h3><ul>${calcRef(d, kg, m).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="note">No está en la base local. Pregunte al asesor IA.</p>'; };
  q.addEventListener('input', calc);
}
const dlMed = () => '';
/* Buscador de sugerencias propio (el <datalist> de iPhone/iPad no busca dentro del nombre y se traba). */
const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fuentesSug = {
  dlMed: () => { const out = new Map(); ST.registros.filter(r => r.tipo === 'medicamento' && r.nombre).forEach(r => out.set(nrm(r.nombre), { v: r.nombre, t: 'ya registrado', b: nrm(r.nombre) })); R.MED.forEach(d => { if (!out.has(nrm(d.n))) out.set(nrm(d.n), { v: d.n, t: (d.al || []).slice(0, 3).join(', '), b: nrm([d.n, d.k, ...(d.al || [])].join(' ')) }); }); return [...out.values()]; },
  dlLab: () => LABS.map(x => ({ v: x, t: '', b: nrm(x) })),
};
function sugerir(inp) {
  const box = inp.parentElement.querySelector('.sug'), f = fuentesSug[inp.dataset.sug]; if (!box || !f) return;
  const q = nrm(inp.value).trim();
  if (!q) { box.hidden = true; box.innerHTML = ''; return; }
  const pal = q.split(/\s+/);
  const res = f().filter(x => pal.every(w => x.b.includes(w))).map(x => ({ ...x, s: x.b.startsWith(q) ? 0 : x.b.split(/[\s/(),-]+/).some(w => w.startsWith(pal[0])) ? 1 : 2 })).sort((a, b) => a.s - b.s || a.v.localeCompare(b.v)).slice(0, 8);
  box.innerHTML = res.length ? res.map(x => `<button type="button" data-sv="${esc(x.v)}">${esc(x.v)}${x.t ? `<small>${esc(x.t)}</small>` : ''}</button>`).join('') : `<div class="note" style="padding:8px 12px">No está en la lista: puede dejarlo escrito así y guardar.</div>`;
  box.hidden = false;
}
document.addEventListener('input', e => { const i = e.target; if (i.matches && i.matches('input[data-sug]')) sugerir(i); });
document.addEventListener('focusin', e => { const i = e.target; if (i.matches && i.matches('input[data-sug]') && i.value) sugerir(i); });
document.addEventListener('focusout', e => { const i = e.target; if (i.matches && i.matches('input[data-sug]')) setTimeout(() => { const b = i.parentElement && i.parentElement.querySelector('.sug'); if (b && !b.contains(document.activeElement)) b.hidden = true; }, 200); });
document.addEventListener('pointerdown', e => { const s = e.target.closest('.sug [data-sv]'); if (!s) return; e.preventDefault(); const i = s.closest('.sugw').querySelector('input[data-sug]'); i.value = s.dataset.sv; s.closest('.sug').hidden = true; i.dispatchEvent(new Event('input', { bubbles: true })); i.closest('.sugw').querySelector('.sug').hidden = true; });
function tabVac(p, el) {
  const v = E.vacunas(p, recsDe(p.id));
  const ch = f => ({ puesta: '<span class="chip ok">Aplicada</span>', pendiente: '<span class="chip att">Sin registro</span>', proxima: '<span class="chip info">Próxima</span>', futura: '<span class="chip">Futura</span>' }[f.estado]);
  el.innerHTML = `<section class="card"><header><div><h2>Esquema de vacunación</h2><p>${esc(v.esq.nota)}</p></div><div class="seg">${Object.entries(R.VAC).map(([k, x]) => `<button class="${(p.esquema || 'EC') === k ? 'on' : ''}" data-a="esquema" data-v="${k}">${esc(x.nombre.split(' ·')[0])}</button>`).join('')}</div></header>
  <div style="display:flex;justify-content:space-between;font-size:15px;margin-bottom:6px"><span>${v.ok} de ${v.debidas} dosis que corresponden a la edad están registradas</span><b class="num">${v.pct}%</b></div><div class="meter" style="margin-bottom:16px"><i style="width:${v.pct}%"></i></div>
  ${tabla([['Edad'], ['Vacuna'], ['Dosis'], ['Estado'], ['Aplicada'], ['']], v.filas.map(f => `<tr><td>${f.anual ? 'Anual desde ' + esc(E.edadTexto(f.edad)) : esc(E.edadDosis(f.edad))}</td><td>${esc(f.v.n)}</td><td>${f.anual ? 'Anual' : f.n + ' de ' + f.total}</td><td>${ch(f)}</td><td class="num">${f.rec ? fF(f.rec.fecha) + (f.rec.lugar ? `<div class="sub">${esc(f.rec.lugar)}</div>` : '') : ''}</td><td class="acts">${f.rec ? `<button class="ib" data-a="editar" data-v="${esc(f.rec.id)}" aria-label="Editar">${ic('edit')}</button>` : `<button class="btn sm" data-a="vacunar" data-v="${esc(f.v.c)}" data-n="${f.n || 1}">Registrar</button>`}</td></tr>`), '')}</section>
  <section class="card" style="margin-top:16px"><header><div><h2>Otras vacunas registradas</h2><p>Fuera del esquema seleccionado (campañas, viajes, COVID-19, hepatitis A, etc.)</p></div><button class="btn sm" data-a="nuevo" data-v="vacuna">${ic('plus', 16)} Agregar</button></header>${tabla([['Fecha'], ['Vacuna'], ['Dosis'], ['Lote / lugar'], ['']], ordDesc(v.otras).map(r => `<tr><td class="num">${fF(r.fecha)}</td><td>${esc(r.nombre || r.codigo)}</td><td>${esc(r.dosisN || '')}</td><td>${esc([r.lote, r.lugar].filter(Boolean).join(' · '))}</td>${acciones(r)}</tr>`), 'Ninguna.')}</section>`;
}
function tabCons(p, el) {
  const c = ordDesc(recsDe(p.id).filter(r => r.tipo === 'consulta'));
  const hoy = E.parse(E.hoyISO()), meses = [];
  for (let i = 23; i >= 0; i--) { const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); const n = c.filter(r => (r.fecha || '').slice(0, 7) === k).length; meses.push({ l: MESES[d.getMonth()] + (d.getMonth() === 0 ? ' ' + String(d.getFullYear()).slice(2) : ''), v: n, tip: MESES[d.getMonth()] + ' ' + d.getFullYear() + ': ' + n + ' consulta' + (n === 1 ? '' : 's') }); }
  el.innerHTML = `<section class="card"><header><div><h2>Consultas por mes</h2><p>Últimos 24 meses</p></div></header><div class="fig sm" id="figM"></div></section>
  <section class="card" style="margin-top:16px"><header><div><h2>Atenciones médicas</h2><p>${c.length} registros</p></div><button class="btn p sm" data-a="nuevo" data-v="consulta">${ic('plus', 16)} Nueva consulta</button></header>
  ${tabla([['Fecha'], ['Tipo'], ['Profesional'], ['Motivo y diagnóstico'], ['Tratamiento'], ['Próxima'], ['']], c.map(r => `<tr><td class="num">${fF(r.fecha)}</td><td>${esc(CLASE_C[r.clase] || '')}</td><td>${esc(r.medico || '')}${r.especialidad ? `<div class="sub">${esc(r.especialidad)}</div>` : ''}</td><td>${esc(r.motivo || '')}${r.diagnostico ? `<div class="sub">Dx: ${esc(r.diagnostico)}</div>` : ''}${r.notas ? `<div class="sub">${esc(r.notas)}</div>` : ''}</td><td>${esc(r.tratamiento || '')}</td><td class="num">${r.proxima ? fF(r.proxima) : ''}</td>${acciones(r)}</tr>`), 'Sin consultas registradas.')}</section>`;
  grafCol($('#figM'), { titulo: 'Consultas por mes', d: meses, vacio: 'Sin consultas en los últimos 24 meses.' });
}
const CLASE_K = { cronica: 'Crónica', aguda: 'Aguda', alergia: 'Alergia', neurodesarrollo: 'Neurodesarrollo', discapacidad: 'Discapacidad', cirugia: 'Cirugía / procedimiento', otro: 'Otro' };
function tabCond(p, el) {
  const c = recsDe(p.id).filter(r => r.tipo === 'condicion'), al = c.filter(r => r.clase === 'alergia'), ot = ordDesc(c.filter(r => r.clase !== 'alergia'), 'desde');
  const est = r => `<span class="chip ${r.estado === 'resuelta' ? 'ok' : r.estado === 'controlada' ? 'info' : 'att'}">${esc(r.estado || 'activa')}</span>`;
  el.innerHTML = `<div class="grid g2e"><section class="card"><header><div><h2>Alergias</h2><p>Se cruzan automáticamente con los medicamentos</p></div><button class="btn sm" data-a="nuevo" data-v="condicion" data-c="alergia">${ic('plus', 16)} Agregar</button></header>${tabla([['Alergia'], ['Reacción / gravedad'], ['Estado'], ['']], al.map(r => `<tr><td>${esc(r.nombre)}</td><td>${esc(r.severidad || '')}${r.notas ? `<div class="sub">${esc(r.notas)}</div>` : ''}</td><td>${est(r)}</td>${acciones(r)}</tr>`), 'Sin alergias registradas.')}</section>
  <section class="card"><header><div><h2>Condiciones y diagnósticos</h2><p>Crónicas, agudas, neurodesarrollo y procedimientos</p></div><button class="btn sm" data-a="nuevo" data-v="condicion">${ic('plus', 16)} Agregar</button></header>${tabla([['Condición'], ['Tipo'], ['Desde'], ['Estado'], ['']], ot.map(r => `<tr><td>${esc(r.nombre)}${r.notas ? `<div class="sub">${esc(r.notas)}</div>` : ''}</td><td>${esc(CLASE_K[r.clase] || '')}${r.severidad ? `<div class="sub">${esc(r.severidad)}</div>` : ''}</td><td class="num">${r.desde ? fF(r.desde) : ''}</td><td>${est(r)}</td>${acciones(r)}</tr>`), 'Sin condiciones registradas.')}</section></div>`;
}
function tabLab(p, el) {
  const l = ordDesc(recsDe(p.id).filter(r => r.tipo === 'laboratorio'));
  const fuera = r => { const v = +r.valor; return !isNaN(v) && ((r.min !== '' && r.min != null && v < +r.min) || (r.max !== '' && r.max != null && v > +r.max)); };
  el.innerHTML = `<section class="card"><header><div><h2>Resultados de laboratorio</h2><p>${l.length} resultados</p></div><button class="btn p sm" data-a="nuevo" data-v="laboratorio">${ic('plus', 16)} Nuevo resultado</button></header>${tabla([['Fecha'], ['Prueba'], ['Resultado', 'n'], ['Referencia', 'n'], ['Estado'], ['']], l.map(r => `<tr><td class="num">${fF(r.fecha)}</td><td>${esc(r.prueba)}${r.notas ? `<div class="sub">${esc(r.notas)}</div>` : ''}</td><td class="n">${esc(r.valor)} ${esc(r.unidad || '')}</td><td class="n">${r.min || r.max ? esc((r.min || '—') + '–' + (r.max || '—')) : ''}</td><td>${r.min || r.max ? (fuera(r) ? '<span class="chip att">Fuera de rango</span>' : '<span class="chip ok">En rango</span>') : ''}</td>${acciones(r)}</tr>`), 'Sin resultados. Puede subir el informe en Documentos y pedir al asesor IA que lo lea.')}</section>${labsCard(p)}`;
  labsGraficos(p);
}
const CATS = ['Vacunas', 'Receta', 'Laboratorio', 'Imagen / radiología', 'Informe médico', 'Consulta', 'Terapia', 'Escolar', 'Seguro', 'Otro'];
function tabDocs(p, el) {
  const ds = ordDesc(recsDe(p.id).filter(r => r.tipo === 'documento')), vis = V.docCat === 'Todos' ? ds : ds.filter(d => d.categoria === V.docCat);
  const puede = !!ST.assets;
  const th = d => (d.ctype || '').startsWith('image/') ? `<img src="${esc(burl(d.asset))}" alt="" loading="lazy">` : `<span style="color:var(--mut);text-align:center">${ic('file', 40)}<br><span class="note">${(d.ctype || '').includes('pdf') ? 'PDF' : 'Archivo'}</span></span>`;
  el.innerHTML = `${puede ? `<div class="drop" id="drop"><b style="color:var(--ink)">Arrastre aquí recetas, carnés, informes o resultados</b><br>Imágenes y PDF de hasta 20 MB<div style="margin-top:12px"><button class="btn p" data-a="subir">${ic('up')} Subir documentos</button></div></div>` : `<div class="banner">La carga de documentos está disponible al abrir esta aplicación en Claude como propietario o editor.</div>`}
  <section class="card"><header><div><h2>Documentos</h2><p>${ds.length} archivos${ST.img ? ' · el asesor IA puede leerlos y extraer vacunas, recetas y resultados' : ''}</p></div><div class="seg">${['Todos', ...CATS].filter(c => c === 'Todos' || ds.some(d => d.categoria === c)).map(c => `<button class="${V.docCat === c ? 'on' : ''}" data-a="doccat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div></header>
  ${vis.length ? `<div class="docs">${vis.map(d => `<div class="doc"><button class="th" data-a="verdoc" data-v="${esc(d.id)}" aria-label="Ver ${esc(d.titulo)}">${th(d)}</button><div class="bd"><b>${esc(d.titulo)}</b><small>${esc(d.categoria || 'Otro')} · ${fF(d.fecha)}</small>${d.ia ? `<small>${esc(d.ia.slice(0, 120))}${d.ia.length > 120 ? '…' : ''}</small>` : ''}</div><div class="ft">${ST.sample && ST.img && /image|pdf/.test(d.ctype || '') ? `<button class="ib" data-a="leerdoc" data-v="${esc(d.id)}" title="Leer con IA" aria-label="Leer con IA">${ic('scan')}</button>` : ''}<a class="ib" href="${esc(burl(d.asset))}" target="_blank" rel="noopener" aria-label="Abrir">${ic('eye')}</a><button class="ib" data-a="editar" data-v="${esc(d.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(d.id)}" aria-label="Eliminar">${ic('del')}</button></div></div>`).join('')}</div>` : '<div class="empty"><b>Sin documentos</b>Suba vacunas, recetas, informes, exámenes y cualquier papel médico.</div>'}</section>`;
  const dz = $('#drop');
  if (dz) { dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); }); dz.addEventListener('dragleave', () => dz.classList.remove('over')); dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); subirArchivos(p, e.dataTransfer.files); }); }
}
function tabDiario(p, el) {
  const d = ordDesc(recsDe(p.id).filter(r => r.tipo === 'diario'));
  const asd = p.tea && p.tea.dx;
  el.innerHTML = `${asd ? `<section class="card" style="margin-bottom:16px"><header><div><h2>Qué vigilar en TEA</h2><p>Informe clínico AAP 2020 · NICE CG128/CG170 · CDC</p></div></header><div class="grid g2e">${R.TEA.vigilar.map(([t, x]) => `<div><b>${esc(t)}</b><p class="note" style="margin:2px 0 0;font-size:14px">${esc(x)}</p></div>`).join('')}</div>${p.tea.estrategias || p.tea.desencadenantes ? `<div class="grid g2e" style="margin-top:14px">${p.tea.desencadenantes ? `<div class="al att"><span class="ic">!</span><div><b>Desencadenantes conocidos</b><p>${esc(p.tea.desencadenantes)}</p></div></div>` : ''}${p.tea.estrategias ? `<div class="al ok"><span class="ic">✓</span><div><b>Lo que la calma</b><p>${esc(p.tea.estrategias)}</p></div></div>` : ''}</div>` : ''}</section>` : ''}
  ${diarioCard(p)}
  <section class="card" style="margin-top:16px"><header><div><h2>Registros diarios</h2><p>${d.length} días registrados</p></div><button class="btn p sm" data-a="nuevo" data-v="diario">${ic('plus', 16)} Registrar día</button></header>${tabla([['Fecha'], ['Sueño', 'n'], ['Crisis', 'n'], ['Deposición'], ['Ánimo / apetito'], ['Terapia', 'n'], ['Notas'], ['']], d.map(r => `<tr><td class="num">${fF(r.fecha)}</td><td class="n">${r.sueno ? esc(r.sueno) + ' h' : ''}${r.despertares ? `<div class="sub">${esc(r.despertares)} despertares</div>` : ''}</td><td class="n">${esc(r.crisis || '0')}${r.autolesion ? '<div class="sub dn">autolesión</div>' : ''}${r.convulsion ? '<div class="sub dn">posible convulsión</div>' : ''}</td><td>${r.deposicion === 'si' ? 'Sí' + (r.bristol ? ' · Bristol ' + esc(r.bristol) : '') : r.deposicion === 'no' ? 'No' : ''}</td><td>${esc([r.animo ? 'Ánimo ' + r.animo + '/5' : '', r.apetito || ''].filter(Boolean).join(' · '))}</td><td class="n">${r.terapia ? esc(r.terapia) + ' min' : ''}</td><td>${esc(r.notas || '')}</td>${acciones(r)}</tr>`), 'Sin registros. Un minuto al día basta para detectar patrones.')}</section>`;
  diarioGraficos(p);
}
function tabDes(p, el) {
  const m = E.edadMeses(p.nacimiento), h = p.hitos || {};
  const herm = ST.perfiles.some(o => o.id !== p.id && o.tea && o.tea.dx);
  el.innerHTML = `${herm && !(p.tea && p.tea.dx) && m < 48 ? `<div class="al att" style="margin-bottom:16px"><span class="ic">!</span><div><b>Vigilancia reforzada por hermana con TEA</b><p>${esc(R.TEA.hermanos)}</p></div></div>` : ''}
  <section class="card"><header><div><h2>Hitos del desarrollo</h2><p>CDC «Aprenda los signos. Reaccione pronto» (2022): lo que hace el 75 % de los niños a cada edad. Marque lo que ya hace.</p></div></header>
  <div class="grid g2e">${R.HITOS.map(([e, l]) => `<div style="opacity:${e > m + 3 ? .55 : 1}"><h3 style="margin:8px 0 4px">${esc(E.edadTexto(e))}${e <= m ? '' : ' · próximo'}</h3>${l.map((x, i) => `<label class="hito"><input type="checkbox" data-a="hito" data-v="${e}-${i}" ${h[e + '-' + i] ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`).join('')}</div></section>
  <section class="card" style="margin-top:16px"><header><div><h2>Tamizajes</h2><p>AAP: tamizaje del desarrollo a los 9, 18 y 30 meses; M-CHAT-R/F de autismo a los 18 y 24 meses</p></div><button class="btn sm" data-a="editar-perfil">Registrar resultado</button></header><p>${p.mchat ? 'Último resultado registrado: <b>' + esc(p.mchat) + '</b>' : 'No hay resultados de tamizaje registrados.'}</p><p class="note">Si un hito no aparece o se pierde una habilidad, consulte pronto: la intervención temprana es más eficaz que esperar.</p></section>`;
}

/* ================= Asesor IA ================= */
function expediente(p) {
  const recs = recsDe(p.id), m = E.edadMeses(p.nacimiento), ms = E.mediciones(p, recs), v = E.vacunas(p, recs);
  const L = [];
  L.push(`PACIENTE: ${p.nombre} · sexo ${p.sexo === 'M' ? 'masculino' : 'femenino'} · nacimiento ${p.nacimiento} · edad ${E.edadTexto(m)}${(p.parto || {}).semanas ? ` · edad gestacional ${p.parto.semanas} semanas` : ''} · grupo sanguíneo ${p.sangre || 'no registrado'} · esquema de vacunación: ${v.esq.nombre}`);
  if (p.parto) L.push(`NACIMIENTO: peso ${p.parto.peso || '—'} g, talla ${p.parto.talla || '—'} cm, PC ${p.parto.pc || '—'} cm, Apgar ${p.parto.apgar || '—'}, parto ${p.parto.tipo || '—'}${p.parto.notas ? ', ' + p.parto.notas : ''}`);
  if (p.tea && p.tea.dx) L.push(`TRASTORNO DEL ESPECTRO AUTISTA: nivel ${p.tea.nivel || 'no indicado'}, diagnóstico ${p.tea.fechaDx || 'fecha no indicada'}, comunicación ${p.tea.comunicacion || '—'}, alimentación selectiva: ${p.tea.selectiva ? 'sí' : 'no'}, estudio genético hecho: ${p.tea.genetica ? 'sí' : 'no'}, perfil sensorial: ${p.tea.sensorial || '—'}, desencadenantes: ${p.tea.desencadenantes || '—'}, estrategias de calma: ${p.tea.estrategias || '—'}, terapias: ${p.tea.terapias || '—'}`);
  if (p.mchat) L.push('TAMIZAJE M-CHAT: ' + p.mchat);
  if (p.notas) L.push('NOTAS DEL PERFIL: ' + p.notas);
  L.push('\nMEDICIONES (OMS; percentil y z):');
  ms.slice(-30).forEach(x => L.push(`- ${x.fecha} (${E.edadTexto(x.m)}): ${[x.r.peso ? `peso ${x.r.peso} kg${x.wfa != null && x.m <= 120 ? ` ${E.pctTxt(x.wfa)} z${x.wfa.toFixed(2)}` : ''}` : '', x.r.talla ? `talla ${x.r.talla} cm ${x.hfa != null ? E.pctTxt(x.hfa) + ' z' + x.hfa.toFixed(2) : ''}` : '', x.imc ? `IMC ${x.imc.toFixed(1)} ${x.bmi != null ? E.pctTxt(x.bmi) + ' z' + x.bmi.toFixed(2) : ''}` : '', x.r.pc ? `PC ${x.r.pc} cm ${x.hc != null ? E.pctTxt(x.hc) : ''}` : '', x.r.temp ? `T ${x.r.temp} °C` : '', x.r.fc ? `FC ${x.r.fc}` : '', x.r.spo2 ? `SpO2 ${x.r.spo2}%` : '', x.r.pas ? `PA ${x.r.pas}/${x.r.pad || ''}` : '', x.r.notas || ''].filter(Boolean).join(', ')}`));
  if (!ms.length) L.push('- sin mediciones');
  const med = r => `${r.nombre}: ${E.dosisTxt(r) || '?'}${r.conc ? ` (concentración ${r.conc} mg/${r.unidad === 'gotas' ? 'gota' : 'mL'})` : ''}${r.continuo ? ' (uso permanente)' : ''} ${r.frecuencia ? r.frecuencia + ' veces/día' : 'frecuencia no indicada'}, vía ${r.via || '—'}, ${r.inicio || '?'} → ${r.fin || 'en curso'}${r.indicacion ? ', indicación: ' + r.indicacion : ''}${r.prescriptor ? ', prescribe ' + r.prescriptor : ''}`;
  L.push('\nMEDICACIÓN ACTIVA:'); const act = recs.filter(r => E.activo(r)); act.forEach(r => L.push('- ' + med(r))); if (!act.length) L.push('- ninguna');
  const prev = ordDesc(recs.filter(r => r.tipo === 'medicamento' && !E.activo(r)), 'inicio').slice(0, 20);
  if (prev.length) { L.push('MEDICACIÓN PREVIA:'); prev.forEach(r => L.push('- ' + med(r))); }
  const cond = recs.filter(r => r.tipo === 'condicion');
  L.push('\nCONDICIONES Y ALERGIAS:'); cond.forEach(r => L.push(`- [${CLASE_K[r.clase] || r.clase || ''}] ${r.nombre} · ${r.estado || 'activa'}${r.desde ? ' desde ' + r.desde : ''}${r.severidad ? ' · ' + r.severidad : ''}${r.notas ? ' · ' + r.notas : ''}`)); if (!cond.length) L.push('- ninguna registrada');
  L.push('\nVACUNAS REGISTRADAS:'); ordDesc(recs.filter(r => r.tipo === 'vacuna')).forEach(r => L.push(`- ${r.fecha}: ${r.nombre || r.codigo} dosis ${r.dosisN || '?'}`));
  L.push('Dosis del esquema sin registro para la edad: ' + (v.filas.filter(f => f.estado === 'pendiente' && !f.anual).map(f => `${f.v.n} dosis ${f.n}`).join('; ') || 'ninguna'));
  L.push('\nCONSULTAS (recientes primero):'); ordDesc(recs.filter(r => r.tipo === 'consulta')).slice(0, 25).forEach(r => L.push(`- ${r.fecha} [${CLASE_C[r.clase] || ''}] ${r.especialidad || ''} ${r.medico || ''}: motivo ${r.motivo || '—'}; dx ${r.diagnostico || '—'}; tto ${r.tratamiento || '—'}${r.notas ? '; ' + r.notas : ''}`));
  L.push('\nLABORATORIO:'); ordDesc(recs.filter(r => r.tipo === 'laboratorio')).slice(0, 40).forEach(r => L.push(`- ${r.fecha} ${r.prueba}: ${r.valor} ${r.unidad || ''} (ref ${r.min || '—'}–${r.max || '—'})`));
  const di = ordDesc(recs.filter(r => r.tipo === 'diario')).slice(0, 45);
  if (di.length) { L.push('\nDIARIO (últimos días):'); di.forEach(r => L.push(`- ${r.fecha}: sueño ${r.sueno || '—'} h, despertares ${r.despertares || 0}, crisis ${r.crisis || 0}${r.autolesion ? ', autolesión' : ''}${r.convulsion ? ', posible convulsión' : ''}, deposición ${r.deposicion || '—'}${r.bristol ? ' Bristol ' + r.bristol : ''}, ánimo ${r.animo || '—'}/5, apetito ${r.apetito || '—'}, terapia ${r.terapia || 0} min${r.notas ? ', ' + r.notas : ''}`)); }
  const docs = ordDesc(recs.filter(r => r.tipo === 'documento')).slice(0, 30);
  if (docs.length) { L.push('\nDOCUMENTOS:'); docs.forEach(r => L.push(`- ${r.fecha} [${r.categoria}] ${r.titulo}${r.ia ? ': ' + r.ia : ''}`)); }
  if (m < 72 && p.hitos) { const no = []; R.HITOS.forEach(([e, l]) => { if (e <= m) l.forEach((h, i) => { if (!p.hitos[e + '-' + i]) no.push(`${h} (${E.edadTexto(e)})`); }); }); L.push('\nHITOS NO MARCADOS PARA LA EDAD: ' + (no.join('; ') || 'ninguno')); }
  if (window.TERA) { const tx = TERA.expediente(p); if (tx) L.push(tx); }
  L.push('\nALERTAS DEL MOTOR AUTOMÁTICO:'); (AL[p.id] || []).filter(a => a.lvl !== 'ok').forEach(a => L.push(`- [${LV[a.lvl][0]}] ${a.cat}: ${a.t} — ${a.d || ''}`));
  const her = ST.perfiles.filter(o => o.id !== p.id);
  if (her.length) L.push('\nHERMANAS/OS: ' + her.map(o => `${o.nombre} (${E.edadTexto(E.edadMeses(o.nacimiento))}${o.tea && o.tea.dx ? ', TEA' : ''})`).join('; '));
  return L.join('\n');
}
const reglas = p => `Actúas como «Asesor médico familiar», un asistente de apoyo clínico en pediatría integrado en la historia clínica de una familia. Dominas pediatría general, farmacología pediátrica (dosis por kg y por edad, máximos, interacciones, ajustes), crecimiento y nutrición, vacunación, neurodesarrollo y trastorno del espectro autista (TEA).
Basa cada recomendación en guías reconocidas y nómbralas con su año cuando sea posible: OMS/OPS, MSP Ecuador (esquema nacional y guías de práctica clínica), AAP (Bright Futures; informe clínico de TEA 2020; fiebre en lactantes 2021; hipertensión 2017; TDAH 2019), CDC/ACIP, NICE (CG128, CG170, CG142, NG217), AEP (Pediamécum, Comité Asesor de Vacunas), AAN 2020 (insomnio en TEA), ESPGHAN/NASPGHAN, GINA, AASM, y formularios pediátricos (BNFc, Lexicomp).
Reglas:
1. Usa solo los datos del expediente; si falta un dato necesario, dilo y explica cómo obtenerlo. Nunca inventes valores.
2. Empieza cada hallazgo con una etiqueta: [BIEN], [ATENCIÓN] o [URGENTE].
3. En dosis: muestra el cálculo (mg/kg × peso, dosis diaria) y compáralo con el rango habitual y el máximo.
4. Si algo sugiere una emergencia (dificultad para respirar, convulsión de más de 5 minutos, deshidratación, fiebre en menor de 3 meses, decaimiento marcado, ingestión tóxica, ideación suicida), dilo primero: acudir a urgencias o llamar al ECU 911 (Ecuador) o al número de emergencias local.
5. En TEA, recuerda que los cambios de conducta pueden reflejar dolor o problemas médicos no comunicados; propone apoyos concretos (visuales, sensoriales, rutinas).
6. Escribe en español claro para una familia, con precisión médica. Usa encabezados con ### y listas con «- ». Sé concreto.
7. Termina con «### Fuentes» (guías citadas) y una línea final recordando que es orientación de apoyo y no sustituye la valoración del pediatra tratante.
Fecha de hoy: ${E.hoyISO()}.

EXPEDIENTE DE ${p.nombre.toUpperCase()}:
${expediente(p)}`;
function md(t) {
  const L = esc(t).split('\n'), o = []; let lista = null;
  const inl = s => s.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,]|$)/g, '$1<i>$2</i>').replace(/\[(BIEN|ATENCIÓN|URGENTE)\]/g, (x, k) => `<span class="chip ${k === 'BIEN' ? 'ok' : k === 'URGENTE' ? 'urg' : 'att'}">${k.charAt(0) + k.slice(1).toLowerCase()}</span>`);
  const cierra = () => { if (lista) { o.push(`</${lista}>`); lista = null; } };
  L.forEach(l => {
    const h = l.match(/^#{1,4}\s+(.*)/), li = l.match(/^\s*[-*•]\s+(.*)/), ol = l.match(/^\s*\d+[.)]\s+(.*)/);
    if (/^-{3,}\s*$/.test(l)) { cierra(); o.push('<hr>'); }
    else if (h) { cierra(); o.push(`<h4>${inl(h[1])}</h4>`); }
    else if (li) { if (lista !== 'ul') { cierra(); o.push('<ul>'); lista = 'ul'; } o.push(`<li>${inl(li[1])}</li>`); }
    else if (ol) { if (lista !== 'ol') { cierra(); o.push('<ol>'); lista = 'ol'; } o.push(`<li>${inl(ol[1])}</li>`); }
    else if (l.trim()) { cierra(); o.push(`<p>${inl(l)}</p>`); } else cierra();
  });
  cierra(); return o.join('');
}
const errIA = e => ({ no_key: 'Configure su clave de API de Anthropic para usar el asesor IA.', bad_key: 'La clave de API no es válida o no tiene saldo. Revísela en «Clave del asesor IA».', overloaded: 'El servicio de IA está saturado. Intente en unos minutos.', network: 'Sin conexión a internet: el asesor IA necesita conexión.', not_granted: 'El uso del asesor IA no fue autorizado en esta vista.', sampling_disabled: 'El asesor IA no está disponible para esta cuenta.', rate_limited: 'Se alcanzó el límite de uso por ahora. Intente más tarde.', session_expired: 'Su sesión expiró: vuelva a iniciar sesión en Claude.', refused: 'El asesor no pudo responder a esta consulta; reformúlela.', prompt_too_large: 'El expediente es demasiado grande para una sola consulta.', invalid_json: 'No se pudo interpretar la respuesta. Intente de nuevo.', image_rejected: 'La imagen no se pudo procesar; pruebe con otra foto.' }[e && e.code] || 'No se pudo completar la consulta. Intente de nuevo.');
const SUG = p => {
  const s = ['¿Cómo va su crecimiento según la OMS?', '¿Son correctas las dosis de sus medicamentos?', '¿Qué debo vigilar este mes?', 'Prepárame preguntas para el próximo control', '¿Qué vacunas le faltan y cuándo se aplican?'];
  if (p.tea && p.tea.dx) s.push('Plan de sueño adaptado para TEA', '¿Qué hacer ante una crisis o desregulación?', 'Cómo preparar una visita médica o al dentista');
  if (ST.perfiles.some(o => o.id !== p.id && o.tea && o.tea.dx) && !(p.tea && p.tea.dx)) s.push('¿Qué señales de autismo debo vigilar en ella?');
  return s;
};
function tabIA(p, el) {
  if (window.ASESOR && (V.asesor !== 'ia' || !ST.sample || (ST.disp && !SL().tieneClave()))) return ASESOR.tab(p, el);
  if (ST.disp && !SL().tieneClave()) { el.innerHTML = `<section class="card"><div class="empty"><b>Active el asesor médico IA</b>El asesor usa Claude, el modelo de IA de Anthropic, con su propia clave de API. La clave se guarda solo en este dispositivo. Mientras tanto, el motor automático sigue revisando crecimiento, dosis, vacunas y alertas de TEA en la pestaña Resumen.<div style="margin-top:14px"><button class="btn p" data-a="clave">${ic('ai', 16)} Configurar clave</button></div></div></section>`; return; }
  if (!ST.sample) { el.innerHTML = `<section class="card"><div class="empty"><b>Asesor IA no disponible en esta vista</b>El asesor funciona al abrir esta aplicación dentro de Claude (claude.ai o la app de Claude). Mientras tanto, el motor automático sigue revisando crecimiento, dosis, vacunas y alertas de TEA en la pestaña Resumen.</div></section>`; return; }
  const ch = ST.chats.find(c => c.id === p.id), msgs = (ch && ch.msgs) || [], inf = ST.informes.find(x => x.id === p.id), sm = ST.stream[p.id], sr = ST.stream[p.id + ':inf'];
  el.innerHTML = `<div class="grid g2"><section class="card"><header><div><h2>Asesor médico 24/7</h2><p>IA avanzada (Claude) con todo el expediente de ${esc(p.nombre)}</p></div><div style="display:flex;gap:6px">${msgs.length ? `<button class="btn sm ghost" data-a="borrarchat">Nueva</button>` : ''}${window.ASESOR ? '<button class="btn sm" data-a="as-modo" data-v="int">Asesor interno</button>' : ''}</div></header>
    <div class="chat" id="chat">${msgs.length ? '' : `<div class="sugs">${SUG(p).map(s => `<button data-a="sug">${esc(s)}</button>`).join('')}</div>`}${msgs.map(x => `<div class="msg ${x.r === 'u' ? 'u' : 'a md'}">${x.r === 'u' ? esc(x.c) : md(x.c)}</div>`).join('')}${sm ? `<div class="msg a md" id="strm">${sm.text ? md(sm.text) : '<span class="note">Analizando el expediente…</span>'}</div>` : ''}</div>
    <form class="ask" id="askf"><textarea id="q" placeholder="Escriba su consulta: síntomas, dudas de dosis, resultados, conducta…" rows="2" aria-label="Consulta"></textarea>${sm ? `<button type="button" class="btn" data-a="parar" data-v="${esc(p.id)}">${ic('stop')} Detener</button>` : `<button class="btn p" type="submit">${ic('send')} Enviar</button>`}</form>
    <p class="note" style="margin-top:10px">Orientación de apoyo basada en guías; no sustituye la valoración del pediatra. Ante una emergencia llame al ECU 911 o acuda a urgencias.</p></section>
  <section class="card"><header><div><h2>Revisión clínica completa</h2><p>${inf ? 'Última revisión: ' + esc(new Date(inf.t).toLocaleString('es')) : 'Análisis integral del expediente con el modelo más avanzado'}</p></div><button class="btn p sm" data-a="informe" ${sr ? 'disabled' : ''}>${ic('ai', 16)} ${inf ? 'Actualizar' : 'Generar'}</button></header>
    <div class="md" id="infbox">${sr ? (sr.text ? md(sr.text) : '<p class="note">Revisando crecimiento, medicación, vacunas y desarrollo… puede tardar hasta un minuto.</p>') : inf ? md(inf.texto) : '<div class="empty">Genere una revisión que indique qué está bien, qué requiere atención y qué vigilar.</div>'}</div></section></div>`;
  const c = $('#chat'); c && (c.scrollTop = c.scrollHeight);
  $('#askf').addEventListener('submit', e => { e.preventDefault(); enviar(p, $('#q').value); });
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(p, $('#q').value); } });
}
async function enviar(p, texto) {
  texto = (texto || '').trim(); if (!texto || ST.stream[p.id]) return;
  const ch = ST.chats.find(c => c.id === p.id) || { id: p.id, msgs: [] };
  const msgs = [...(ch.msgs || []), { r: 'u', c: texto, t: Date.now() }];
  const local = { id: p.id, msgs }; const i = ST.chats.findIndex(c => c.id === p.id); if (i >= 0) ST.chats[i] = local; else ST.chats.push(local);
  ST.stream[p.id] = { text: '' }; if ($('#q')) $('#q').value = ''; render();
  const ctl = new AbortController(); ST.ctl[p.id] = ctl;
  const turnos = [{ role: 'user', content: reglas(p) }, ...msgs.slice(-14).map(x => ({ role: x.r === 'u' ? 'user' : 'assistant', content: x.c }))];
  let res = '';
  try {
    const r = await ST.sample(turnos, { cache: false, signal: ctl.signal, modelTier: 'complex', onText: ({ text }) => { ST.stream[p.id].text = text; const s = $('#strm'); if (s) { s.innerHTML = md(text); const c = $('#chat'); c && (c.scrollTop = c.scrollHeight); } } });
    res = r.text + (r.truncated ? '\n\n_(Respuesta cortada por longitud; pida que continúe.)_' : '');
  } catch (e) { res = (e.text || '') + (e.code === 'cancelled' ? '' : '\n\n' + errIA(e)); }
  delete ST.stream[p.id];
  if (res.trim()) msgs.push({ r: 'a', c: res.trim(), t: Date.now() });
  await guardar('chats', { id: p.id, msgs: msgs.slice(-30) }).catch(() => { });
  render();
}
async function informe(p) {
  const k = p.id + ':inf'; if (ST.stream[k]) return;
  ST.stream[k] = { text: '' }; render();
  const pr = reglas(p) + `\n\nTAREA: Haz una revisión clínica completa de ${p.nombre} con estas secciones: ### Resumen · ### Lo que está bien · ### Requiere atención · ### Urgente (solo si aplica) · ### Crecimiento y nutrición · ### Medicación y dosis (con cálculos) · ### Vacunas · ### Desarrollo${p.tea && p.tea.dx ? ' y TEA' : ''} · ### Qué vigilar en las próximas semanas · ### Preguntas para el próximo control · ### Fuentes.`;
  try {
    const r = await ST.sample(pr, { cache: false, modelTier: 'complex', onText: ({ text }) => { ST.stream[k].text = text; const b = $('#infbox'); if (b) b.innerHTML = md(text); } });
    delete ST.stream[k];
    await guardar('informes', { id: p.id, texto: r.text, t: Date.now() }).catch(() => { });
  } catch (e) { delete ST.stream[k]; toast(errIA(e)); }
  render();
}

/* ================= Documentos ================= */
async function subirArchivos(p, files) {
  if (!ST.assets) { toast('La carga de archivos no está disponible en esta vista.'); return; }
  const lista = [...(files || [])]; if (!lista.length) return;
  let ok = 0;
  for (const f of lista) {
    toast('Subiendo ' + f.name + '…');
    try {
      const a = await ST.assets.upload(f);
      const cat = /vacun|carn/i.test(f.name) ? 'Vacunas' : /receta|rx/i.test(f.name) ? 'Receta' : /lab|exam|result/i.test(f.name) ? 'Laboratorio' : 'Otro';
      await guardar('registros', { id: uid('r'), pid: p.id, tipo: 'documento', titulo: f.name.replace(/\.[^.]+$/, ''), categoria: cat, fecha: E.hoyISO(), asset: a.id, ctype: a.contentType || f.type, tam: a.sizeBytes || f.size });
      ok++;
    } catch (e) { toast('No se pudo subir ' + f.name + (e && e.message ? ': ' + e.message : '')); }
  }
  if (ok) toast(ok + (ok === 1 ? ' documento guardado' : ' documentos guardados') + (ST.img ? '. Use «Leer con IA» para extraer los datos.' : '.'));
}
let pdfjs = null;
const cargarPdf = () => pdfjs ? Promise.resolve(pdfjs) : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/pdf.min.js'; s.onload = () => { pdfjs = window.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; res(pdfjs); }; s.onerror = rej; document.head.appendChild(s); });
async function paginasPdf(url, max) {
  const lib = await cargarPdf(), doc = await lib.getDocument(url).promise, out = [];
  for (let i = 1; i <= Math.min(doc.numPages, max); i++) {
    const pg = await doc.getPage(i), vp0 = pg.getViewport({ scale: 1 }), sc = Math.min(2, 1400 / Math.max(vp0.width, vp0.height)), vp = pg.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
    await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    out.push(await new Promise(r => cv.toBlob(r, 'image/jpeg', .88)));
  }
  return out;
}
const CAMPOS_IA = { vacuna: ['codigo', 'nombre', 'dosisN', 'fecha', 'lote', 'lugar'], medicamento: ['nombre', 'dosis', 'unidad', 'conc', 'frecuencia', 'via', 'inicio', 'fin', 'indicacion', 'prescriptor'], laboratorio: ['fecha', 'prueba', 'valor', 'unidad', 'min', 'max'], medida: ['fecha', 'peso', 'talla', 'pc', 'temp'], consulta: ['fecha', 'clase', 'medico', 'especialidad', 'motivo', 'diagnostico', 'tratamiento', 'proxima'], condicion: ['nombre', 'clase', 'estado', 'desde', 'severidad'] };
const resumenReg = r => ({ vacuna: () => `Vacuna ${r.nombre || r.codigo} · dosis ${r.dosisN || '?'} · ${r.fecha || 'sin fecha'}`, medicamento: () => `Medicamento ${r.nombre} · ${r.dosis || '?'} ${r.unidad || ''}${r.frecuencia ? ' × ' + r.frecuencia + '/día' : ''}`, laboratorio: () => `${r.prueba}: ${r.valor} ${r.unidad || ''} · ${r.fecha || ''}`, medida: () => `Medición ${r.fecha || ''}: ${[r.peso && r.peso + ' kg', r.talla && r.talla + ' cm', r.temp && r.temp + ' °C'].filter(Boolean).join(', ')}`, consulta: () => `Consulta ${r.fecha || ''} · ${r.motivo || r.diagnostico || ''}`, condicion: () => `${CLASE_K[r.clase] || 'Condición'}: ${r.nombre}` }[r.tipo] || (() => r.tipo))();
async function leerDoc(p, d) {
  abrirModal(`<header><h2>Leyendo «${esc(d.titulo)}»</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><div id="lect"><div class="loading" style="min-height:160px"><div><div class="spin"></div>Preparando el documento…</div></div></div>`);
  const ctl = new AbortController(); modalCierre = () => ctl.abort();
  try {
    const url = burl(d.asset);
    let imgs;
    if ((d.ctype || '').includes('pdf')) imgs = await paginasPdf(url, Math.min(ST.imgMax || 1, 5));
    else imgs = [await (await fetch(url)).blob()];
    if ($('#lect')) $('#lect').innerHTML = '<div class="loading" style="min-height:160px"><div><div class="spin"></div>El asesor está leyendo el documento… puede tardar hasta un minuto.</div></div>';
    const codigos = [...new Set(Object.values(R.VAC).flatMap(e => e.lista.map(v => v.c + ' = ' + v.n)))].join('; ');
    const pr = `Eres un asistente que lee documentos médicos pediátricos (recetas, carnés de vacunación, resultados de laboratorio, informes, epicrisis, certificados). Las imágenes adjuntas son el documento «${d.titulo}» de ${p.nombre} (${p.sexo === 'M' ? 'niño' : 'niña'} nacida el ${p.nacimiento}).
Devuelve SOLO un objeto JSON con esta forma:
{"resumen":"2 a 4 frases en español con lo clínicamente importante","fecha":"AAAA-MM-DD o null","categoria":"una de: ${CATS.join(', ')}","registros":[ ... ]}
Cada elemento de "registros" es uno de:
{"tipo":"vacuna","codigo":"uno de los códigos o OTRA","nombre":"texto","dosisN":1,"fecha":"AAAA-MM-DD","lote":"","lugar":""}
{"tipo":"medicamento","nombre":"","dosis":número,"unidad":"mg|mL|gotas|UI|g|mcg|puff|tableta","conc":número de mg por mL o por gota o null,"frecuencia":veces al día,"via":"","inicio":"AAAA-MM-DD","fin":"AAAA-MM-DD o null","indicacion":"","prescriptor":""}
{"tipo":"laboratorio","fecha":"AAAA-MM-DD","prueba":"","valor":"","unidad":"","min":"","max":""}
{"tipo":"medida","fecha":"AAAA-MM-DD","peso":kg,"talla":cm,"pc":cm,"temp":°C}
{"tipo":"consulta","fecha":"AAAA-MM-DD","clase":"control|enfermedad|urgencia|especialista|terapia|odontologia|hospitalizacion","medico":"","especialidad":"","motivo":"","diagnostico":"","tratamiento":"","proxima":"AAAA-MM-DD o null"}
{"tipo":"condicion","nombre":"","clase":"cronica|aguda|alergia|neurodesarrollo|discapacidad|cirugia|otro","estado":"activa|controlada|resuelta","desde":"AAAA-MM-DD","severidad":""}
Códigos de vacunas: ${codigos}.
Para la dosis de un jarabe en mL, pon la concentración en "conc" (por ejemplo 160 mg/5 mL = 32). Incluye solo datos legibles; no inventes. Si no hay datos estructurables, "registros":[].`;
    const out = await ST.sample.json(pr, { images: imgs, modelTier: 'complex', signal: ctl.signal });
    const regs = (Array.isArray(out && out.registros) ? out.registros : []).filter(r => r && CAMPOS_IA[r.tipo]).map(r => { const o = { tipo: r.tipo }; CAMPOS_IA[r.tipo].forEach(k => { if (r[k] != null && r[k] !== '' && typeof r[k] !== 'object') o[k] = String(r[k]).slice(0, 300); }); return o; });
    if (!$('#lect')) return;
    $('#lect').innerHTML = `<div class="md" style="margin-bottom:12px">${md(String(out && out.resumen || 'Sin resumen.'))}</div>${regs.length ? `<h3 style="margin-bottom:6px">Datos encontrados</h3><p class="note">Revise y marque lo que desea agregar al historial.</p>${regs.map((r, i) => `<label class="hito"><input type="checkbox" checked data-i="${i}"><span>${esc(resumenReg(r))}</span></label>`).join('')}` : '<p class="note">No se encontraron datos estructurables en el documento.</p>'}<footer><button class="btn" data-a="cerrar">Cerrar</button><button class="btn p" id="aplicar">${regs.length ? 'Guardar resumen y agregar seleccionados' : 'Guardar resumen'}</button></footer>`;
    $('#aplicar').onclick = async () => {
      const sel = [...document.querySelectorAll('#lect input[data-i]:checked')].map(x => regs[+x.dataset.i]);
      const upd = { ...d, ia: String(out.resumen || '').slice(0, 1500) };
      if (out.fecha && /^\d{4}-\d{2}-\d{2}$/.test(out.fecha)) upd.fecha = out.fecha;
      if (CATS.includes(out.categoria)) upd.categoria = out.categoria;
      cerrarModal();
      await guardar('registros', upd);
      for (const r of sel) { if (!r.fecha && r.tipo !== 'condicion' && r.tipo !== 'medicamento') r.fecha = upd.fecha; if (r.tipo === 'medicamento' && !r.inicio) r.inicio = upd.fecha; await guardar('registros', { ...r, id: uid('r'), pid: p.id, origen: d.id }); }
      toast(sel.length ? sel.length + ' registros agregados desde el documento.' : 'Resumen guardado.');
    };
  } catch (e) { if ($('#lect') && e.code !== 'cancelled') $('#lect').innerHTML = `<p>${esc(e.code ? errIA(e) : 'No se pudo leer el archivo.')}</p><footer><button class="btn" data-a="cerrar">Cerrar</button></footer>`; }
}
function verDoc(d) {
  const url = burl(d.asset), img = (d.ctype || '').startsWith('image/');
  abrirModal(`<header><h2>${esc(d.titulo)}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><p class="note">${esc(d.categoria || '')} · ${fF(d.fecha)}${d.tam ? ' · ' + fN(d.tam / 1024 / 1024, 2) + ' MB' : ''}</p>${d.ia ? `<div class="md">${md(d.ia)}</div>` : ''}${d.notas ? `<p>${esc(d.notas)}</p>` : ''}<div id="prev" style="margin-top:12px;text-align:center">${img ? `<img src="${esc(url)}" alt="${esc(d.titulo)}" style="max-width:100%;border-radius:10px">` : '<div class="spin"></div>'}</div><footer><a class="btn p" href="${esc(url)}" target="_blank" rel="noopener">${ic('eye')} Abrir original</a></footer>`);
  if ((d.ctype || '').includes('pdf')) paginasPdf(url, 1).then(b => { const pv = $('#prev'); if (pv && b[0]) pv.innerHTML = `<img src="${URL.createObjectURL(b[0])}" alt="Primera página" style="max-width:100%;border:1px solid var(--line);border-radius:10px">`; }).catch(() => { const pv = $('#prev'); if (pv) pv.innerHTML = '<p class="note">Use «Abrir original» para ver el PDF.</p>'; });
  else if (!img) $('#prev').innerHTML = '';
}

/* ================= Ficha ================= */
function fichaEmergencia(p) {
  const recs = recsDe(p.id), ms = E.mediciones(p, recs), uP = E.ultimo(ms, 'peso');
  const al = recs.filter(r => r.tipo === 'condicion' && r.clase === 'alergia' && r.estado !== 'resuelta').map(r => r.nombre + (r.severidad ? ' (' + r.severidad + ')' : ''));
  const co = recs.filter(r => r.tipo === 'condicion' && r.clase !== 'alergia' && r.estado !== 'resuelta').map(r => r.nombre);
  const me = recs.filter(r => E.activo(r)).map(r => `${r.nombre} ${E.dosisTxt(r)}${r.frecuencia && !E.horarioDe(r).length ? ' × ' + r.frecuencia + '/día' : ''}`.trim());
  const L = [`FICHA MÉDICA DE EMERGENCIA`, `Nombre: ${p.nombre}`, `Fecha de nacimiento: ${fF(p.nacimiento)} (${E.edadTexto(E.edadMeses(p.nacimiento))})`, `Grupo sanguíneo: ${p.sangre || 'no registrado'}`, `Peso: ${uP ? uP.r.peso + ' kg (' + fF(uP.fecha) + ')' : 'no registrado'}`, `ALERGIAS: ${al.join(', ') || 'ninguna conocida'}`, `Condiciones: ${co.join(', ') || 'ninguna registrada'}`, `Medicación actual: ${me.join('; ') || 'ninguna'}`];
  if (p.tea && p.tea.dx) L.push(`AUTISMO (TEA)${p.tea.nivel ? ' nivel ' + p.tea.nivel : ''}. Comunicación: ${p.tea.comunicacion || '—'}.`, `Sensibilidades: ${p.tea.sensorial || '—'}`, `Desencadenantes: ${p.tea.desencadenantes || '—'}`, `Cómo calmarla: ${p.tea.estrategias || '—'}`);
  L.push(`Pediatra: ${p.pediatra || '—'} ${p.telPediatra ? 'Tel. ' + p.telPediatra : ''}`.trim(), `Contacto de emergencia: ${p.contacto || '—'}`, `Seguro médico: ${p.seguro || '—'}`, `Emergencias Ecuador: ECU 911`);
  return L.join('\n');
}
function tabFicha(p, el) {
  const t = p.tea || {}, pa = p.parto || {};
  const fila = (k, v) => v ? `<tr><td style="color:var(--mut);width:42%">${k}</td><td>${esc(v)}</td></tr>` : '';
  el.innerHTML = `<div class="grid g2e"><section class="card"><header><div><h2>Datos del perfil</h2></div><div style="display:flex;gap:6px;flex-wrap:wrap">${ST.assets ? `<button class="btn sm" data-a="foto">Foto</button>` : ''}<button class="btn sm p" data-a="editar-perfil">${ic('edit', 16)} Editar</button></div></header><table>${fila('Nombre', p.nombre)}${fila('Nacimiento', fF(p.nacimiento))}${fila('Sexo', p.sexo === 'M' ? 'Masculino' : 'Femenino')}${fila('Grupo sanguíneo', p.sangre)}${fila('Esquema de vacunas', (R.VAC[p.esquema || 'EC'] || R.VAC.EC).nombre)}${fila('Edad gestacional', pa.semanas && pa.semanas + ' semanas')}${fila('Peso al nacer', pa.peso && pa.peso + ' g')}${fila('Talla al nacer', pa.talla && pa.talla + ' cm')}${fila('Perímetro cefálico al nacer', pa.pc && pa.pc + ' cm')}${fila('Apgar', pa.apgar)}${fila('Tipo de parto', pa.tipo)}${fila('Notas del nacimiento', pa.notas)}${fila('Pediatra', [p.pediatra, p.telPediatra].filter(Boolean).join(' · '))}${fila('Seguro', p.seguro)}${fila('Contacto de emergencia', p.contacto)}${t.dx ? fila('TEA', 'Nivel ' + (t.nivel || '—') + (t.fechaDx ? ' · diagnóstico ' + fF(t.fechaDx) : '')) + fila('Comunicación', t.comunicacion) + fila('Terapias', t.terapias) + fila('Perfil sensorial', t.sensorial) + fila('Desencadenantes', t.desencadenantes) + fila('Estrategias de calma', t.estrategias) + fila('Alimentación selectiva', t.selectiva ? 'Sí' : '') + fila('Estudio genético', t.genetica ? 'Realizado' : 'Pendiente') : ''}${fila('M-CHAT', p.mchat)}${fila('Notas', p.notas)}</table></section>
  <div class="grid" style="align-content:start"><section class="card"><header><div><h2>Ficha de emergencia</h2><p>Para escuela, cuidadores o urgencias</p></div><button class="btn sm" data-a="copiar">${ic('copy', 16)} Copiar</button></header><pre id="ficha" style="white-space:pre-wrap;font:14px/1.6 inherit;margin:0;background:var(--card2);padding:14px;border-radius:10px">${esc(fichaEmergencia(p))}</pre></section>
  <section class="card"><header><div><h2>Informe completo</h2><p>Historia clínica descargable para imprimir o llevar al médico</p></div>${ST.dl ? `<button class="btn sm p" data-a="pdf">${ic('down', 16)} PDF con gráficos</button><button class="btn sm" data-a="informe-html">HTML</button>` : ''}</header>${ST.dl ? '<p class="note">Archivo HTML que se abre en cualquier navegador y se puede imprimir o guardar como PDF.</p>' : '<p class="note">La descarga está disponible al abrir la aplicación en Claude.</p>'}</section>
  <section class="card"><header><div><h2>Eliminar perfil</h2><p>Borra el perfil y todos sus registros</p></div><button class="btn sm danger" data-a="borrar-perfil">${ic('del', 16)} Eliminar</button></header></section></div></div>`;
}
function informeHTML(p) {
  const recs = recsDe(p.id), ms = E.mediciones(p, recs), v = E.vacunas(p, recs), a = AL[p.id] || [];
  const t = (cab, filas) => filas.length ? `<table><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${filas.map(f => `<tr>${f.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>` : '<p>Sin registros.</p>';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Historia clínica · ${esc(p.nombre)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#10262b;max-width:900px;margin:30px auto;padding:0 20px}h1{font-size:26px;margin:0}h2{font-size:17px;border-bottom:2px solid #0a7a71;padding-bottom:4px;margin-top:28px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #dce5e6;padding:5px 6px;text-align:left;vertical-align:top}th{color:#566b70;font-weight:500}pre{white-space:pre-wrap;font:inherit;background:#f3f6f6;padding:12px;border-radius:8px}.n{color:#566b70}</style></head><body>
  <h1>${esc(p.nombre)}</h1><p class="n">Historia clínica pediátrica · generada el ${fF(E.hoyISO())} con Salud Familiar</p><pre>${esc(fichaEmergencia(p))}</pre>
  <h2>Alertas y estado clínico</h2>${t(['Nivel', 'Área', 'Hallazgo', 'Detalle'], a.map(x => [LV[x.lvl][0], x.cat, x.t, x.d || '']))}
  <h2>Crecimiento (patrones OMS)</h2>${t(['Fecha', 'Edad', 'Peso', 'Talla', 'IMC', 'PC'], ms.map(x => [fF(x.fecha), E.edadTexto(x.m), x.r.peso ? x.r.peso + ' kg ' + (x.wfa != null ? E.pctTxt(x.wfa) : '') : '', x.r.talla ? x.r.talla + ' cm ' + (x.hfa != null ? E.pctTxt(x.hfa) : '') : '', x.imc ? x.imc.toFixed(1) + ' ' + (x.bmi != null ? E.pctTxt(x.bmi) : '') : '', x.r.pc ? x.r.pc + ' cm' : '']))}
  <h2>Medicación</h2>${t(['Medicamento', 'Dosis', 'Desde', 'Hasta', 'Indicación'], ordDesc(recs.filter(r => r.tipo === 'medicamento'), 'inicio').map(r => [r.nombre, `${E.dosisTxt(r)}${r.frecuencia && !E.horarioDe(r).length ? ' × ' + r.frecuencia + '/día' : ''}`, fF(r.inicio), r.fin ? fF(r.fin) : 'en curso', r.indicacion || '']))}
  <h2>Vacunas (${esc(v.esq.nombre)})</h2>${t(['Fecha', 'Vacuna', 'Dosis', 'Lote / lugar'], ordDesc(recs.filter(r => r.tipo === 'vacuna')).map(r => [fF(r.fecha), r.nombre || r.codigo, r.dosisN || '', [r.lote, r.lugar].filter(Boolean).join(' · ')]))}
  <h2>Condiciones y alergias</h2>${t(['Condición', 'Tipo', 'Estado', 'Desde'], recs.filter(r => r.tipo === 'condicion').map(r => [r.nombre, CLASE_K[r.clase] || '', r.estado || 'activa', r.desde ? fF(r.desde) : '']))}
  <h2>Consultas</h2>${t(['Fecha', 'Tipo', 'Profesional', 'Motivo', 'Diagnóstico', 'Tratamiento'], ordDesc(recs.filter(r => r.tipo === 'consulta')).map(r => [fF(r.fecha), CLASE_C[r.clase] || '', [r.medico, r.especialidad].filter(Boolean).join(' · '), r.motivo || '', r.diagnostico || '', r.tratamiento || '']))}
  <h2>Laboratorio</h2>${t(['Fecha', 'Prueba', 'Resultado', 'Referencia'], ordDesc(recs.filter(r => r.tipo === 'laboratorio')).map(r => [fF(r.fecha), r.prueba, (r.valor || '') + ' ' + (r.unidad || ''), (r.min || '') + '–' + (r.max || '')]))}
  <h2>Documentos</h2>${t(['Fecha', 'Documento', 'Categoría', 'Resumen'], ordDesc(recs.filter(r => r.tipo === 'documento')).map(r => [fF(r.fecha), r.titulo, r.categoria || '', r.ia || '']))}
  <p class="n" style="margin-top:30px">Documento de apoyo generado a partir de los registros de la familia. Las alertas siguen guías de la OMS, AAP, CDC, NICE y MSP; no sustituyen la valoración médica.</p></body></html>`;
}

/* ================= Formularios ================= */
const FORMS = {
  medida: ['Medición y signos vitales', [['fecha', 'Fecha', 'date', 1], ['peso', 'Peso (kg)', 'num'], ['talla', 'Talla o longitud (cm)', 'num'], ['pc', 'Perímetro cefálico (cm)', 'num'], ['temp', 'Temperatura (°C)', 'num'], ['fc', 'Frecuencia cardíaca (lpm)', 'num'], ['spo2', 'Saturación de oxígeno (%)', 'num'], ['pas', 'Presión sistólica (mmHg)', 'num'], ['pad', 'Presión diastólica (mmHg)', 'num'], ['notas', 'Notas', 'area']]],
  medicamento: ['Medicamento', [['nombre', 'Medicamento', 'list', 1, 'dlMed'], ['indicacion', 'Indicación o motivo', 'text'], ['dosis', 'Dosis por toma', 'num'], ['unidad', 'Unidad', 'sel', 0, [['mg', 'mg'], ['mL', 'mL (jarabe o suspensión)'], ['cc', 'cc (igual que mL)'], ['gotas', 'gotas'], ['UI', 'UI'], ['g', 'g'], ['mcg', 'mcg'], ['puff', 'inhalaciones'], ['tableta', 'tabletas']]], ['conc', 'Concentración (mg por mL o por gota)', 'num'], ['frecuencia', 'Veces al día', 'num'], ['cadaH', 'Cada cuántas horas (receta)', 'num'], ['hora', 'Hora de la primera dosis', 'time'], ['continuo', 'Medicación permanente (uso continuo, sin fecha de fin; por ejemplo Keppra o risperidona)', 'chk'], ['horario', 'Dosis diferentes según la hora (opcional)', 'horario'], ['dias', 'Duración del tratamiento (días)', 'num'], ['via', 'Vía', 'sel', 0, [['oral', 'Oral'], ['inhalada', 'Inhalada'], ['topica', 'Tópica'], ['nasal', 'Nasal'], ['oftalmica', 'Oftálmica'], ['otica', 'Ótica'], ['rectal', 'Rectal'], ['IM', 'Intramuscular'], ['IV', 'Intravenosa'], ['SC', 'Subcutánea']]], ['prescriptor', 'Médico que la indicó', 'text'], ['inicio', 'Inicio', 'date', 1], ['fin', 'Fin (vacío si es continuo)', 'date'], ['notas', 'Notas', 'area']]],
  vacuna: ['Vacuna', [['codigo', 'Vacuna', 'vac', 1], ['nombre', 'Nombre comercial o descripción', 'text'], ['dosisN', 'Número de dosis', 'num'], ['fecha', 'Fecha de aplicación', 'date', 1], ['lote', 'Lote', 'text'], ['lugar', 'Lugar de aplicación', 'text'], ['notas', 'Reacciones u observaciones', 'area']]],
  consulta: ['Consulta o atención', [['fecha', 'Fecha', 'date', 1], ['clase', 'Tipo', 'sel', 1, Object.entries(CLASE_C)], ['medico', 'Médico o profesional', 'text'], ['especialidad', 'Especialidad', 'text'], ['motivo', 'Motivo', 'text'], ['diagnostico', 'Diagnóstico', 'text'], ['tratamiento', 'Tratamiento indicado', 'area'], ['proxima', 'Próxima cita', 'date'], ['notas', 'Notas', 'area']]],
  condicion: ['Condición, diagnóstico o alergia', [['nombre', 'Nombre', 'text', 1], ['clase', 'Tipo', 'sel', 1, Object.entries(CLASE_K)], ['estado', 'Estado', 'sel', 0, [['activa', 'Activa'], ['controlada', 'Controlada'], ['resuelta', 'Resuelta']]], ['desde', 'Desde', 'date'], ['severidad', 'Gravedad o reacción', 'text'], ['notas', 'Notas', 'area']]],
  laboratorio: ['Resultado de laboratorio', [['fecha', 'Fecha', 'date', 1], ['prueba', 'Prueba', 'list', 1, 'dlLab'], ['valor', 'Resultado', 'text', 1], ['unidad', 'Unidad', 'text'], ['min', 'Referencia mínima', 'num'], ['max', 'Referencia máxima', 'num'], ['notas', 'Notas', 'area']]],
  diario: ['Registro diario', [['fecha', 'Fecha', 'date', 1], ['sueno', 'Horas de sueño (24 h)', 'num'], ['despertares', 'Despertares nocturnos', 'num'], ['crisis', 'Crisis o desregulaciones', 'num'], ['deposicion', '¿Hizo deposición?', 'sel', 0, [['', '—'], ['si', 'Sí'], ['no', 'No']]], ['bristol', 'Escala de Bristol (1–7)', 'num'], ['apetito', 'Apetito', 'sel', 0, [['', '—'], ['bueno', 'Bueno'], ['regular', 'Regular'], ['malo', 'Malo']]], ['animo', 'Ánimo (1–5)', 'num'], ['terapia', 'Minutos de terapia', 'num'], ['autolesion', 'Hubo autolesión', 'chk'], ['convulsion', 'Posible convulsión o episodio de desconexión', 'chk'], ['notas', 'Notas (desencadenantes, lo que ayudó)', 'area']]],
  documento: ['Documento', [['titulo', 'Título', 'text', 1], ['categoria', 'Categoría', 'sel', 1, CATS.map(c => [c, c])], ['fecha', 'Fecha del documento', 'date'], ['notas', 'Notas', 'area']]]
};
const LABS = ['Hemoglobina', 'Hematocrito', 'Ferritina', 'Hierro sérico', 'Vitamina D (25-OH)', 'Vitamina B12', 'Zinc', 'Glucosa en ayunas', 'HbA1c', 'Colesterol total', 'Colesterol LDL', 'Colesterol HDL', 'Triglicéridos', 'TSH', 'T4 libre', 'Prolactina', 'TGO (AST)', 'TGP (ALT)', 'Creatinina', 'Sodio', 'Plaquetas', 'Leucocitos', 'Plomo en sangre', 'Ácido valproico (nivel)', 'Calcio', 'PCR', 'Examen de orina', 'Coproparasitario'];
const getP = (o, k) => k.split('.').reduce((a, x) => a == null ? a : a[x], o);
const setP = (o, k, v) => { const ks = k.split('.'); let a = o; ks.slice(0, -1).forEach(x => { a[x] = a[x] && typeof a[x] === 'object' ? a[x] : {}; a = a[x]; }); a[ks[ks.length - 1]] = v; };
function campo([k, l, t, req, op], val, p) {
  const id = 'f_' + k.replace(/\./g, '_'), v = val == null ? '' : val, rq = req ? ' required' : '', lb = `<label for="${id}">${esc(l)}${req ? ' *' : ''}</label>`;
  if (t === 'sect') return `<div class="sect">${esc(l)}</div>`;
  if (t === 'area') return `<div class="f w">${lb}<textarea id="${id}" name="${esc(k)}">${esc(v)}</textarea></div>`;
  if (t === 'chk') return `<label class="f chk"><input type="checkbox" id="${id}" name="${esc(k)}" ${v ? 'checked' : ''}> ${esc(l)}</label>`;
  if (t === 'sel') return `<div class="f">${lb}<select id="${id}" name="${esc(k)}"${rq}>${op.map(([a, b]) => `<option value="${esc(a)}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>`;
  if (t === 'vac') { const esq = R.VAC[(p && p.esquema) || 'EC'] || R.VAC.EC, otros = Object.values(R.VAC).flatMap(e => e.lista).filter(x => !esq.lista.some(y => y.c === x.c)); const vistos = new Set(); return `<div class="f">${lb}<select id="${id}" name="${esc(k)}" required><optgroup label="${esc(esq.nombre)}">${esq.lista.map(x => `<option value="${x.c}" ${v === x.c ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup><optgroup label="Otras">${otros.filter(x => !vistos.has(x.c) && vistos.add(x.c)).map(x => `<option value="${x.c}" ${v === x.c ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}<option value="COVID" ${v === 'COVID' ? 'selected' : ''}>COVID-19</option><option value="OTRA" ${v === 'OTRA' ? 'selected' : ''}>Otra (escriba el nombre)</option></optgroup></select></div>`; }
  if (t === 'horario') { const hz = Array.isArray(v) ? v : []; return `<div class="f w" id="${id}"><label>${esc(l)}</label><p class="note" style="margin:0 0 6px">Use esto si la dosis cambia durante el día (por ejemplo 10 gotas en la mañana, 10 en la tarde y 20 en la noche). Reemplaza «Dosis por toma», «Veces al día», «Cada cuántas horas» y «Hora de la primera dosis».</p><div class="hzs">${hz.map(x => filaHz(x)).join('')}</div><button type="button" class="btn sm" data-hz-add>${ic('plus', 16)} Agregar hora y dosis</button></div>`; }
  if (t === 'list') return `<div class="f sugw">${lb}<input id="${id}" name="${esc(k)}" data-sug="${op}" value="${esc(v)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"${rq}><div class="sug" hidden></div></div>`;
  return `<div class="f">${lb}<input id="${id}" name="${esc(k)}" type="${t === 'num' ? 'text' : t === 'date' ? 'date' : t === 'time' ? 'time' : 'text'}" ${t === 'num' ? 'inputmode="decimal" autocomplete="off"' : ''} value="${esc(v)}"${rq}></div>`;
}
const filaHz = (x = {}) => `<div class="hz"><input type="time" class="hz-h" aria-label="Hora" value="${esc(x.h || '')}"><input class="hz-d" inputmode="decimal" autocomplete="off" aria-label="Dosis" placeholder="Dosis" value="${esc(x.d || '')}"><button type="button" class="ib" data-hz-del aria-label="Quitar">${ic('x')}</button></div>`;
const leerHz = form => [...form.querySelectorAll('.hz')].map(f => ({ h: f.querySelector('.hz-h').value, d: f.querySelector('.hz-d').value.trim().replace(',', '.') })).filter(x => x.h && +x.d > 0).sort((a, b) => a.h < b.h ? -1 : 1);
const leerForm = (form, defs, base) => { const o = base || {}; defs.forEach(([k, , t]) => { if (t === 'sect') return; if (t === 'horario') { o[k] = leerHz(form); return; } const el = form.elements[k]; if (!el) return; setP(o, k, t === 'chk' ? el.checked : el.value.trim()); }); return o; };
function formRegistro(p, tipo, rec, pre) {
  const [tit, defs] = FORMS[tipo], nuevo = !rec, val = rec && tipo === 'medicamento' && rec.continuo == null && !rec.fin && !rec.dias && !rec.episodio ? { ...rec, continuo: true } : rec || { fecha: E.hoyISO(), inicio: E.hoyISO(), unidad: 'mg', via: 'oral', estado: 'activa', ...(pre || {}) };
  abrirModal(`<header><h2>${nuevo ? 'Nuevo registro: ' : 'Editar: '}${esc(tit.toLowerCase())}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><p class="note" style="margin:-8px 0 14px">${esc(p.nombre)} · ${esc(E.edadTexto(E.edadMeses(p.nacimiento)))}</p>
  <form id="frm"><div class="form">${defs.map(d => campo(d, getP(val, d[0]), p)).join('')}${tipo === 'medicamento' ? '<div class="check" id="dcheck"></div>' : ''}</div>${dlMed()}<datalist id="dlLab">${LABS.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
  const f = $('#frm');
  if (tipo === 'medicamento') {
    const cont = f.elements.continuo, ver = () => { ['f_dias', 'f_fin'].forEach(id => { const x = $('#' + id); if (x) x.closest('.f').style.display = cont.checked ? 'none' : ''; }); const hay = f.querySelectorAll('.hz').length > 0; ['f_dosis', 'f_frecuencia', 'f_cadaH', 'f_hora'].forEach(id => { const x = $('#' + id); if (x) x.closest('.f').style.display = hay ? 'none' : ''; }); };
    cont.addEventListener('change', ver);
    f.addEventListener('click', e => { const a = e.target.closest('[data-hz-add]'), d = e.target.closest('[data-hz-del]'); if (a) { const c = f.querySelector('.hzs'); if (!c.children.length) { const h0 = f.elements.hora.value, d0 = f.elements.dosis.value; c.insertAdjacentHTML('beforeend', filaHz({ h: h0 || '08:00', d: d0 })); } else c.insertAdjacentHTML('beforeend', filaHz()); ver(); c.lastElementChild.querySelector('.hz-h').focus(); } if (d) { d.closest('.hz').remove(); ver(); f.dispatchEvent(new Event('input')); } });
    ver();
    const ms = E.mediciones(p, recsDe(p.id)), uP = E.ultimo(ms, 'peso'), kg = uP ? +uP.r.peso : null, m = E.edadMeses(p.nacimiento);
    const chk = () => { const r = leerForm(f, defs, {}); r.tipo = 'medicamento'; const ev = E.evalDosis(r, p, kg, m); const d = E.buscarMed(r.nombre); $('#dcheck').innerHTML = !r.nombre ? '' : (ev.res.length ? ev.res.map(o => alertaHTML({ lvl: o.lvl, cat: 'Verificación', t: o.t })).join('') : '') + (d ? `<p class="note">Referencia para ${kg ? fN(kg, 1) + ' kg' : 'su edad'}: ${esc(calcRef(d, kg, m).slice(0, 3).join(' · '))}</p>` : '<p class="note">No reconocido en la base local; el asesor IA puede verificarlo.</p>'); };
    f.addEventListener('input', chk); chk();
  }
  if (tipo === 'vacuna') { const s = f.elements.codigo, n = f.elements.nombre; s.addEventListener('change', () => { if (!n.value || n.dataset.auto) { const o = s.options[s.selectedIndex]; n.value = s.value === 'OTRA' ? '' : o.text; n.dataset.auto = '1'; } }); if (!n.value && s.value !== 'OTRA') { n.value = s.options[s.selectedIndex].text; n.dataset.auto = '1'; } }
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const o = leerForm(f, defs, rec ? { ...rec } : { ...(pre || {}), id: uid('r'), pid: p.id, tipo });
    if (tipo === 'medicamento') { const hz = E.horarioDe(o); o.horario = hz; if (hz.length) { o.frecuencia = String(hz.length); o.cadaH = ''; o.hora = hz[0].h; o.dosis = String(Math.max(...hz.map(x => +x.d))); } }
    if (tipo === 'medicamento' && o.continuo) { o.dias = ''; o.fin = ''; if (+o.frecuencia > 0 && !(+o.cadaH > 0)) o.cadaH = String(Math.round(24 / +o.frecuencia * 10) / 10); if (!o.hora && (+o.cadaH > 0 || +o.frecuencia > 0)) o.hora = '08:00'; }
    if (tipo === 'medicamento') { if (+o.cadaH > 0 && !o.frecuencia) o.frecuencia = String(Math.round(24 / +o.cadaH * 10) / 10); if (+o.frecuencia > 0 && !(+o.cadaH > 0) && +o.dias > 0) o.cadaH = String(Math.round(24 / +o.frecuencia * 10) / 10); if (+o.dias > 0 && o.inicio && (!o.fin || (rec && (rec.dias !== o.dias || rec.inicio !== o.inicio)))) { const d = E.parse(o.inicio); d.setDate(d.getDate() + Math.ceil(+o.dias) - 1); o.fin = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); } if (+o.dias > 0 && !o.hora) o.hora = '08:00'; }
    if (tipo === 'vacuna' && !(+o.dosisN >= 1)) { const prev = recsDe(p.id).filter(r => r.tipo === 'vacuna' && r.codigo === o.codigo && r.id !== o.id && (r.fecha || '') <= (o.fecha || '')); o.dosisN = String(prev.length + 1); }
    if (tipo === 'medida' && !o.peso && !o.talla && !o.pc && !o.temp && !o.fc && !o.spo2 && !o.pas) { toast('Ingrese al menos un valor.'); return; }
    if (tipo === 'medida' && o.peso && +o.peso > 200) { toast('El peso va en kilogramos.'); return; }
    if (tipo === 'medicamento' && o.fin && o.inicio && o.fin < o.inicio) { toast('La fecha de fin no puede ser anterior al inicio.'); return; }
    cerrarModal(); await guardar('registros', o).catch(() => { });
    if (tipo === 'medicamento' && !E.activo(o)) { const hoy = E.hoyISO(); toast(o.inicio > hoy ? `Guardado. ${o.nombre} aparecerá como activo desde el ${fF(o.inicio)} (fecha de inicio).` : `Guardado en el historial: su fecha de fin (${fF(o.fin)}) ya pasó. Si se sigue dando, edítelo y corrija las fechas o la duración.`, 9000); } else toast('Guardado.');
  });
}
const PERFIL_F = [['nombre', 'Nombre', 'text', 1], ['nacimiento', 'Fecha de nacimiento', 'date', 1], ['sexo', 'Sexo', 'sel', 1, [['F', 'Femenino'], ['M', 'Masculino']]], ['sangre', 'Grupo sanguíneo', 'sel', 0, [['', '—'], ...['O+', 'O−', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−'].map(x => [x, x])]], ['esquema', 'Esquema de vacunación', 'sel', 0, Object.entries(R.VAC).map(([k, v]) => [k, v.nombre])],
  ['_', 'Nacimiento', 'sect'], ['parto.semanas', 'Edad gestacional (semanas)', 'num'], ['parto.peso', 'Peso al nacer (gramos)', 'num'], ['parto.talla', 'Talla al nacer (cm)', 'num'], ['parto.pc', 'Perímetro cefálico al nacer (cm)', 'num'], ['parto.apgar', 'Apgar (1 y 5 min)', 'text'], ['parto.tipo', 'Tipo de parto', 'sel', 0, [['', '—'], ['vaginal', 'Vaginal'], ['cesárea', 'Cesárea']]], ['parto.notas', 'Complicaciones, hospital, tamizaje neonatal', 'area'],
  ['_', 'Trastorno del espectro autista (TEA)', 'sect'], ['tea.dx', 'Tiene diagnóstico de TEA', 'chk'], ['tea.nivel', 'Nivel de apoyo (DSM-5)', 'sel', 0, [['', '—'], ['1', 'Nivel 1'], ['2', 'Nivel 2'], ['3', 'Nivel 3']]], ['tea.fechaDx', 'Fecha del diagnóstico', 'date'], ['tea.comunicacion', 'Comunicación', 'sel', 0, [['', '—'], ['verbal', 'Verbal'], ['pocas palabras', 'Pocas palabras'], ['no verbal', 'No verbal'], ['usa CAA', 'Usa comunicación aumentativa (CAA)']]], ['tea.terapias', 'Terapias actuales', 'text'], ['tea.sensorial', 'Perfil sensorial (ruidos, texturas, luces…)', 'text'], ['tea.desencadenantes', 'Desencadenantes conocidos', 'text'], ['tea.estrategias', 'Lo que la calma', 'text'], ['tea.selectiva', 'Alimentación selectiva', 'chk'], ['tea.genetica', 'Estudio genético realizado', 'chk'],
  ['_', 'Contactos y otros', 'sect'], ['pediatra', 'Pediatra', 'text'], ['telPediatra', 'Teléfono del pediatra', 'text'], ['seguro', 'Seguro médico', 'text'], ['contacto', 'Contacto de emergencia', 'text'], ['mchat', 'Resultado de tamizaje M-CHAT u otro', 'text'], ['notas', 'Notas generales', 'area']];
function formPerfil(p) {
  const nuevo = !p, v = p || { sexo: 'F', esquema: 'EC' };
  abrirModal(`<header><h2>${nuevo ? 'Nuevo perfil' : 'Editar perfil'}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><form id="frm"><div class="form">${PERFIL_F.map(d => campo(d, getP(v, d[0]), v)).join('')}</div><footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
  $('#frm').addEventListener('submit', async e => {
    e.preventDefault();
    const o = leerForm(e.target, PERFIL_F, p ? JSON.parse(JSON.stringify(p)) : { id: uid('p'), color: COLORES[ST.perfiles.length % COLORES.length], hitos: {} });
    if (o.nacimiento > E.hoyISO()) { toast('La fecha de nacimiento no puede ser futura.'); return; }
    cerrarModal();
    await guardar('perfiles', o).catch(() => { });
    if (nuevo && o.parto && (+o.parto.peso || +o.parto.talla)) await guardar('registros', { id: uid('r'), pid: o.id, tipo: 'medida', fecha: o.nacimiento, peso: +o.parto.peso ? String(+o.parto.peso / 1000) : '', talla: o.parto.talla || '', pc: o.parto.pc || '', notas: 'Datos al nacer' }).catch(() => { });
    if (nuevo) location.hash = o.id;
    toast(nuevo ? 'Perfil creado.' : 'Perfil actualizado.');
  });
}
function elegirTipo(p) {
  const T = [['medida', 'Peso, talla y signos vitales'], ['medicamento', 'Medicamento o tratamiento'], ['vacuna', 'Vacuna aplicada'], ['consulta', 'Consulta, urgencia o terapia'], ['condicion', 'Condición o alergia'], ['laboratorio', 'Resultado de laboratorio'], ['diario', 'Registro diario (sueño, conducta)'], ['documento', 'Subir documento']];
  abrirModal(`<header><h2>¿Qué desea registrar para ${esc(p.nombre)}?</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><div class="grid g2e">${T.map(([k, l]) => `<button class="btn" style="justify-content:flex-start;min-height:56px" data-a="${k === 'documento' ? 'subir' : 'nuevo'}" data-v="${k}">${esc(l)}</button>`).join('')}</div>`);
}

function formDrive() {
  const d = SL().drive; d.precargar();
  const e = d.est, con = d.conectado();
  abrirModal(`<header><h2>Google Drive</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
  <p>Guarda una copia de todos los perfiles, registros y documentos en la carpeta <b>Salud Familiar</b> de su Google Drive. Así puede abrir la aplicación en cualquier iPad, teléfono o computadora y ver los mismos datos.</p>
  ${d.cid() ? '' : `<div class="f" style="margin:12px 0"><label for="g_id">ID de cliente OAuth de Google</label><input id="g_id" autocomplete="off" placeholder="…apps.googleusercontent.com"></div><p class="note">Se crea una sola vez en console.cloud.google.com (vea las instrucciones del README).</p>`}
  ${con ? `<p class="note">Estado: ${esc(estDrive())}${e.error ? ' · ' + esc(e.error) : ''}</p>` : ''}
  <p class="note">La aplicación solo puede ver los archivos que ella misma crea en su Drive. Los cambios se suben solos mientras la sesión de Google está activa (una hora); después, toque «Sincronizar ahora».</p>
  <footer>${con ? '<button class="btn" id="g_off">Desconectar</button>' : ''}<button class="btn" data-a="cerrar">Cerrar</button><button class="btn p" id="g_go">${con ? 'Sincronizar ahora' : 'Conectar con Google Drive'}</button></footer>`);
  const off = $('#g_off'); if (off) off.onclick = () => { d.desconectar(); cerrarModal(); toast('Google Drive desconectado. Los datos siguen en este dispositivo.'); };
  $('#g_go').onclick = async () => {
    const i = $('#g_id'); if (i) { const v = i.value.trim(); if (!/\.apps\.googleusercontent\.com$/.test(v)) { toast('Pegue el ID de cliente que termina en .apps.googleusercontent.com'); return; } d.guardarId(v); await d.precargar(); formDrive(); toast('ID guardado. Toque «Conectar con Google Drive».'); return; }
    cerrarModal(); await d.sincronizar(true);
    if (d.est.estado === 'ok') toast('Sincronizado con Google Drive.'); else if (d.est.estado === 'error') toast('Google Drive: ' + d.est.error);
  };
}
function formClave() {
  const L = SL(); if (!L) return;
  abrirModal(`<header><h2>Asesor médico IA</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
  <form id="frmk"><p>El asesor usa Claude (Anthropic). Cree una clave en <b>console.anthropic.com</b> → <i>API Keys</i>, cargue saldo y péguela aquí.</p>
  <div class="f" style="margin:12px 0"><label for="k_api">Clave de API</label><input id="k_api" type="password" autocomplete="off" placeholder="${L.tieneClave() ? 'Clave guardada · escriba otra para cambiarla' : 'sk-ant-…'}"></div>
  <p class="note">La clave se guarda solo en este navegador y se envía únicamente a api.anthropic.com. Las consultas llevan el expediente de la niña a Anthropic para generar la respuesta.</p>
  <footer>${L.tieneClave() ? '<button type="button" class="btn" id="k_del">Quitar clave</button>' : ''}<button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
  const del = $('#k_del'); if (del) del.onclick = () => { L.guardarClave(''); cerrarModal(); toast('Clave eliminada.'); render(); };
  $('#frmk').addEventListener('submit', e => { e.preventDefault(); const k = $('#k_api').value.trim(); if (!k) { cerrarModal(); return; } if (!/^sk-ant-/.test(k)) { toast('La clave debe empezar con sk-ant-'); return; } L.guardarClave(k); cerrarModal(); toast('IA avanzada activada: está en la pestaña Asesor.'); render(); });
}

/* ================= Respaldo ================= */
async function exportar() {
  if (!ST.dl) { toast('La descarga está disponible al abrir la aplicación en Claude.'); return; }
  const data = JSON.stringify({ app: 'salud-familiar', version: 1, exportado: new Date().toISOString(), perfiles: ST.perfiles, registros: ST.registros, chats: ST.chats, informes: ST.informes }, null, 1);
  try { await ST.dl.save({ filename: 'salud-familiar-respaldo-' + E.hoyISO() + '.json', data }); toast('Respaldo descargado.'); } catch (e) { if (e.code !== 'declined') toast('No se pudo descargar el respaldo.'); }
}
async function importar(file) {
  let d; try { d = JSON.parse(await file.text()); } catch (e) { toast('El archivo no es un respaldo válido.'); return; }
  if (!d || !Array.isArray(d.perfiles) || !Array.isArray(d.registros)) { toast('El archivo no es un respaldo de Salud Familiar.'); return; }
  const ok = await preguntar('Importar respaldo', `Se importarán ${d.perfiles.length} perfiles y ${d.registros.length} registros. Los elementos con el mismo identificador se reemplazan.`, 'Importar', false);
  if (!ok) return;
  const okId = x => x && typeof x.id === 'string' && /^[A-Za-z0-9_.~:@+-]{1,120}$/.test(x.id);
  let n = 0;
  for (const col of ['perfiles', 'registros', 'chats', 'informes']) for (const x of (d[col] || []).filter(okId)) { await guardar(col, x).catch(() => { }); n++; if (n % 25 === 0) toast('Importando… ' + n); }
  toast('Importación completa: ' + n + ' elementos.');
}

/* ================= Eventos ================= */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, p = perfil(V.pid);
  if (b.tagName === 'INPUT' && a !== 'hito') return;
  if (a.startsWith('t-') && window.TRAT) { await TRAT.accion(a, v, b, p); return; }
  if (a.startsWith('x-') && window.TERA) { await TERA.accion(a, v, b, p); return; }
  if (a.startsWith('as-') && window.ASESOR) { await ASESOR.accion(a, v, b, p); return; }
  switch (a) {
    case 'nuevo-perfil': formPerfil(); break;
    case 'editar-perfil': p && formPerfil(p); break;
    case 'cerrar': cerrarModal(); break;
    case 'tab': V.tab = v; render(); window.scrollTo({ top: 0 }); break;
    case 'ind': V.ind = v; render(); break;
    case 'lvl': V.lvl = v; render(); break;
    case 'doccat': V.docCat = v; render(); break;
    case 'registrar': p && elegirTipo(p); break;
    case 'nuevo': if (p) { cerrarModal(); formRegistro(p, v, null, b.dataset.c ? { clase: b.dataset.c } : null); } break;
    case 'vacunar': p && formRegistro(p, 'vacuna', null, { codigo: v, dosisN: b.dataset.n }); break;
    case 'editar': { const r = ST.registros.find(x => x.id === v); if (r && p) formRegistro(p, r.tipo, r); break; }
    case 'eliminar': { const r = ST.registros.find(x => x.id === v); if (r && await preguntar('Eliminar registro', '¿Eliminar este registro de forma permanente?', 'Eliminar')) { await borrar('registros', r.id); if (r.tipo === 'documento' && r.asset && ST.assets && !ST.registros.some(x => x.id !== r.id && x.asset === r.asset)) ST.assets.delete(r.asset).catch(() => { }); toast('Eliminado.'); } break; }
    case 'esquema': if (p) { await guardar('perfiles', { ...p, esquema: v }); } break;
    case 'hito': if (p) { const h = { ...(p.hitos || {}) }; if (b.checked) h[v] = true; else delete h[v]; await guardar('perfiles', { ...p, hitos: h }); } break;
    case 'subir': cerrarModal(); if (!ST.assets) { toast('La carga de archivos está disponible al abrir la aplicación en Claude.'); break; } $('#fileIn').click(); break;
    case 'verdoc': { const d = ST.registros.find(x => x.id === v); d && verDoc(d); break; }
    case 'leerdoc': { const d = ST.registros.find(x => x.id === v); d && p && leerDoc(p, d); break; }
    case 'sug': p && enviar(p, b.textContent); break;
    case 'parar': ST.ctl[v] && ST.ctl[v].abort(); break;
    case 'borrarchat': if (p && await preguntar('Nueva conversación', 'Se borrará el historial de esta conversación.', 'Borrar')) await borrar('chats', p.id); break;
    case 'informe': p && informe(p); break;
    case 'copiar': { const t = $('#ficha').textContent; try { await navigator.clipboard.writeText(t); toast('Ficha copiada.'); } catch (er) { const r = document.createRange(); r.selectNodeContents($('#ficha')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Texto seleccionado: cópielo con el menú del sistema.'); } break; }
    case 'informe-html': if (p && ST.dl) { try { await ST.dl.save({ filename: 'historia-clinica-' + E.norm(p.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + E.hoyISO() + '.html', data: informeHTML(p) }); toast('Informe descargado.'); } catch (er) { if (er.code !== 'declined') toast('No se pudo descargar.'); } } break;
    case 'foto': $('#photoIn').click(); break;
    case 'borrar-perfil': if (p && await preguntar('Eliminar perfil', `Se eliminará el perfil de ${p.nombre} y todos sus registros (${recsDe(p.id).length}). Esta acción no se puede deshacer. Le sugerimos exportar un respaldo antes.`, 'Eliminar todo')) { for (const r of recsDe(p.id)) await borrar('registros', r.id); await borrar('chats', p.id); await borrar('informes', p.id); await borrar('perfiles', p.id); location.hash = 'familia'; toast('Perfil eliminado.'); } break;
    case 'exportar': exportar(); break;
    case 'clave': formClave(); break;
    case 'pdf': if (p && window.formPDF) formPDF(p, v || 'completo'); break;
    case 'drive': formDrive(); break;
    case 'ajustes': abrirModal(`<header><h2>Ajustes y respaldos</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><div class="ajm">${$('#foot').innerHTML}</div>`); break;
    case 'drive-sync': if (ST.disp) { const d = SL().drive; if (!d.cid()) formDrive(); else d.sincronizar(true); } break;
    case 'importar': $('#importIn').click(); break;
  }
});
$('#fileIn').addEventListener('change', e => { const p = perfil(V.pid); if (p) subirArchivos(p, e.target.files); e.target.value = ''; });
$('#importIn').addEventListener('change', e => { const f = e.target.files[0]; if (f) importar(f); e.target.value = ''; });
$('#photoIn').addEventListener('change', async e => { const f = e.target.files[0], p = perfil(V.pid); e.target.value = ''; if (!f || !p || !ST.assets) return; try { toast('Subiendo foto…'); const a = await ST.assets.upload(f); await guardar('perfiles', { ...p, foto: a.id }); toast('Foto actualizada.'); } catch (er) { toast('No se pudo subir la foto.'); } });
document.addEventListener('click', e => { const g = e.target.closest('[data-tabgo]'); if (!g) return; if (g.getAttribute('href') === '#' + V.pid) { V.tab = g.dataset.tabgo; render(); } else V.irTab = g.dataset.tabgo; }, true);
const ruta = () => { const h = decodeURIComponent(location.hash.slice(1)); const nuevo = h && h !== 'familia' ? h : null; if (nuevo !== V.pid) { V.pid = nuevo; V.tab = V.irTab || 'resumen'; V.irTab = null; V.lvl = 'todas'; V.docCat = 'Todos'; } render(); };
window.addEventListener('hashchange', ruta);
ruta();
if (window.instalarPDF) window.instalarPDF({ E, R, ST, fF, fN, recsDe, IND, graficoCrec, graficoPct, grafLinea, grafCol, ordDesc, CLASE_K, CLASE_C, MESES, abrirModal, ic, esc, $, toast, AL: () => AL });
if (window.instalarTera) window.instalarTera({ E, fF, fN, recsDe, grafLinea, abrirModal, cerrarModal, ic, esc, $, toast, guardar, borrar, uid, preguntar, formRegistro });
if (window.instalarAsesor) window.instalarAsesor({ E, R, ST, V, AL: () => AL, fF, fN, recsDe, esc, ic, md, guardar, borrar, calcRef, toast, $, render });
if (window.instalarTrat) window.instalarTrat({ E, ST, V, fF, fN, recsDe, grafLinea, abrirModal, cerrarModal, ic, esc, $, toast, guardar, borrar, uid, preguntar, render, formRegistro });
iniciar();
}
