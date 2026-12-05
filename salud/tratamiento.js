/* Salud Familiar: enfermedades, recetas con horario, registro de tomas y síntomas. */
window.instalarTrat = function (S) {
  'use strict';
  const { E, ST, fF, fN, recsDe, grafLinea, abrirModal, cerrarModal, ic, esc, $, toast, guardar, borrar, uid, preguntar, render } = S;

  /* ---------- Fechas y horas locales ---------- */
  const p2 = n => String(n).padStart(2, '0');
  const dtISO = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  const dISO = d => dtISO(d).slice(0, 10);
  const pDT = s => { if (!s) return null; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const hhmm = d => p2(d.getHours()) + ':' + p2(d.getMinutes());
  const fDT = s => { const d = s instanceof Date ? s : pDT(s); return d ? DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MES[d.getMonth()] + ' · ' + hhmm(d) : '—'; };
  const fDia = d => DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MES[d.getMonth()];
  const relativo = ms => { const a = Math.abs(ms), m = Math.round(a / 6e4), h = Math.floor(m / 60), r = m % 60; const t = h >= 24 ? Math.floor(h / 24) + ' d ' + (h % 24) + ' h' : h ? h + ' h' + (r ? ' ' + r + ' min' : '') : m + ' min'; return ms >= 0 ? 'en ' + t : 'hace ' + t; };

  /* ---------- Catálogo de síntomas ---------- */
  const SINT = [['fiebre', 'Fiebre'], ['tos', 'Tos'], ['mocos', 'Congestión o mocos'], ['garganta', 'Dolor de garganta'], ['oido', 'Dolor de oído'], ['cabeza', 'Dolor de cabeza'], ['abdomen', 'Dolor abdominal'], ['vomito', 'Vómito'], ['diarrea', 'Diarrea'], ['nausea', 'Náusea'], ['respirar', 'Dificultad para respirar'], ['sibilancias', 'Silbido en el pecho'], ['erupcion', 'Erupción o ronchas'], ['ojos', 'Ojos rojos o lagañas'], ['decaimiento', 'Decaimiento o cansancio'], ['apetito', 'Poco apetito'], ['irritable', 'Irritabilidad o llanto'], ['sueno', 'Mal sueño'], ['muscular', 'Dolor de cuerpo'], ['otro', 'Otro']];
  const SN = Object.fromEntries(SINT);
  const INT = ['Sin síntoma', 'Leve', 'Moderado', 'Intenso'], INTC = ['ok', 'info', 'att', 'urg'];
  const EST_T = { dada: ['Dada', 'ok'], vomito: ['Dada · vomitó', 'att'], rechazo: ['Rechazó', 'urg'], omitida: ['Omitida', 'urg'] };
  const COL = ['#257de0', '#f47230', '#00b894', '#a35ad6', '#c62f2f', '#b8860b', '#1b998b', '#e84393'];

  /* ---------- Modelo ---------- */
  const episodios = pid => recsDe(pid).filter(r => r.tipo === 'episodio').sort((a, b) => (b.inicio || '') < (a.inicio || '') ? -1 : 1);
  const medsDe = (pid, epId) => recsDe(pid).filter(r => r.tipo === 'medicamento' && r.episodio === epId);
  const tomasDe = (pid, medId) => recsDe(pid).filter(r => r.tipo === 'toma' && r.med === medId).sort((a, b) => (a.hora || '') < (b.hora || '') ? -1 : 1);
  const sintomasDe = (pid, epId) => recsDe(pid).filter(r => r.tipo === 'sintomas' && r.episodio === epId).sort((a, b) => (a.hora || '') < (b.hora || '') ? -1 : 1);
  const intervalo = r => { const hz = E.horarioDe(r); if (hz.length) { if (hz.length === 1) return 24; const m = hz.map(x => +x.h.slice(0, 2) * 60 + +x.h.slice(3)); return Math.min(...m.map((v, i) => ((m[(i + 1) % m.length] - v + 1440) % 1440) || 1440)) / 60; } const c = +r.cadaH; if (c > 0) return c; const f = +r.frecuencia; return f > 0 ? Math.round(24 / f * 10) / 10 : 0; };
  // Uso permanente: marcado en la receta, o medicamento sin fin ni duración y fuera de una enfermedad (registros antiguos).
  const esCont = r => !!r.continuo || (r.continuo == null && !r.fin && !(+r.dias > 0) && !r.episodio && intervalo(r) > 0);
  function plan(r) {
    const ih = intervalo(r), ini = pDT((r.inicio || '') + 'T' + (r.hora || '08:00')), dias = +r.dias, hz = E.horarioDe(r);
    const dosis = d => { const x = hz.find(y => y.h === hhmm(d)); return `${x ? x.d : r.dosis || ''} ${r.unidad || ''}`.trim(); };
    if (hz.length) {
      // Horario fijo con dosis por hora: se repite cada día.
      const d0 = pDT(r.inicio || ''); if (!d0) return null;
      const h0 = new Date(); h0.setHours(0, 0, 0, 0);
      const cont = esCont(r), desde = cont ? Math.max(d0.getTime(), h0.getTime() - 864e5) : d0.getTime(), nd = cont ? Math.round((h0.getTime() + 2 * 864e5 - desde) / 864e5) : Math.max(1, Math.ceil(dias || 0));
      if (!cont && !(dias > 0)) return null;
      const slots = []; for (let i = 0; i < nd; i++) { const dia = new Date(desde); dia.setHours(0, 0, 0, 0); dia.setDate(dia.getDate() + i); hz.forEach(x => { const s2 = new Date(dia); s2.setHours(+x.h.slice(0, 2), +x.h.slice(3), 0, 0); if (s2 >= d0) slots.push(s2); }); }
      if (!slots.length) return null;
      const fin = new Date(slots[slots.length - 1]); fin.setHours(24, 0, 0, 0);
      return { ih, n: slots.length, slots, fin: cont ? new Date(h0.getTime() + 2 * 864e5) : fin, ini: slots[0], continuo: cont, dosis };
    }
    if (esCont(r)) {
      // Uso permanente: se muestra una ventana móvil de ayer, hoy y mañana.
      if (!ih || !ini) return null;
      const h0 = new Date(); h0.setHours(0, 0, 0, 0);
      const desde = Math.max(ini.getTime(), h0.getTime() - 864e5), hasta = h0.getTime() + 2 * 864e5, paso = ih * 36e5, slots = [];
      for (let t = ini.getTime() + Math.ceil((desde - ini.getTime()) / paso) * paso; t < hasta; t += paso) slots.push(new Date(t));
      return { ih, n: slots.length, slots, fin: new Date(hasta), ini: slots[0] || ini, continuo: true, dosis };
    }
    if (!ih || !ini || !(dias > 0)) return null;
    const n = Math.max(1, Math.round(dias * 24 / ih)), slots = [];
    for (let k = 0; k < n; k++) slots.push(new Date(ini.getTime() + k * ih * 36e5));
    return { ih, n, slots, fin: new Date(ini.getTime() + n * ih * 36e5), ini, dosis };
  }
  function estado(p, r, ahora = new Date()) {
    const pl = plan(r), tomas = tomasDe(p.id, r.id), porSlot = new Map();
    if (pl) {
      // Cada toma va a la dosis programada más cercana a la hora real en que se dio (dentro de medio intervalo).
      const ms = pl.ih / 2 * 36e5, ks = pl.slots.map(d => [dtISO(d), d.getTime()]);
      const cerca = t => { const th = pDT(t.hora), pd = pDT(t.prog); return th && pd ? Math.abs(th - pd) : 1e15; };
      tomas.filter(t => t.prog).sort((a, b) => cerca(a) - cerca(b)).forEach(t => {
        let k = t.prog; const th = pDT(t.hora);
        if (th && (cerca(t) > ms || porSlot.has(k))) { const l = ks.filter(([kk]) => !porSlot.has(kk)).sort((a, b) => Math.abs(a[1] - th) - Math.abs(b[1] - th))[0]; if (l && Math.abs(l[1] - th) <= ms) k = l[0]; }
        if (!porSlot.has(k)) porSlot.set(k, t);
      });
    } else tomas.filter(t => t.prog).forEach(t => porSlot.set(t.prog, t));
    const dadas = tomas.filter(t => t.estado === 'dada' || t.estado === 'vomito');
    if (!pl) return { pl, tomas, dadas, porSlot };
    const filas = pl.slots.map(d => { const k = dtISO(d), t = porSlot.get(k); let st = t ? t.estado : d.getTime() < ahora.getTime() - 60 * 6e4 ? (pl.continuo && d.getTime() < ahora.getTime() - 12 * 36e5 ? 'sinreg' : 'atrasada') : 'pendiente'; return { d, k, t, st }; });
    const sig = filas.find(f => !f.t && f.st === 'pendiente') || null, atr = filas.filter(f => f.st === 'atrasada');
    const dadasProg = filas.filter(f => f.t && (f.t.estado === 'dada' || f.t.estado === 'vomito')).length;
    const restMs = pl.fin.getTime() - ahora.getTime();
    const diasRest = pl.continuo ? null : restMs <= 0 ? 0 : Math.ceil(restMs / 864e5);
    const terminado = pl.continuo ? false : !filas.some(f => !f.t && f.st === 'pendiente');
    return { pl, tomas, dadas, porSlot, filas, sig, atr, dadasProg, diasRest, terminado, adh: filas.filter(f => f.d <= ahora || f.t).length ? Math.round(dadasProg / Math.max(1, filas.filter(f => f.d <= ahora || f.t).length) * 100) : 100 };
  }
  function evolucion(lista) {
    if (!lista.length) return [];
    const claves = [...new Set(lista.flatMap(s => Object.keys(s.lista || {})))];
    return claves.map(k => {
      const reg = lista.filter(s => s.lista && s.lista[k] != null).map(s => ({ h: s.hora, v: +s.lista[k] }));
      const prim = reg[0], ult = reg[reg.length - 1], max = Math.max(...reg.map(x => x.v));
      const est = ult.v === 0 ? 'Resuelto' : ult.v < max ? 'Mejorando' : ult.v > prim.v ? 'Empeorando' : 'Persistente';
      return { k, n: k === 'otro' ? (lista.map(s => s.otro).filter(Boolean).pop() || 'Otro') : SN[k] || k, prim, ult, max, est, reg };
    }).sort((a, b) => b.ult.v - a.ult.v);
  }
  const ESTC = { Resuelto: 'ok', Mejorando: 'info', Persistente: 'att', Empeorando: 'urg' };

  /* ---------- Vista: pestaña ---------- */
  function tab(p, el) {
    const eps = episodios(p.id), act = eps.filter(e => e.estado !== 'resuelto'), res = eps.filter(e => e.estado === 'resuelto');
    const sueltos = recsDe(p.id).filter(r => r.tipo === 'medicamento' && !r.episodio && E.activo(r));
    el.innerHTML = `<div class="top" style="margin:0 0 14px"><div><h2 style="margin:0">Enfermedades y tratamientos</h2><p class="note">Registre cuando ${esc(p.nombre)} se enferma: síntomas, receta con horario y cada dosis que recibe.</p></div><button class="btn p" data-a="t-ep-nuevo">${ic('plus', 16)} Nueva enfermedad</button></div>
    ${(() => { const ep = act.length ? act.map(e => tarjetaEpisodio(p, e)).join('') : `<section class="card"><div class="empty"><b>Sin enfermedades en curso</b>Cuando ${esc(p.nombre)} se enferme, toque «Nueva enfermedad» para registrar los síntomas y la receta.</div></section>`;
      const co = sueltos.length ? `<section class="card" style="margin-${act.length ? 'top' : 'bottom'}:16px"><header><div><h2>Medicamentos de uso continuo</h2><p>Registre aquí cada toma de la medicación diaria</p></div></header>${sueltos.map(r => bloqueMed(p, r, true)).join('')}</section>` : '';
      return act.length ? ep + co : co + ep; })()}
    ${res.length ? `<section class="card" style="margin-top:16px"><header><div><h2>Historial de enfermedades</h2><p>${res.length} episodios cerrados</p></div></header><div class="scroll"><table class="stack"><thead><tr><th>Enfermedad</th><th>Periodo</th><th>Diagnóstico</th><th>Medicamentos</th><th></th></tr></thead><tbody>${res.map(e => `<tr><td><b>${esc(e.titulo)}</b></td><td>${fF(e.inicio)} – ${fF(e.fin)}</td><td>${esc(e.diagnostico || '')}</td><td>${esc(medsDe(p.id, e.id).map(m => m.nombre).join(', '))}</td><td class="acts"><button class="ib" data-a="t-ep-pdf" data-v="${esc(e.id)}" title="Informe PDF" aria-label="Informe PDF">${ic('down')}</button><button class="ib" data-a="t-ep-ver" data-v="${esc(e.id)}" aria-label="Ver">${ic('eye')}</button></td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
    el.querySelectorAll('[data-sg]').forEach(f => { const ep = recsDe(p.id).find(r => r.id === f.dataset.sg); if (ep) grafSint(f, p, ep); });
  }
  function tarjetaEpisodio(p, e, soloLectura) {
    const ss = sintomasDe(p.id, e.id), ev = evolucion(ss), ult = ss[ss.length - 1], ms = medsDe(p.id, e.id);
    const dia = E.dias(e.inicio, e.fin || E.hoyISO()) + 1;
    return `<section class="card ep" style="margin-bottom:16px;border-left:4px solid var(--${e.estado === 'resuelto' ? 'ok' : 'att'})"><header><div><h2>${esc(e.titulo)}</h2><p>${e.estado === 'resuelto' ? 'Cerrado · ' + fF(e.inicio) + ' – ' + fF(e.fin) : 'Día ' + dia + ' · desde ' + fF(e.inicio)}${e.diagnostico ? ' · ' + esc(e.diagnostico) : ''}${e.medico ? ' · ' + esc(e.medico) : ''}</p></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${soloLectura ? '' : `<button class="btn sm p" data-a="t-sint" data-v="${esc(e.id)}">${ic('plus', 16)} Síntomas</button><button class="btn sm" data-a="t-receta" data-v="${esc(e.id)}">${ic('plus', 16)} Receta</button>`}<button class="btn sm" data-a="t-ep-pdf" data-v="${esc(e.id)}">${ic('down', 16)} Informe PDF</button>${soloLectura ? '' : `<button class="ib" data-a="t-ep-edit" data-v="${esc(e.id)}" aria-label="Editar">${ic('edit')}</button>`}</div></header>
      <div class="grid g2e">
        <div><h3 style="margin:0 0 8px">Síntomas</h3>${ev.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${ev.map(x => `<span class="chip ${ESTC[x.est]}" title="${esc(x.est)}">${esc(x.n)}: ${INT[x.ult.v].toLowerCase()}${x.est !== 'Persistente' ? ' · ' + x.est.toLowerCase() : ''}</span>`).join('')}</div>
          <p class="note">${ult ? 'Último registro: ' + fDT(ult.hora) + (ult.temp ? ' · ' + fN(ult.temp, 1) + ' °C' : '') + (ult.evol ? ' · ' + ({ mejor: 'mejor', igual: 'igual', peor: 'peor' })[ult.evol] + ' que antes' : '') : ''}</p>
          <div class="legend" style="margin-bottom:4px">${ev.filter(x => x.max > 0).slice(0, 8).map((x, i) => `<span><i style="background:${COL[i % COL.length]}"></i>${esc(x.n)}</span>`).join('')}</div><div class="fig xs" data-sg="${esc(e.id)}" style="height:170px"></div>` : `<div class="empty" style="padding:16px">Registre cómo se siente para seguir la evolución.</div>`}
          ${ss.length ? `<details style="margin-top:8px"><summary class="note" style="cursor:pointer">Ver los ${ss.length} registros de síntomas</summary>${ss.slice().reverse().map(s => `<div style="border-top:1px solid var(--line);padding:8px 0;display:flex;gap:10px;justify-content:space-between"><div><b>${fDT(s.hora)}</b>${s.temp ? ' · ' + fN(s.temp, 1) + ' °C' : ''}<div class="note">${esc(Object.entries(s.lista || {}).filter(([, v]) => +v > 0).map(([k, v]) => (k === 'otro' ? s.otro || 'Otro' : SN[k]) + ' ' + INT[v].toLowerCase()).join(', ') || 'Sin síntomas')}</div>${s.notas ? `<div class="note">${esc(s.notas)}</div>` : ''}</div>${soloLectura ? '' : `<div style="display:flex"><button class="ib" data-a="t-sint-edit" data-v="${esc(s.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(s.id)}" aria-label="Eliminar">${ic('del')}</button></div>`}</div>`).join('')}</details>` : ''}
        </div>
        <div><h3 style="margin:0 0 8px">Tratamiento</h3>${ms.length ? ms.map(r => bloqueMed(p, r, false, soloLectura)).join('') : `<div class="empty" style="padding:16px">Agregue la receta del médico para programar las tomas.</div>`}</div>
      </div>
      ${soloLectura || e.estado === 'resuelto' ? '' : `<footer style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px"><button class="btn sm" data-a="t-ep-cerrar" data-v="${esc(e.id)}">${ic('check', 16)} Ya se recuperó · cerrar episodio</button></footer>`}
    </section>`;
  }
  function bloqueMed(p, r, continuo, soloLectura) {
    const s = estado(p, r), ih = intervalo(r);
    const dosis = E.dosisTxt(r);
    let cab = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><b>${esc(r.nombre)}</b><div class="note">${esc(dosis)}${E.horarioDe(r).length ? '' : ih ? ' cada ' + fN(ih, 1) + ' h' : r.frecuencia ? ' × ' + r.frecuencia + '/día' : ''}${esCont(r) ? ' · uso permanente' : r.dias ? ' por ' + r.dias + ' días' : ''}${r.via ? ' · ' + esc(r.via) : ''}${r.indicacion ? ' · ' + esc(r.indicacion) : ''}</div></div>
      <div style="display:flex">${soloLectura ? '' : `<button class="ib" data-a="t-ics" data-v="${esc(r.id)}" title="Agregar al calendario" aria-label="Agregar al calendario">${ic('cal')}</button><button class="ib" data-a="editar" data-v="${esc(r.id)}" aria-label="Editar receta">${ic('edit')}</button>`}</div></div>`;
    if (!s.pl) {
      const ult = s.tomas[s.tomas.length - 1];
      return `<div class="card" style="box-shadow:none;padding:12px 14px;margin-bottom:10px">${cab}<div class="note" style="margin:6px 0">${s.dadas.length} ${s.dadas.length === 1 ? 'toma registrada' : 'tomas registradas'}${ult ? ' · última ' + fDT(ult.hora) : ''}${continuo ? '' : ' · agregue hora de inicio, «cada cuántas horas» y duración para programar el calendario'}</div>${soloLectura ? '' : `<button class="btn sm p" data-a="t-dar" data-v="${esc(r.id)}">${ic('check', 16)} Registrar toma</button>`}${listaTomas(p, s.tomas.slice(-5), soloLectura)}</div>`;
    }
    const venc = s.filas.filter(f => f.t || f.d <= new Date()).length;
    const pct = s.pl.continuo ? Math.round(s.dadasProg / Math.max(1, venc) * 100) : Math.round(s.dadasProg / s.pl.n * 100);
    const sig = s.sig;
    const estadoTxt = s.pl.continuo ? '<span class="chip pri">Uso permanente</span>' : s.terminado ? (s.atr.length ? `<span class="chip att">Tratamiento terminado · ${s.atr.length} dosis sin registrar</span>` : '<span class="chip ok">Tratamiento completo</span>') : `<span class="chip pri">${s.diasRest} ${s.diasRest === 1 ? 'día restante' : 'días restantes'}</span>`;
    const porDia = new Map(); s.filas.forEach(f => { const k = dISO(f.d); if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(f); });
    const CHIPC = { dada: 'ok', vomito: 'att', rechazo: 'urg', omitida: 'urg', atrasada: 'att', pendiente: '', sinreg: '' };
    return `<div class="card" style="box-shadow:none;padding:12px 14px;margin-bottom:10px">${cab}
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0">${estadoTxt}<span class="chip">${s.pl.continuo ? `Ayer y hoy: ${s.dadasProg} de ${venc} dosis dadas` : `${s.dadasProg} de ${s.pl.n} dosis dadas`}</span>${s.atr.length && !s.terminado ? `<span class="chip urg">${s.atr.length} atrasada${s.atr.length > 1 ? 's' : ''}</span>` : ''}</div>
      <div class="meter" style="margin-bottom:10px"><i style="width:${pct}%"></i></div>
      ${sig && !soloLectura ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:var(--pris);border-radius:10px;padding:10px 12px;margin-bottom:10px"><div><b>${sig.d < new Date() ? 'Dosis pendiente:' : 'Próxima dosis:'}</b> ${fDT(sig.d)} <span class="note">(${relativo(sig.d - new Date())})</span></div><button class="btn sm p" data-a="t-dar" data-v="${esc(r.id)}" data-k="${sig.k}">${ic('check', 16)} Dar ahora</button></div>` : ''}
      <details ${soloLectura ? 'open' : ''}><summary class="note" style="cursor:pointer">${s.pl.continuo ? 'Tomas de ayer, hoy y mañana' : `Calendario de tomas · del ${fDia(s.pl.ini)} al ${fDia(new Date(s.pl.fin - 1))}`}</summary>
      <div style="margin-top:8px">${[...porDia].map(([k, fs]) => `<div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-top:1px solid var(--line)"><span class="note" style="width:76px;flex:none">${fDia(fs[0].d)}</span><div style="display:flex;flex-wrap:wrap;gap:5px">${fs.map(f => `<button class="chip ${CHIPC[f.st]}" ${soloLectura ? 'disabled' : `data-a="t-dar" data-v="${esc(r.id)}" data-k="${f.k}"`} title="${esc(f.t ? EST_T[f.t.estado][0] + ' ' + fDT(f.t.hora) + (f.t.notas ? ' · ' + f.t.notas : '') : f.st === 'atrasada' ? 'Atrasada' : f.st === 'sinreg' ? 'Sin registro' : 'Pendiente')}" style="cursor:pointer">${f.t ? '✓ ' : f.st === 'atrasada' ? '! ' : ''}${hhmm(f.d)}${f.t && f.t.notas ? ' ✎' : ''}</button>`).join('')}</div></div>`).join('')}</div></details>
      ${s.pl.continuo && s.tomas.length ? `<details style="margin-top:6px"><summary class="note" style="cursor:pointer">Historial de tomas (${s.tomas.length})</summary>${listaTomas(p, s.tomas.slice(-60), soloLectura)}</details>` : ''}
      ${!s.pl.continuo && s.tomas.filter(t => !t.prog).length ? `<p class="note" style="margin-top:8px">Tomas adicionales fuera del horario:</p>${listaTomas(p, s.tomas.filter(t => !t.prog), soloLectura)}` : ''}
      ${!soloLectura && s.tomas.some(t => t.notas) ? `<details style="margin-top:6px"><summary class="note" style="cursor:pointer">Observaciones de las tomas</summary>${listaTomas(p, s.tomas.filter(t => t.notas), soloLectura)}</details>` : ''}
      ${soloLectura ? '' : `<button class="btn sm ghost" style="margin-top:8px" data-a="t-dar" data-v="${esc(r.id)}" data-k="">${ic('plus', 16)} Toma fuera de horario</button>`}
    </div>`;
  }
  const slotDe = (p, t) => { const m = recsDe(p.id).find(r => r.id === t.med); if (!m || !t.prog) return t.prog; for (const [k, x] of estado(p, m).porSlot) if (x.id === t.id) return k; return t.prog; };
  const listaTomas = (p, ts, soloLectura) => ts.length ? `<div style="margin-top:6px">${ts.slice().reverse().map(t => `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line)"><div><span class="chip ${EST_T[t.estado][1]}">${EST_T[t.estado][0]}</span> <b>${fDT(t.hora)}</b>${t.dosis ? ' · ' + esc(t.dosis) : ''}${t.quien ? ' · <b>' + esc(t.quien) + '</b>' : ''}${(() => { const k = slotDe(p, t); return k && k !== t.hora ? `<span class="note"> (programada ${hhmm(pDT(k))}${retraso(k, t.hora) ? ' · ' + retraso(k, t.hora) : ''})</span>` : ''; })()}${t.notas ? `<div class="note">${esc(t.notas)}</div>` : ''}</div>${soloLectura ? '' : `<div style="display:flex"><button class="ib" data-a="t-toma-edit" data-v="${esc(t.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(t.id)}" aria-label="Eliminar">${ic('del')}</button></div>`}</div>`).join('')}</div>` : '';

  function grafSint(el, p, ep, ancho) {
    const ss = sintomasDe(p.id, ep.id), ev = evolucion(ss).filter(x => x.max > 0).slice(0, 8);
    grafLinea(el, { titulo: 'Evolución de síntomas', y: [0, 3], step: 1, vacio: 'Sin síntomas registrados', fmt: v => INT[Math.round(v)], series: ev.map((x, i) => ({ n: x.n, corto: x.n.split(' ')[0], c: COL[i % COL.length], pts: x.reg.map(r => [pDT(r.h).getTime(), r.v]) })) });
    void ancho;
  }

  /* ---------- Formularios ---------- */
  const fld = (id, l, inner) => `<div class="f"><label for="${id}">${l}</label>${inner}</div>`;
  function formEpisodio(p, ep) {
    const e = ep || { titulo: '', inicio: E.hoyISO(), estado: 'activo' };
    abrirModal(`<header><h2>${ep ? 'Editar enfermedad' : 'Nueva enfermedad'}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <form id="fep"><div class="form">${fld('e_t', 'Qué tiene *', `<input id="e_t" required value="${esc(e.titulo)}" placeholder="Ej.: gripe, fiebre, otitis, gastroenteritis">`)}${fld('e_i', 'Desde *', `<input id="e_i" type="date" required value="${esc(e.inicio)}">`)}${fld('e_d', 'Diagnóstico del médico', `<input id="e_d" value="${esc(e.diagnostico || '')}">`)}${fld('e_m', 'Médico', `<input id="e_m" value="${esc(e.medico || '')}">`)}${ep && ep.estado === 'resuelto' ? fld('e_f', 'Se recuperó el', `<input id="e_f" type="date" value="${esc(e.fin || '')}">`) : ''}<div class="f w"><label for="e_n">Notas</label><textarea id="e_n">${esc(e.notas || '')}</textarea></div></div>
    <footer>${ep ? '<button type="button" class="btn danger" id="e_del">Eliminar</button>' : ''}<button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
    const del = $('#e_del'); if (del) del.onclick = async () => { cerrarModal(); if (await preguntar('Eliminar enfermedad', 'Se eliminará el episodio con sus síntomas y el registro de tomas. Los medicamentos quedan en el historial.', 'Eliminar')) { for (const r of recsDe(p.id).filter(r => r.episodio === ep.id && (r.tipo === 'sintomas' || r.tipo === 'toma'))) await borrar('registros', r.id); for (const m of medsDe(p.id, ep.id)) for (const t of tomasDe(p.id, m.id)) await borrar('registros', t.id); await borrar('registros', ep.id); toast('Eliminado.'); } };
    $('#fep').addEventListener('submit', async ev => {
      ev.preventDefault();
      const o = { ...(ep || { id: uid('r'), pid: p.id, tipo: 'episodio', estado: 'activo' }), titulo: $('#e_t').value.trim(), inicio: $('#e_i').value, diagnostico: $('#e_d').value.trim(), medico: $('#e_m').value.trim(), notas: $('#e_n').value.trim() };
      if ($('#e_f')) o.fin = $('#e_f').value;
      cerrarModal(); await guardar('registros', o).catch(() => { });
      if (!ep) { S.V.tab = 'enfermedad'; render(); formSintomas(p, o); } else toast('Guardado.');
    });
  }
  function formSintomas(p, ep, rec) {
    const prev = sintomasDe(p.id, ep.id).pop(), base = rec || { hora: dtISO(new Date()), lista: prev ? { ...prev.lista } : {}, otro: prev ? prev.otro : '' };
    abrirModal(`<header><h2>¿Cómo está ${esc(p.nombre)}?</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <p class="note" style="margin:-6px 0 12px">${esc(ep.titulo)}${prev && !rec ? ' · se muestran los síntomas del registro anterior: ajuste los que cambiaron (ponga «Sin síntoma» en los que desaparecieron)' : ''}</p>
    <form id="fsi"><div class="form">${fld('s_h', 'Fecha y hora', `<input id="s_h" type="datetime-local" value="${esc(base.hora)}" required>`)}${fld('s_t', 'Temperatura (°C)', `<input id="s_t" type="text" inputmode="decimal" autocomplete="off" value="${esc(base.temp || '')}" placeholder="Ej.: 38.5">`)}</div>
    <div class="grid g2e" style="gap:6px 14px;margin:10px 0">${SINT.map(([k, n]) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:4px 0"><span>${n}</span><select data-s="${k}" style="width:auto;min-width:130px">${INT.map((t, i) => `<option value="${i}" ${(+(base.lista || {})[k] || 0) === i ? 'selected' : ''}>${i ? t : '—'}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="form">${fld('s_o', 'Si marcó «Otro», ¿cuál?', `<input id="s_o" value="${esc(base.otro || '')}">`)}${fld('s_e', 'En general, comparado con antes', `<select id="s_e"><option value="">—</option><option value="mejor" ${base.evol === 'mejor' ? 'selected' : ''}>Mejor</option><option value="igual" ${base.evol === 'igual' ? 'selected' : ''}>Igual</option><option value="peor" ${base.evol === 'peor' ? 'selected' : ''}>Peor</option></select>`)}<div class="f w"><label for="s_n">Observaciones</label><textarea id="s_n" placeholder="Ej.: comió poco, durmió mal, la tos empeora en la noche…">${esc(base.notas || '')}</textarea></div></div>
    <div id="s_al"></div>
    <footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
    const alarma = () => { const t = +$('#s_t').value, l = leer(), m = E.edadMeses(p.nacimiento), a = []; if (t >= 38 && m < 3) a.push('Fiebre en menor de 3 meses: acudir a urgencias.'); if (t >= 40) a.push('Fiebre de 40 °C o más: consulte al médico hoy.'); if (+l.respirar >= 2) a.push('Dificultad para respirar: acuda a urgencias si se hunden las costillas, respira muy rápido o tiene labios morados.'); if ((+l.vomito >= 2 || +l.diarrea >= 2)) a.push('Vómito o diarrea importantes: vigile signos de deshidratación (no orina en 6-8 h, boca seca, llanto sin lágrimas, decaimiento).'); if (+l.erupcion >= 2 && t >= 38) a.push('Fiebre con ronchas: si las manchas no desaparecen al presionarlas con un vaso, acuda a urgencias.'); $('#s_al').innerHTML = a.map(x => `<div class="al urg" style="margin-top:8px"><span class="ic">!</span><div><b>Señal de alarma</b><p>${esc(x)}</p></div></div>`).join(''); };
    const leer = () => Object.fromEntries([...document.querySelectorAll('#fsi [data-s]')].map(s => [s.dataset.s, +s.value]));
    $('#fsi').addEventListener('input', alarma); alarma();
    $('#fsi').addEventListener('submit', async ev => {
      ev.preventDefault();
      const l = leer(); Object.keys(l).forEach(k => { if (!l[k] && !(prev && prev.lista && prev.lista[k]) && !(rec && rec.lista && rec.lista[k])) delete l[k]; });
      const o = { ...(rec || { id: uid('r'), pid: p.id, tipo: 'sintomas', episodio: ep.id }), hora: $('#s_h').value, temp: $('#s_t').value, lista: l, otro: $('#s_o').value.trim(), evol: $('#s_e').value, notas: $('#s_n').value.trim(), fecha: $('#s_h').value.slice(0, 10) };
      cerrarModal(); await guardar('registros', o).catch(() => { });
      if (o.temp) await guardar('registros', { id: rec && rec.medida ? rec.medida : uid('r'), pid: p.id, tipo: 'medida', fecha: o.fecha, temp: o.temp, notas: 'Registrado con los síntomas de ' + ep.titulo }).catch(() => { });
      toast('Síntomas guardados.');
    });
  }
  // «3 h tarde», «45 min antes»: diferencia entre la hora programada y la real (desde 30 min).
  const retraso = (prog, hora) => { const a = prog instanceof Date ? prog : pDT(prog), b = pDT(hora); if (!a || !b) return ''; const m = Math.round((b - a) / 6e4), x = Math.abs(m); if (x < 30) return ''; const t = x >= 60 ? (Math.round(x / 30) / 2).toLocaleString('es') + ' h' : x + ' min'; return t + (m > 0 ? ' tarde' : ' antes'); };
  const UNI = ['mg', 'mL', 'cc', 'gotas', 'tableta', 'UI', 'g', 'mcg', 'puff'];
  const yo = () => { try { return localStorage.getItem('salud.quien') || ''; } catch (e) { return ''; } };
  const quienes = () => [...new Set(ST.registros.filter(r => r.tipo === 'toma' && r.quien).map(r => r.quien))].slice(0, 12);
  // Tomas dadas cerca de una hora de referencia (la mitad del intervalo, o 3 h si no hay horario).
  function cercanas(p, med, ref, excluir) {
    const ih = intervalo(med) || 6, ms = ih / 2 * 36e5;
    return tomasDe(p.id, med.id).filter(t => t.id !== excluir && (t.estado === 'dada' || t.estado === 'vomito') && Math.abs(pDT(t.hora) - ref) < ms);
  }
  const descTomas = ts => ts.map(t => `${EST_T[t.estado][0].toLowerCase()} el ${fDT(t.hora)}${t.quien ? ' por ' + esc(t.quien) : ''}`).join('; ');
  // Antes de registrar, trae lo que el otro teléfono ya guardó en Google Drive.
  async function alDia() {
    const L = window.SALUD_LOCAL; if (!ST.disp || !L || !L.drive.conectado() || !L.drive.cid()) return;
    toast('Revisando si ya se registró en el otro teléfono…');
    try { await L.drive.sincronizar(!L.drive.vivo()); await new Promise(r => setTimeout(r, 150)); } catch (e) { }
  }
  // Dosis sin registrar más cercana a una hora dada (medio intervalo como máximo); si no hay, la siguiente pendiente.
  function slotCercano(p, m, fecha, excluir) {
    const s = estado(p, m); if (!s.pl) return '';
    const ms = s.pl.ih / 2 * 36e5, l = s.filas.filter(f => !f.t || f.t.id === excluir).sort((a, b) => Math.abs(a.d - fecha) - Math.abs(b.d - fecha))[0];
    return l && Math.abs(l.d - fecha) <= ms ? l.k : (s.sig || {}).k || '';
  }
  async function dar(p, med, k) {
    await alDia();
    const m = recsDe(p.id).find(r => r.id === med.id) || med;
    const ya = k ? estado(p, m).porSlot.get(k) : null;
    if (ya) {
      abrirModal(`<header><h2>Esta dosis ya fue registrada</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
      <div class="banner" style="margin:0 0 12px"><b>${esc(m.nombre)}</b> de las ${hhmm(pDT(k))}: ${descTomas([ya])}.${ya.notas ? '<br>' + esc(ya.notas) : ''}</div><p class="note">No la repita. Si hay que corregir el registro, toque «Ver o corregir».</p>
      <footer><button class="btn" data-a="cerrar">Cerrar</button><button class="btn p" id="t_ver">Ver o corregir</button></footer>`);
      $('#t_ver').onclick = () => formToma(p, m, k, ya);
      return;
    }
    formToma(p, m, k);
  }
  function formToma(p, med, k, rec) {
    const ahora = new Date(), prog = rec ? rec.prog : k || '';
    const plm = plan(med), t = rec || { hora: dtISO(ahora), estado: 'dada', dosis: prog && plm ? plm.dosis(pDT(prog)) : `${med.dosis || ''} ${med.unidad || ''}`.trim(), quien: yo() };
    const cerca = rec ? [] : cercanas(p, med, prog ? pDT(prog) : ahora);
    const dm = String(t.dosis || '').trim().match(/^([\d.,]+)\s*(.*)$/), dz = dm ? [dm[1].replace(',', '.'), dm[2] || med.unidad || 'mg'] : [t.dosis || '', med.unidad || 'mg'];
    abrirModal(`<header><h2>Toma de ${esc(med.nombre)}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <p class="note" style="margin:-6px 0 12px">${esc(p.nombre)}${prog ? ' · dosis programada para ' + fDT(prog) : ' · toma fuera del horario'}</p>
    ${cerca.length ? `<div class="banner" style="margin:0 0 12px;border-color:var(--att)"><b>Atención: posible dosis duplicada.</b> Ya se registró ${descTomas(cerca)}. Confirme antes de darle otra.</div>` : ''}
    <form id="fto"><div class="form">${fld('t_q', 'Quién la dio', `<input id="t_q" list="dlQuien" value="${esc(t.quien || '')}" placeholder="Ej.: Papá, Mamá, abuela" autocomplete="off"><datalist id="dlQuien">${quienes().map(x => `<option value="${esc(x)}">`).join('')}</datalist>`)}${fld('t_f', 'Fecha en que se dio', `<input id="t_f" type="date" value="${esc((t.hora || '').slice(0, 10))}" required>`)}${fld('t_h', 'Hora en que se dio', `<input id="t_h" type="time" value="${esc((t.hora || '').slice(11, 16))}" required>`)}${fld('t_dn', 'Dosis dada (cantidad)', `<input id="t_dn" inputmode="decimal" autocomplete="off" value="${esc(dz[0])}" placeholder="Ej.: 6">`)}${fld('t_du', 'Unidad', `<select id="t_du">${UNI.concat(UNI.includes(dz[1]) || !dz[1] ? [] : [dz[1]]).map(u => `<option ${u === dz[1] ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>`)}${fld('t_e', 'Resultado', `<select id="t_e">${Object.entries(EST_T).map(([k2, v]) => `<option value="${k2}" ${t.estado === k2 ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>`)}<div class="f w"><label for="t_n">Observación</label><textarea id="t_n" placeholder="Ej.: la tomó con jugo, tenía 38.7 °C, la escupió en parte…">${esc(t.notas || '')}</textarea></div></div>
    <footer>${rec ? '<button type="button" class="btn danger" id="t_del">Eliminar</button>' : ''}<button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">${ic('check', 16)} Guardar toma</button></footer></form>`);
    const del = $('#t_del'); if (del) del.onclick = async () => { cerrarModal(); await borrar('registros', rec.id); toast('Toma eliminada.'); };
    $('#fto').addEventListener('submit', async ev => {
      ev.preventDefault();
      const th = pDT($('#t_f').value + 'T' + $('#t_h').value), pl = plan(med);
      let progF = prog;
      if (pl && th) { const ms = pl.ih / 2 * 36e5, l = estado(p, med).filas.filter(f => !f.t || (rec && f.t.id === rec.id)).sort((a, b) => Math.abs(a.d - th) - Math.abs(b.d - th))[0]; if (l && Math.abs(l.d - th) <= ms) progF = l.k; }
      const ya = !rec && progF && estado(p, med).porSlot.get(progF);
      const o = { ...(rec || ya || { id: uid('r'), pid: p.id, tipo: 'toma', med: med.id, episodio: med.episodio || '' }), prog: progF, hora: $('#t_f').value + 'T' + $('#t_h').value, estado: $('#t_e').value, dosis: [$('#t_dn').value.trim(), $('#t_dn').value.trim() ? $('#t_du').value : ''].join(' ').trim(), notas: $('#t_n').value.trim(), quien: $('#t_q').value.trim(), nombre: med.nombre };
      try { if (o.quien) localStorage.setItem('salud.quien', o.quien); } catch (e) { }
      o.fecha = o.hora.slice(0, 10);
      cerrarModal(); await guardar('registros', o).catch(() => { });
      const s = estado(p, med);
      toast(s.pl ? `Toma registrada. ${s.dadasProg} de ${s.pl.n} dosis${s.sig ? ' · próxima ' + fDT(s.sig.d) : ''}.` : 'Toma registrada.');
    });
  }

  /* ---------- Calendario del iPad (.ics) ---------- */
  function ics(p, r) {
    const pl = plan(r); if (!pl) { toast('Complete en la receta: hora de la primera dosis, cada cuántas horas y cuántos días.'); return null; }
    const f = d => d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + 'T' + p2(d.getHours()) + p2(d.getMinutes()) + '00';
    const now = new Date(), st = f(new Date(now.getTime() - now.getTimezoneOffset() * 6e4)).slice(0, 15) + 'Z';
    const txt = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
    if (pl.continuo) {
      const nh = E.horarioDe(r).length, porDia = nh || Math.round(24 / pl.ih), exacto = nh > 0 || Math.abs(24 / pl.ih - porDia) < 1e-6, h0 = new Date(); h0.setHours(0, 0, 0, 0);
      const base = pl.slots.filter(d => d >= h0).slice(0, exacto ? porDia : 1);
      const evc = base.map((d, i) => ['BEGIN:VEVENT', 'UID:' + r.id + '-c' + i + '@salud-familiar', 'DTSTAMP:' + st, 'DTSTART:' + f(d), 'DTEND:' + f(new Date(d.getTime() + 15 * 6e4)), exacto ? 'RRULE:FREQ=DAILY' : 'RRULE:FREQ=HOURLY;INTERVAL=' + Math.round(pl.ih), 'SUMMARY:' + txt('💊 ' + p.nombre + ': ' + r.nombre + ' ' + pl.dosis(d)), 'DESCRIPTION:' + txt('Medicación de uso permanente' + (r.indicacion ? '. ' + r.indicacion : '') + '. Registre la toma en Salud Familiar.'), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(r.nombre + ' para ' + p.nombre), 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
      return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Salud Familiar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + txt('Medicación ' + p.nombre), ...evc, 'END:VCALENDAR'].join('\r\n');
    }
    const ev = pl.slots.filter(d => d > new Date(now.getTime() - 36e5)).map((d, i) => ['BEGIN:VEVENT', 'UID:' + r.id + '-' + i + '@salud-familiar', 'DTSTAMP:' + st, 'DTSTART:' + f(d), 'DTEND:' + f(new Date(d.getTime() + 15 * 6e4)), 'SUMMARY:' + txt('💊 ' + p.nombre + ': ' + r.nombre + ' ' + pl.dosis(d)), 'DESCRIPTION:' + txt('Dosis ' + (pl.slots.indexOf(d) + 1) + ' de ' + pl.n + (r.indicacion ? '. ' + r.indicacion : '') + '. Registre la toma en Salud Familiar.'), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(r.nombre + ' para ' + p.nombre), 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
    if (!ev.length) { toast('Este tratamiento ya terminó.'); return null; }
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Salud Familiar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + txt('Medicación ' + p.nombre), ...ev, 'END:VCALENDAR'].join('\r\n');
  }

  /* ---------- Resumen, familia y avisos ---------- */
  function pendientes(p) {
    const out = [];
    recsDe(p.id).filter(r => r.tipo === 'medicamento').forEach(r => { const s = estado(p, r); if (s.pl && !s.terminado) out.push({ p, r, s }); });
    return out;
  }
  const resumen = p => (hoy([p], false) || `<section class="card" style="margin-bottom:16px"><header><div><h2>Medicación de hoy</h2><p>${esc(p.nombre)} no tiene medicamentos activos. Agregue el que toma a diario (marque «Medicación permanente») para registrar cada dosis aquí.</p></div><button class="btn sm p" data-a="nuevo" data-v="medicamento">${ic('plus', 16)} Agregar medicamento</button></header></section>`) + banner(p);
  const banner = p => {
    const eps = episodios(p.id).filter(e => e.estado !== 'resuelto'), pend = pendientes(p).filter(x => !x.s.pl.continuo);
    if (!eps.length && !pend.length) return '';
    return `<section class="card" style="margin-bottom:16px;border-left:4px solid var(--att)"><header><div><h2>${eps.length ? 'Enfermedad en curso: ' + esc(eps.map(e => e.titulo).join(', ')) : 'Tratamiento en curso'}</h2><p>${pend.map(x => esc(x.r.nombre) + ': ' + (x.s.pl.continuo ? 'uso permanente' : x.s.diasRest + ' d restantes') + (x.s.sig ? ', próxima ' + fDT(x.s.sig.d) : '') + (x.s.atr.length ? ' · ' + x.s.atr.length + ' atrasada(s)' : '')).join(' · ') || 'Registre síntomas y tomas'}</p></div><button class="btn sm p" data-a="tab" data-v="enfermedad">Ver tratamiento</button></header></section>`;
  };
  // Tarjeta «Medicación de hoy»: cada dosis del día con quién la dio, para no repetirla.
  function hoy(ps, conNombre) {
    const h0 = new Date(); h0.setHours(0, 0, 0, 0); const h1 = new Date(h0.getTime() + 864e5), ahora = new Date();
    const filas = [];
    ps.forEach(p => recsDe(p.id).filter(r => r.tipo === 'medicamento' && E.activo(r)).forEach(r => {
      const s = estado(p, r);
      if (s.pl) {
        const del = s.filas.filter(f => f.d >= h0 && f.d < h1);
        if (!del.length && s.terminado) return;
        const extra = s.tomas.filter(t => !t.prog && pDT(t.hora) >= h0 && pDT(t.hora) < h1);
        filas.push({ p, r, s, del, extra });
      } else {
        const extra = s.tomas.filter(t => pDT(t.hora) >= h0 && pDT(t.hora) < h1);
        filas.push({ p, r, s, del: [], extra, libre: true });
      }
    }));
    if (!filas.length) return '';
    const pid = x => `data-pid="${esc(x.p.id)}"`;
    const fila = x => {
      const dosis = esc(E.dosisTxt(x.r)), hzv = E.horarioDe(x.r).length;
      const chips = x.del.map(f => f.t
        ? `<button class="chip ${f.t.estado === 'dada' ? 'ok' : f.t.estado === 'vomito' ? 'att' : 'urg'}" style="cursor:pointer;min-height:40px" data-a="t-toma-edit" data-v="${esc(f.t.id)}" ${pid(x)} title="Ver o corregir">✓ ${hhmm(f.d)} · ${EST_T[f.t.estado][0].toLowerCase()} ${hhmm(pDT(f.t.hora))}${retraso(f.d, f.t.hora) ? ' (' + retraso(f.d, f.t.hora) + ')' : ''}${f.t.quien ? ' · ' + esc(f.t.quien) : ''}</button>`
        : `<button class="btn sm ${f.st === 'atrasada' ? '' : 'p'}" ${f.st === 'atrasada' ? 'style="border-color:var(--att);color:var(--att)"' : ''} data-a="t-dar" data-v="${esc(x.r.id)}" data-k="${f.k}" ${pid(x)}>${f.st === 'atrasada' ? '! ' : ''}Dar ${hhmm(f.d)}${hzv ? ' · ' + esc(x.s.pl.dosis(f.d)) : ''}</button>`).join('')
        + x.extra.map(t => `<button class="chip ok" style="cursor:pointer;min-height:40px" data-a="t-toma-edit" data-v="${esc(t.id)}" ${pid(x)}>✓ ${hhmm(pDT(t.hora))}${t.quien ? ' · ' + esc(t.quien) : ''}</button>`).join('')
        + (x.libre ? `<button class="btn sm p" data-a="t-dar" data-v="${esc(x.r.id)}" data-k="" ${pid(x)}>${ic('check', 16)} Registrar toma</button>` : '');
      const nota = x.libre ? 'Sin horario: edite el medicamento y ponga «cada cuántas horas» y la hora para ver cada dosis del día' : x.s.sig && x.s.sig.d >= h1 ? (x.del.some(f => !f.t) ? 'Próxima después de hoy: ' : 'Dosis de hoy completas · próxima ') + fDT(x.s.sig.d) : '';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line);flex-wrap:wrap"><div style="min-width:0"><b>${conNombre ? esc(x.p.nombre) + ' · ' : ''}${esc(x.r.nombre)}</b> <span class="note">${dosis}</span>${nota ? `<div class="note">${nota}</div>` : ''}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${chips}</div></div>`;
    };
    const faltan = filas.reduce((n, x) => n + x.del.filter(f => !f.t && f.d <= new Date(ahora.getTime() + 2 * 36e5)).length, 0);
    return `<section class="card" style="margin-bottom:16px"><header><div><h2>Medicación de hoy</h2><p>Toque «Dar» al darle la dosis: queda registrada con la hora y quién la dio, y se ve en todos los teléfonos conectados a Google Drive.${faltan ? ` <b style="color:var(--att)">${faltan} por dar</b>` : ''}</p></div></header>${filas.map(fila).join('')}</section>`;
  }
  const familia = ps => hoy(ps, true);
  // Aviso en pantalla cuando llega la hora de una dosis (mientras la app está abierta).
  const avisadas = new Set();
  setInterval(() => {
    const ahora = Date.now();
    ST.perfiles.forEach(p => pendientes(p).forEach(x => { const sg = x.s.sig; if (sg && sg.d.getTime() <= ahora + 6e4 && sg.d.getTime() > ahora - 30 * 6e4 && !avisadas.has(x.r.id + sg.k)) { avisadas.add(x.r.id + sg.k); toast('Hora de la dosis: ' + x.p.nombre + ' · ' + x.r.nombre); try { if (window.Notification && Notification.permission === 'granted') new Notification('Hora de la medicación', { body: x.p.nombre + ': ' + x.r.nombre + ' ' + (sg ? x.s.pl.dosis(sg.d) : ''), icon: 'icon-180.png' }); } catch (e) { } } }));
    if (!document.querySelector('#modal.on') && (S.V.tab === 'enfermedad' || S.V.tab === 'resumen' || !S.V.pid) && !document.querySelector('details[open]')) render();
  }, 60000);

  /* ---------- Acciones ---------- */
  async function accion(a, v, b, p) {
    if (b && b.dataset.pid) p = ST.perfiles.find(x => x.id === b.dataset.pid) || p;
    if (!p && a !== 't-ics') return false;
    const rec = id => recsDe(p.id).find(r => r.id === id);
    switch (a) {
      case 't-ep-nuevo': formEpisodio(p); return true;
      case 't-ep-edit': { const e = rec(v); e && formEpisodio(p, e); return true; }
      case 't-sint': { const e = rec(v); e && formSintomas(p, e); return true; }
      case 't-sint-edit': { const s = rec(v), e = s && rec(s.episodio); e && formSintomas(p, e, s); return true; }
      case 't-receta': { const e = rec(v); if (!e) return true; S.formRegistro(p, 'medicamento', null, { episodio: e.id, inicio: E.hoyISO(), hora: hhmm(new Date(Math.ceil(Date.now() / 18e5) * 18e5)), indicacion: e.titulo, prescriptor: e.medico || '' }); return true; }
      case 't-dar': { const m = rec(v); m && await dar(p, m, b.dataset.k != null ? b.dataset.k : slotCercano(p, m, new Date())); if (window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => { }); return true; }
      case 't-toma-edit': { const t = rec(v), m = t && rec(t.med); m && formToma(p, m, t.prog, t); return true; }
      case 't-ep-cerrar': { const e = rec(v); if (!e) return true; const ev = evolucion(sintomasDe(p.id, e.id)).filter(x => x.ult.v > 0); if (ev.length && !(await preguntar('Cerrar episodio', 'Todavía hay síntomas registrados: ' + ev.map(x => x.n).join(', ') + '. Si ya desaparecieron, conviene registrar los síntomas una última vez marcándolos «Sin síntoma». ¿Cerrar de todos modos?', 'Cerrar', false))) return true; await guardar('registros', { ...e, estado: 'resuelto', fin: E.hoyISO() }); toast('Episodio cerrado. Sigue disponible en el historial.'); return true; }
      case 't-ep-ver': { const e = rec(v); if (e) abrirModal(`<header><h2>${esc(e.titulo)}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>${tarjetaEpisodio(p, e, true)}<footer><button class="btn" id="t_reab">Reabrir</button><button class="btn" data-a="cerrar">Cerrar</button></footer>`); const ra = $('#t_reab'); if (ra) ra.onclick = async () => { cerrarModal(); await guardar('registros', { ...e, estado: 'activo', fin: '' }); }; const g = document.querySelector('#dlg [data-sg]'); if (g) grafSint(g, p, e); return true; }
      case 't-ep-pdf': { const e = rec(v); if (e && window.SALUD_PDF) window.SALUD_PDF.episodio(p, e); return true; }
      case 't-ics': { const m = rec(v), t = m && ics(p, m); if (!t) return true; const fn = 'medicacion-' + E.norm(p.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + E.norm(m.nombre).replace(/[^a-z0-9]+/g, '-').slice(0, 30) + '.ics'; const blob = new Blob([t], { type: 'text/calendar' }); const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = fn; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('Abra el archivo y toque «Agregar todo» para crear las alarmas en el Calendario.'); return true; }
    }
    return false;
  }
  window.TRAT = { tab, accion, resumen, familia, estado, plan, evolucion, episodios, medsDe, tomasDe, sintomasDe, SN, INT, EST_T, fDT, pDT, intervalo, COL, grafSint };
};
