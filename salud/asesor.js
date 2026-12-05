/* Salud Familiar: asesor médico interno (gratuito, sin IA, funciona sin conexión).
   Combina el expediente de cada niña con reglas de guías clínicas (guias.js, refs.js, engine.js)
   y con la base de temas de salud de MedlinePlus en español (conocimiento/temas.json),
   que GitHub actualiza automáticamente dos veces al día. */
window.instalarAsesor = function (S) {
  'use strict';
  const { E, R, ST, fF, fN, recsDe, esc, ic, md, guardar, borrar, calcRef, toast, $ } = S;
  const G = window.GUIAS;
  const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hoyISO = () => E.hoyISO();
  const meses = f => f ? E.dias(f, hoyISO()) / 30.44 : null;
  const sumaMes = (f, n) => { const d = E.parse(f); d.setMonth(d.getMonth() + Math.round(n)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const tiene = (txt, ws) => { const t = nrm(txt); return (ws || []).some(w => t.includes(nrm(w))); };
  // Coincidencia al inicio de palabra (evita que «tos» coincida con «medicamentos»).
  const enPal = (t, w) => { w = nrm(w).trim(); return !!w && (' ' + t.replace(/[^a-z0-9ñ]+/g, ' ') + ' ').includes(' ' + w.replace(/[^a-z0-9ñ]+/g, ' ')); };
  const CH = { ok: 'ok', venc: 'urg', pend: 'att', prox: 'info' };

  /* ---------- Datos de la niña ---------- */
  function ctx(p) {
    const recs = recsDe(p.id), m = E.edadMeses(p.nacimiento), ms = E.mediciones(p, recs);
    const uP = E.ultimo(ms, 'peso'), kg = uP ? +uP.r.peso : null;
    const ub = [...ms].reverse().find(x => x.bmi != null), imcP = ub ? E.pct(ub.bmi) : null;
    const meds = recs.filter(r => E.activo(r)).map(r => ({ r, d: E.buscarMed(r.nombre) }));
    const conds = recs.filter(r => r.tipo === 'condicion' && r.estado !== 'resuelta');
    return { p, recs, m, ms, kg, uP, imcP, meds, conds };
  }
  // Última evidencia de un control: laboratorio, consulta, terapia, medición o vacuna.
  function evidencia(c, it) {
    const out = [];
    c.recs.forEach(r => {
      if (it.lab && r.tipo === 'laboratorio' && tiene(r.prueba + ' ' + (r.notas || ''), it.lab)) out.push(r.fecha);
      if (it.lab && r.tipo === 'documento' && tiene((r.titulo || '') + ' ' + (r.nombre || '') + ' ' + (r.ia || ''), it.lab)) out.push(r.fecha);
      if (it.cons && r.tipo === 'consulta' && tiene([r.especialidad, r.motivo, r.diagnostico, r.medico, r.notas, r.clase].join(' '), it.cons)) out.push(r.fecha);
      if (it.ter && (r.tipo === 'terapia') && tiene(r.disciplina + ' ' + (r.nombre || ''), it.ter)) out.push(r.inicio || r.fecha);
      if (it.ter && r.tipo === 'sesion' && tiene(r.disciplina || '', it.ter)) out.push(r.fecha);
      if (it.ter && r.tipo === 'consulta' && r.clase === 'terapia' && tiene([r.especialidad, r.motivo].join(' '), it.ter)) out.push(r.fecha);
      if (it.med && r.tipo === 'medida' && r[it.med] != null && r[it.med] !== '') out.push(r.fecha);
      if (it.vac && r.tipo === 'vacuna' && r.codigo === it.vac) out.push(r.fecha);
    });
    return out.filter(Boolean).sort().pop() || null;
  }
  function estadoItem(c, it, inicio) {
    const ult = evidencia(c, it), dm = ult ? meses(ult) : null;
    if (it.cada === 0) return ult ? { st: 'ok', t: 'Registrado el ' + fF(ult) } : { st: 'pend', t: 'Sin registro en el expediente' };
    if (!ult) {
      if (inicio && it.primero && meses(inicio) < it.primero) return { st: 'prox', t: 'Toca hacia el ' + fF(sumaMes(inicio, it.primero)) };
      return { st: 'pend', t: 'Sin registro en el expediente' };
    }
    if (dm > it.cada + 0.5) return { st: 'venc', t: 'Último el ' + fF(ult) + ' (hace ' + Math.round(dm) + ' meses; se recomienda cada ' + it.cada + ')' };
    return { st: 'ok', t: 'Último el ' + fF(ult) + ' · próximo hacia el ' + fF(sumaMes(ult, it.cada)) };
  }
  const prop = (d, c) => { const [t, v] = c.split(':'); return t === 'k' ? d.k === v : t === 'g' ? d.g === v : !!d[v]; };
  function controlesMed(c) {
    const out = [];
    c.meds.filter(x => x.d).forEach(x => G.MONITOREO.filter(g => g.si.some(s => prop(x.d, s))).forEach(g => out.push({ x, g, items: g.c.map(it => ({ it, e: estadoItem(c, it, x.r.inicio) })) })));
    return out;
  }
  function planes(c) {
    const out = [];
    const txtC = c.conds.map(r => r.nombre + ' ' + (r.notas || '')).join(' | ');
    G.PLANES.forEach(pl => {
      const d = pl.detecta, por = [];
      if (d.tea && c.p.tea && c.p.tea.dx) por.push('perfil TEA' + (c.p.tea.nivel ? ' nivel ' + c.p.tea.nivel : ''));
      if (d.palabras && tiene(' ' + txtC + ' ', d.palabras)) por.push('condición registrada');
      const mg = c.meds.filter(x => x.d && ((d.grupos || []).includes(x.d.g) || (d.claves || []).includes(x.d.k)));
      if (mg.length) por.push('medicamento: ' + mg.map(x => x.r.nombre).join(', '));
      if (d.imc && c.imcP != null && c.imcP >= d.imc) por.push('IMC en ' + E.pctTxt(E.mediciones(c.p, c.recs).filter(x => x.bmi != null).pop().bmi));
      if (!por.length) return;
      const items = pl.items.filter(it => !(it.desdeMeses && c.m < it.desdeMeses) && !(it.imcMin && !(c.imcP >= it.imcMin))).map(it => ({ it, e: estadoItem(c, it) }));
      out.push({ pl, por, items });
    });
    return out;
  }

  /* ---------- Revisión clínica completa ---------- */
  const fila = (n, e) => `<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:7px 0;border-top:1px solid var(--line)"><div style="min-width:0">${esc(n)}<div class="note">${esc(e.t)}</div></div><span class="chip ${CH[e.st]}" style="flex:none">${{ ok: 'Al día', venc: 'Vencido', pend: 'Pendiente', prox: 'Próximo' }[e.st]}</span></div>`;
  function revision(p) {
    const c = ctx(p), al = (S.AL()[p.id] || []);
    const urg = al.filter(a => a.lvl === 'urg'), att = al.filter(a => a.lvl === 'att'), ok = al.filter(a => a.lvl === 'ok');
    const cm = controlesMed(c), pls = planes(c);
    const pend = cm.flatMap(x => x.items).concat(pls.flatMap(x => x.items)).filter(x => x.e.st === 'venc' || x.e.st === 'pend').length;
    const alerta = a => `<div style="padding:7px 0;border-top:1px solid var(--line)"><b>${esc(a.t)}</b>${a.d ? `<div class="note">${esc(a.d)}</div>` : ''}<div class="note" style="font-size:12px">${esc(a.cat || '')}${a.src ? ' · ' + esc(a.src) : ''}</div></div>`;
    let h = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">${urg.length ? `<span class="chip urg">${urg.length} urgente${urg.length > 1 ? 's' : ''}</span>` : ''}<span class="chip ${att.length ? 'att' : 'ok'}">${att.length} para revisar</span><span class="chip ${pend ? 'att' : 'ok'}">${pend} control${pend === 1 ? '' : 'es'} pendiente${pend === 1 ? '' : 's'}</span><span class="chip ok">${ok.length} en orden</span></div>`;
    if (urg.length) h += `<h3 style="color:var(--urg)">Urgente</h3>${urg.map(alerta).join('')}`;
    if (att.length) h += `<h3 style="margin-top:14px">Requiere atención</h3>${att.map(alerta).join('')}`;
    if (cm.length) h += `<h3 style="margin-top:14px">Controles por sus medicamentos</h3>` + cm.map(x => `<div style="margin:8px 0 4px"><b>${esc(x.x.r.nombre)}</b> <span class="note">· ${esc(x.g.ref)}</span></div>${x.items.map(y => fila(y.it.n, y.e)).join('')}${x.g.vigilar ? `<p class="note" style="margin:6px 0 0"><b>Vigilar en casa:</b> ${esc(x.g.vigilar)}</p>` : ''}`).join('');
    if (pls.length) h += `<h3 style="margin-top:14px">Seguimiento por condición</h3>` + pls.map(x => `<div style="margin:10px 0 4px"><b>${esc(x.pl.n)}</b> <span class="note">· detectado por ${esc(x.por.join(', '))} · ${esc(x.pl.ref)}</span></div>${x.items.map(y => fila(y.it.n, y.e)).join('')}${x.pl.consejos.length ? `<details style="margin-top:6px"><summary class="note" style="cursor:pointer">Recomendaciones de la guía (${x.pl.consejos.length})</summary><ul style="margin:6px 0 0 18px">${x.pl.consejos.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}${x.pl.alarma.length ? `<p class="note" style="margin:6px 0 0"><b style="color:var(--urg)">Consultar pronto si:</b> ${esc(x.pl.alarma.join(' · '))}</p>` : ''}`).join('');
    if (ok.length) h += `<details style="margin-top:14px"><summary style="cursor:pointer"><b>Lo que está en orden (${ok.length})</b></summary>${ok.map(alerta).join('')}</details>`;
    h += `<p class="note" style="margin-top:14px">Para marcar un control como hecho, regístrelo: los análisis en <b>Laboratorio</b>, las citas con su especialidad en <b>Consultas</b> y las terapias en <b>Terapias y conducta</b>. El asesor lo detecta solo.</p>`;
    return h;
  }

  /* ---------- Base de conocimiento (MedlinePlus en español, actualizada por GitHub) ---------- */
  let KB = null, KBp = null;
  const cargarKB = () => KBp || (KBp = fetch('conocimiento/temas.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null).then(j => { KB = j && Array.isArray(j.temas) ? j : { temas: [] }; KB.idx = KB.temas.map(t => ({ t, ti: nrm(t.t), al: nrm((t.a || []).join(' ')), gr: nrm((t.g || []).join(' ')), r: nrm(t.r) })); return KB; }));
  const STOP = new Set('que como cual cuales donde cuando para por con sin una uno unos unas los las del las ella ellas ellos esta este esto estan tiene tengo hay hija hijo nina nino mi mis su sus le les lo la el de en es y o a al se si no me te muy mas pero porque sobre puede pueden debo debe hacer hace darle dar tomar toma'.split(' '));
  const tokens = q => nrm(q).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.length > 6 ? w.slice(0, w.length - 2) : w);
  async function buscarKB(q, n = 3) {
    const kb = await cargarKB(), tk = tokens(q); if (!tk.length || !kb.idx.length) return [];
    return kb.idx.map(x => { let s = 0; tk.forEach(w => { if (x.ti.includes(w)) s += 6; else if (x.al.includes(w)) s += 4; if (x.gr.includes(w)) s += 1; if (x.r.includes(w)) s += 1; }); if (tk.every(w => x.ti.includes(w) || x.al.includes(w))) s += 5; return { x, s }; }).filter(y => y.s >= 6).sort((a, b) => b.s - a.s).slice(0, n).map(y => y.x.t);
  }

  /* ---------- Responder preguntas ---------- */
  function medsEn(q, c) {
    const t = ' ' + nrm(q).replace(/[^a-z0-9ñ ]/g, ' ') + ' ', out = new Map();
    R.MED.forEach(d => { if ([d.k, d.n.split(/[ /(]/)[0], ...(d.al || [])].some(w => w && nrm(w).length >= 4 && t.includes(nrm(w).slice(0, Math.max(4, nrm(w).length - 1))))) out.set(d.k, { d, r: c.meds.find(x => x.d && x.d.k === d.k)?.r }); });
    c.meds.forEach(x => { const ws = nrm(x.r.nombre).split(/\s+/).filter(w => w.length >= 5); if (ws.some(w => t.includes(w.slice(0, 5)))) out.set(x.d ? x.d.k : x.r.id, { d: x.d, r: x.r }); });
    return [...out.values()];
  }
  function interacciones(lista) {
    const ds = lista.filter(x => x.d), res = [];
    R.INTER.forEach(([a, b, lvl, t]) => { const A = ds.filter(x => prop(x.d, a)), B = ds.filter(x => prop(x.d, b)); const par = A.flatMap(x => B.filter(y => y.d.k !== x.d.k).map(y => [x, y]))[0]; if (par) res.push({ lvl, t, par: (par[0].r ? par[0].r.nombre : par[0].d.n) + ' + ' + (par[1].r ? par[1].r.nombre : par[1].d.n) }); });
    const g = {}; ds.forEach(x => { if (x.d.g) (g[x.d.g] = g[x.d.g] || []).push(x.r ? x.r.nombre : x.d.n); });
    if ((g.aine || []).length > 1) res.push({ lvl: 'att', t: 'Dos antiinflamatorios a la vez no se recomiendan.', par: g.aine.join(' + ') });
    if ((g.benzo || []).length > 1) res.push({ lvl: 'att', t: 'Dos benzodiacepinas a la vez: más sedación.', par: g.benzo.join(' + ') });
    return res;
  }
  const NIV = { urg: '🔴', att: '🟠', info: '🔵', ok: '🟢' };
  async function responder(p, q) {
    const c = ctx(p), t = nrm(q), partes = [], nombre = p.nombre.split(' ')[0];
    const edad = E.edadTexto(c.m), peso = c.kg ? fN(c.kg, 1) + ' kg' : 'sin peso registrado';
    let triado = false;
    // 1) Signos de alarma
    const tri = G.TRIAJE.map(x => ({ x, s: x.palabras.filter(w => enPal(t, w)).length })).filter(y => y.s).sort((a, b) => b.s - a.s).slice(0, 2);
    tri.forEach(({ x }) => {
      triado = true;
      const u = x.urg(c.m), pr = x.pronto(c.m);
      partes.push(`### ${x.titulo}\n**Vaya a urgencias o llame al ECU 911 si:**\n${u.map(s => '- ' + s).join('\n')}${pr.length ? `\n\n**Consulte con el pediatra en el día si:**\n${pr.map(s => '- ' + s).join('\n')}` : ''}${x.casa.length ? `\n\n**Mientras tanto, en casa:**\n${x.casa.map(s => '- ' + s).join('\n')}` : ''}`);
      if (x.k === 'fiebre' && c.kg) { const pa = R.MED.find(d => d.k === 'paracetamol'), ib = R.MED.find(d => d.k === 'ibuprofeno'); partes.push(`**Antitérmicos para ${nombre} (${peso}, ${edad}):**\n` + [pa, ib].filter(Boolean).map(d => `- ${d.n}: ${calcRef(d, c.kg, c.m).slice(0, 3).join(' · ')}`).join('\n')); }
      if (x.k === 'convulsion') { const rescate = c.meds.find(y => y.d && (y.d.k === 'midazolam' || y.d.k === 'diazepam')); partes.push(rescate ? `${nombre} tiene registrado **${rescate.r.nombre}** como medicamento activo: úselo según el plan de crisis del neurólogo.` : `No hay medicamento de rescate registrado para ${nombre}. Si el neurólogo le indicó uno (por ejemplo midazolam bucal), regístrelo en Medicación.`); }
    });
    // 2) Medicamentos mencionados
    const mm = medsEn(q, c), quiereDosis = /dosis|cuant|mg\b|ml\b|gotas|cc\b|puedo dar|le doy|darle|maxim/.test(t), quiereInter = /interacc|junto|mezcl|combin|a la vez|al mismo tiempo|con lo que toma|con sus medic/.test(t);
    if (quiereInter || mm.length >= 2) {
      const lista = [...mm]; if (/con lo que toma|con sus medic|interacc/.test(t) || mm.length < 2) c.meds.forEach(x => { if (!lista.some(y => (y.d && x.d && y.d.k === x.d.k) || y.r === x.r)) lista.push(x); });
      const res = interacciones(lista);
      partes.push(`### Interacciones\nRevisé: ${lista.map(x => x.r ? x.r.nombre : x.d.n).join(', ') || 'sin medicamentos'}.\n` + (res.length ? res.map(r => `- ${NIV[r.lvl] || ''} **${r.par}:** ${r.t}`).join('\n') : '- No encontré interacciones conocidas en la base del asesor entre estos medicamentos. La base no es exhaustiva: confírmelo con el médico o farmacéutico.'));
    }
    mm.slice(0, 3).forEach(({ d, r }) => {
      if (!d) { partes.push(`### ${r.nombre}\nNo está en la base de medicamentos del asesor, así que no puedo verificar su dosis. Revise que el nombre esté bien escrito (el buscador de Medicación sugiere el nombre correcto).`); return; }
      const lin = [];
      if (r) { const ev = E.evalDosis(r, p, c.kg, c.m); lin.push(`**Lo que tiene registrado:** ${E.dosisTxt(r)}${r.frecuencia && !E.horarioDe(r).length ? ' × ' + r.frecuencia + ' al día' : ''}${r.indicacion ? ' · ' + r.indicacion : ''}.`); ev.res.forEach(o => lin.push(`${NIV[o.lvl] || ''} ${o.t}`)); }
      const ref = calcRef(d, c.kg, c.m); if (ref.length && (quiereDosis || !r)) lin.push(`**Referencia para ${nombre} (${peso}, ${edad}):**\n${ref.map(s => '- ' + s).join('\n')}`);
      const mon = G.MONITOREO.filter(g => g.si.some(s => prop(d, s)));
      mon.forEach(g => { if (g.c.length) lin.push(`**Controles que piden las guías** (${g.ref}): ${g.c.map(x => x.n + (x.cada ? ' cada ' + x.cada + ' meses' : '')).join('; ')}.`); if (g.vigilar) lin.push(`**Vigilar:** ${g.vigilar}`); });
      if (!mon.length && d.mon && !ref.some(x => x.includes(d.mon))) lin.push(`**Vigilar:** ${d.mon}`);
      lin.push(`[Ficha del medicamento en MedlinePlus](https://vsearch.nlm.nih.gov/vivisimo/cgi-bin/query-meta?v%3Aproject=medlineplus-spanish&query=${encodeURIComponent(d.n.split(' ')[0])})`);
      partes.push(`### ${d.n}\n${lin.join('\n\n')}`);
    });
    // 3) Temas del expediente
    if (/crec|peso|talla|altura|estatura|percentil|imc|gord|flac|obes|delgad/.test(t)) {
      const ms = c.ms, u = ms[ms.length - 1];
      const ga = (S.AL()[p.id] || []).filter(a => a.cat === 'Crecimiento');
      partes.push(`### Crecimiento de ${nombre}\n` + (u ? ['wfa', 'hfa', 'bmi', 'hc'].map(k => { const x = [...ms].reverse().find(y => y[k] != null); return x ? `- ${{ wfa: 'Peso para la edad', hfa: 'Talla para la edad', bmi: 'IMC para la edad', hc: 'Perímetro cefálico' }[k]}: **${E.pctTxt(x[k])}** (${fF(x.fecha)})` : ''; }).filter(Boolean).join('\n') + '\n\n' + ga.map(a => `${NIV[a.lvl] || ''} ${a.t}${a.d ? ': ' + a.d : ''}`).join('\n') : 'No hay mediciones. Registre peso y talla para evaluar su crecimiento con las curvas de la OMS.'));
    }
    if (/vacun/.test(t)) {
      const v = E.vacunas(p, c.recs), pend = v.filas.filter(f => f.estado === 'pendiente' && !f.anual), prox = v.filas.filter(f => f.estado === 'proxima');
      partes.push(`### Vacunas de ${nombre}\n${v.ok} de ${v.debidas} dosis que corresponden a su edad están registradas (${v.pct}%).` + (pend.length ? `\n\n**Sin registro:**\n${pend.slice(0, 12).map(f => `- ${f.v.n} (dosis ${f.n})`).join('\n')}` : '') + (prox.length ? `\n\n**Próximas:**\n${prox.map(f => `- ${f.v.n} (dosis ${f.n})`).join('\n')}` : '') + '\n\nSi ya las recibió, regístrelas con su fecha (están en el carné) para que dejen de figurar como pendientes.');
    }
    const plQ = G.PLANES.filter(pl => [pl.n, ...(pl.detecta.palabras || [])].some(w => nrm(w).trim().length >= 4 && t.includes(nrm(w).trim().slice(0, 6))));
    plQ.slice(0, 2).forEach(pl => { const est = planes(c).find(x => x.pl.k === pl.k); partes.push(`### ${pl.n}\n*${pl.ref}*\n\n` + (pl.items.length ? `**Controles recomendados:**\n${pl.items.map(it => { const e = est && est.items.find(y => y.it === it); return `- ${it.n}${it.cada ? ' (cada ' + it.cada + ' meses)' : ''}${e ? ' — ' + { ok: '✓ ', venc: '⚠ ', pend: '• ', prox: '' }[e.e.st] + e.e.t : ''}`; }).join('\n')}\n\n` : '') + (pl.consejos.length ? `**Recomendaciones:**\n${pl.consejos.map(s => '- ' + s).join('\n')}\n\n` : '') + (pl.alarma.length ? `**Consultar pronto si:** ${pl.alarma.join(' · ')}` : '')); });
    if (/control|falta|pendient|revision|resumen|como esta|que le toca|chequeo|que debo/.test(t) && !partes.length) {
      const cm = controlesMed(c), pls = planes(c), al = (S.AL()[p.id] || []).filter(a => a.lvl === 'urg' || a.lvl === 'att');
      const pend = [...cm.flatMap(x => x.items.map(y => ({ n: y.it.n + ' (' + x.x.r.nombre + ')', e: y.e }))), ...pls.flatMap(x => x.items.map(y => ({ n: y.it.n + ' (' + x.pl.n + ')', e: y.e })))].filter(y => y.e.st === 'venc' || y.e.st === 'pend');
      partes.push(`### Lo que le falta a ${nombre}\n` + (al.length ? al.map(a => `- ${NIV[a.lvl]} **${a.t}**${a.d ? ': ' + a.d : ''}`).join('\n') + '\n' : '') + (pend.length ? pend.map(y => `- ${y.e.st === 'venc' ? '⚠' : '•'} ${y.n}: ${y.e.t}`).join('\n') : '') + (!al.length && !pend.length ? 'No encontré controles pendientes ni alertas. ¡Todo en orden según lo registrado!' : '') + '\n\nLa revisión completa está en el panel «Revisión clínica».');
    }
    // 4) Temas de salud (MedlinePlus)
    const temas = await buscarKB(q, partes.length ? 2 : 3);
    if (temas.length) partes.push(`### Información de salud (MedlinePlus, Biblioteca Nacional de Medicina de EE. UU.)\n` + temas.map(x => `**[${x.t}](${x.u})**\n${x.r.length > 600 ? x.r.slice(0, 600).replace(/\s\S*$/, '') + '…' : x.r}`).join('\n\n'));
    if (!partes.length) {
      const kb = await cargarKB();
      partes.push(`No encontré una respuesta para eso en mi base. Puedo ayudarle con:\n- **Signos de alarma**: «tiene fiebre de 38,5», «convulsionó 3 minutos», «vomita mucho».\n- **Medicamentos**: «dosis de paracetamol», «qué vigilar con risperidona», «interacciones de sus medicamentos».\n- **Su expediente**: «qué controles le faltan», «cómo va su crecimiento», «vacunas pendientes».\n- **Condiciones**: «autismo», «epilepsia», «TDAH», «asma», «estreñimiento».` + (kb.temas.length ? `\n- **Temas de salud**: ${kb.temas.length} temas de MedlinePlus en español (escriba el nombre de una enfermedad o síntoma).` : ''));
    }
    partes.push(`---\n*Asesor interno: reglas de guías clínicas y el expediente de ${nombre}; no es un médico y no reemplaza la consulta.${triado ? ' ' + G.EMERG.replace(/\*\*/g, '') : ''}*`);
    return partes.join('\n\n');
  }

  /* ---------- Pestaña ---------- */
  const SUGS = p => { const c = ctx(p), n = p.nombre.split(' ')[0], s = ['¿Qué controles le faltan?', '¿Cómo va su crecimiento?', 'Vacunas pendientes']; c.meds.slice(0, 2).forEach(x => s.push(x.d ? `¿Qué vigilar con ${x.d.n.split(' ')[0].toLowerCase()}?` : `Dosis de ${x.r.nombre}`)); if (c.meds.length > 1) s.push('Interacciones de sus medicamentos'); s.push(`${n} tiene fiebre de 38,5`); if (p.tea && p.tea.dx) s.push('Recomendaciones para autismo'); return s.slice(0, 7); };
  const chatId = p => p.id + ':int';
  function tab(p, el) {
    const ch = ST.chats.find(c => c.id === chatId(p)), msgs = (ch && ch.msgs) || [], conClave = !!(ST.disp && window.SALUD_LOCAL && SALUD_LOCAL.tieneClave && SALUD_LOCAL.tieneClave());
    el.innerHTML = `<div class="grid g2"><section class="card"><header><div><h2>Asesor médico interno</h2><p>Gratis y sin internet: guías clínicas aplicadas al expediente de ${esc(p.nombre)}${KB && KB.fecha ? ` · temas de salud actualizados el ${esc(fF(KB.fecha))}` : ''}</p></div><div style="display:flex;gap:6px">${msgs.length ? `<button class="btn sm ghost" data-a="as-borrar">${ic('del', 16)} Nueva</button>` : ''}${conClave ? '<button class="btn sm" data-a="as-modo" data-v="ia">IA avanzada</button>' : ''}</div></header>
      <div class="chat" id="aschat">${msgs.length ? '' : `<div class="sugs">${SUGS(p).map(s => `<button data-a="as-sug">${esc(s)}</button>`).join('')}</div>`}${msgs.map(x => `<div class="msg ${x.r === 'u' ? 'u' : 'a md'}">${x.r === 'u' ? esc(x.c) : md(x.c)}</div>`).join('')}</div>
      <form class="ask" id="asf"><textarea id="asq" placeholder="Escriba su consulta: síntomas, medicamentos, controles…" rows="2" aria-label="Consulta"></textarea><button class="btn p" type="submit">${ic('send', 18)}</button></form>
      <p class="note" style="margin-top:10px">${G.EMERG.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')} El asesor orienta con base en guías; no reemplaza al pediatra.</p></section>
      <section class="card"><header><div><h2>Revisión clínica</h2><p>Se actualiza sola con cada dato que registra</p></div></header><div id="asrev">${revision(p)}</div></section></div>`;
    const c = $('#aschat'); c && (c.scrollTop = c.scrollHeight);
    $('#asf').addEventListener('submit', e => { e.preventDefault(); enviar(p, $('#asq').value); });
    $('#asq').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(p, $('#asq').value); } });
    if (!KB) cargarKB().then(() => { if (KB.fecha && S.V.tab === 'ia') S.render(); });
  }
  let ocupado = false;
  async function enviar(p, texto) {
    texto = (texto || '').trim(); if (!texto || ocupado) return; ocupado = true;
    try {
      const ch = ST.chats.find(c => c.id === chatId(p)), msgs = [...((ch && ch.msgs) || []), { r: 'u', c: texto, t: Date.now() }];
      const res = await responder(p, texto);
      msgs.push({ r: 'a', c: res, t: Date.now() });
      await guardar('chats', { id: chatId(p), msgs: msgs.slice(-40) }).catch(() => { });
    } catch (e) { console.error(e); toast('No se pudo responder.'); }
    ocupado = false; S.render();
  }
  async function accion(a, v, b, p) {
    if (!p) return false;
    if (a === 'as-sug') { enviar(p, b.textContent); return true; }
    if (a === 'as-borrar') { await borrar('chats', chatId(p)); return true; }
    if (a === 'as-modo') { S.V.asesor = v; S.render(); return true; }
    return false;
  }
  window.ASESOR = { tab, accion, responder, revision, cargarKB, buscarKB };
};
