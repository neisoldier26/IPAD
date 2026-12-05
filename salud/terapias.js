/* Salud Familiar: terapias (lenguaje, ocupacional, temprana…), sesiones, objetivos,
   observaciones de conducta (avances y retrocesos) y evaluación periódica de habilidades. */
window.instalarTera = function (S) {
  'use strict';
  const { E, fF, fN, recsDe, grafLinea, abrirModal, cerrarModal, ic, esc, $, toast, guardar, borrar, uid, preguntar } = S;

  const DISC = { lenguaje: 'Terapia de lenguaje', ocupacional: 'Terapia ocupacional', temprana: 'Estimulación temprana', conductual: 'Terapia conductual (ABA)', integracion: 'Integración sensorial', fisica: 'Fisioterapia', psicologia: 'Psicología', psicopedagogia: 'Psicopedagogía', musico: 'Musicoterapia', equino: 'Equinoterapia', neuro: 'Neurología / seguimiento médico', otra: 'Otra' };
  const AREAS = { comunicacion: 'Comunicación y lenguaje', social: 'Interacción social', conducta: 'Conducta y regulación emocional', sensorial: 'Procesamiento sensorial', motorFina: 'Motricidad fina', motorGruesa: 'Motricidad gruesa', autonomia: 'Autonomía (comer, vestirse, baño)', alimentacion: 'Alimentación', sueno: 'Sueño', juego: 'Juego e imitación', atencion: 'Atención y aprendizaje' };
  const TIPO_O = { avance: ['Avance', 'ok'], retroceso: ['Retroceso', 'urg'], nuevo: ['Conducta nueva', 'info'], preocupacion: ['Preocupación', 'att'], logro: ['Logro importante', 'ok'] };
  const ASIS = { asistio: ['Asistió', 'ok'], falto: ['Faltó', 'urg'], cancelada: ['Cancelada', 'att'], reprogramada: ['Reprogramada', 'info'] };
  const CONDUCTA = ['', 'Muy difícil', 'Difícil', 'Regular', 'Buena', 'Muy buena'];
  const NIVEL = ['No evaluado', 'No lo hace', 'Con mucha ayuda', 'Con algo de ayuda', 'Casi siempre solo/a', 'Lo domina'];
  const OBJ = { pendiente: ['Por iniciar', ''], progreso: ['En progreso', 'info'], logrado: ['Logrado', 'ok'] };
  const COL = ['#257de0', '#f47230', '#00b894', '#a35ad6', '#c62f2f', '#b8860b', '#1b998b', '#e84393', '#5f6c7b', '#2d3436', '#6c5ce7'];

  const terapias = pid => recsDe(pid).filter(r => r.tipo === 'terapia').sort((a, b) => (a.estado === 'finalizada') - (b.estado === 'finalizada') || ((b.inicio || '') > (a.inicio || '') ? 1 : -1));
  const sesiones = (pid, tid) => recsDe(pid).filter(r => r.tipo === 'sesion' && (!tid || r.terapia === tid)).sort((a, b) => (b.fecha || '') > (a.fecha || '') ? 1 : -1);
  const observaciones = pid => recsDe(pid).filter(r => r.tipo === 'observacion').sort((a, b) => (b.fecha || '') > (a.fecha || '') ? 1 : -1);
  const evaluaciones = pid => recsDe(pid).filter(r => r.tipo === 'evaluacion').sort((a, b) => (a.fecha || '') > (b.fecha || '') ? 1 : -1);
  const asistencia = ss => { const c = ss.filter(s => s.asistencia === 'asistio' || s.asistencia === 'falto'); return c.length ? Math.round(c.filter(s => s.asistencia === 'asistio').length / c.length * 100) : null; };
  const condiciones = (p) => { const c = recsDe(p.id).filter(r => r.tipo === 'condicion' && (r.clase === 'neurodesarrollo' || r.clase === 'discapacidad') && r.estado !== 'resuelta').map(r => r.nombre); if (p.tea && p.tea.dx && !c.some(x => /autis|tea\b/i.test(x))) c.unshift('Trastorno del espectro autista' + (p.tea.nivel ? ' (nivel ' + p.tea.nivel + ')' : '')); return c; };
  const t0 = d => E.parse(d).getTime();

  /* ---------- Pestaña ---------- */
  function tab(p, el) {
    const ts = terapias(p.id), act = ts.filter(t => t.estado !== 'finalizada'), ss = sesiones(p.id), os = observaciones(p.id), ev = evaluaciones(p.id), cond = condiciones(p);
    const hace30 = E.hoyISO() > '' ? E.dias : null; void hace30;
    const mes = ss.filter(s => E.dias(s.fecha, E.hoyISO()) <= 30 && s.asistencia === 'asistio').length, a = asistencia(ss.filter(s => E.dias(s.fecha, E.hoyISO()) <= 90));
    const o30 = os.filter(o => E.dias(o.fecha, E.hoyISO()) <= 30);
    el.innerHTML = `<div class="top" style="margin:0 0 14px"><div><h2 style="margin:0">Terapias y conducta</h2><p class="note">Bitácora de neurodesarrollo de ${esc(p.nombre)} para el equipo de especialistas.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="x-pdf">${ic('down', 16)} Informe para especialista</button><button class="btn p" data-a="x-obs">${ic('plus', 16)} Observación</button></div></div>
    <section class="card" style="margin-bottom:16px"><header><div><h2>Condición</h2><p>${cond.length ? esc(cond.join(' · ')) : 'Sin condición del neurodesarrollo registrada'}</p></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-a="x-cond">${ic('plus', 16)} Agregar condición</button><button class="btn sm" data-a="editar-perfil">${ic('edit', 16)} Perfil TEA</button></div></header>
    ${p.tea && p.tea.dx ? `<div class="note">${[p.tea.comunicacion && 'Comunicación: ' + p.tea.comunicacion, p.tea.sensorial && 'Sensorial: ' + p.tea.sensorial, p.tea.desencadenantes && 'Desencadenantes: ' + p.tea.desencadenantes, p.tea.estrategias && 'Le ayuda: ' + p.tea.estrategias].filter(Boolean).map(esc).join(' · ')}</div>` : '<p class="note">Si tiene diagnóstico de autismo, márquelo en «Perfil TEA»; para TDAH, retraso del lenguaje u otras, use «Agregar condición».</p>'}</section>
    <div class="kpis"><div class="kpi"><div class="l">Terapias activas</div><div class="v num">${act.length}</div><div class="s">${esc(act.map(t => DISC[t.disciplina] || t.disciplina).join(', ') || 'Ninguna')}</div></div>
      <div class="kpi"><div class="l">Sesiones · 30 días</div><div class="v num">${mes}</div><div class="s">${ss.length} registradas en total</div></div>
      <div class="kpi"><div class="l">Asistencia · 90 días</div><div class="v num">${a == null ? '—' : a + '<small>%</small>'}</div><div class="s">${a != null && a < 80 ? '<b class="dn">Baja: la constancia es clave</b>' : 'Sesiones asistidas'}</div></div>
      <div class="kpi"><div class="l">Avances · 30 días</div><div class="v num" style="color:var(--ok)">${o30.filter(o => o.clase === 'avance' || o.clase === 'logro').length}</div><div class="s">Retrocesos: <b style="color:var(--urg)">${o30.filter(o => o.clase === 'retroceso').length}</b> · preocupaciones: ${o30.filter(o => o.clase === 'preocupacion').length}</div></div></div>
    <div class="grid g2" style="margin-top:16px"><section class="card"><header><div><h2>Terapias</h2><p>Objetivos, sesiones y asistencia</p></div><button class="btn sm p" data-a="x-ter">${ic('plus', 16)} Terapia</button></header>
      ${ts.length ? ts.map(t => tarjeta(p, t)).join('') : '<div class="empty"><b>Sin terapias registradas</b>Agregue cada terapia (lenguaje, ocupacional, estimulación temprana…) con su terapeuta, frecuencia y objetivos.</div>'}</section>
    <section class="card"><header><div><h2>Bitácora de observaciones</h2><p>Avances, retrocesos y conductas nuevas en casa, escuela o terapia</p></div></header>
      <div class="seg" style="margin-bottom:10px;flex-wrap:wrap" id="xfil"><button class="on" data-f="">Todas</button>${Object.entries(TIPO_O).map(([k, v]) => `<button data-f="${k}">${v[0]}</button>`).join('')}</div>
      <div id="xobs">${listaObs(os)}</div></section></div>
    <section class="card" style="margin-top:16px"><header><div><h2>Evaluación de habilidades</h2><p>Califique cada área una vez al mes para ver la evolución en el tiempo</p></div><button class="btn sm p" data-a="x-eval">${ic('plus', 16)} Nueva evaluación</button></header>
      ${ev.length ? `${tablaEval(ev)}${ev.length > 1 ? `<div class="legend" style="margin-top:12px">${areasCon(ev).map((k, i) => `<span><i style="background:${COL[i % COL.length]}"></i>${esc(AREAS[k])}</span>`).join('')}</div><div class="fig" id="xEv" style="height:300px"></div>` : '<p class="note" style="margin-top:8px">Con una segunda evaluación aparecerá el gráfico de evolución.</p>'}` : '<div class="empty">Califique de 1 a 5 cómo lo hace en comunicación, interacción social, conducta, autonomía y otras áreas.</div>'}</section>
    <section class="card" style="margin-top:16px"><header><div><h2>Avances y retrocesos por mes</h2><p>Observaciones registradas en los últimos 12 meses</p></div></header><div class="legend"><span><i style="background:var(--ok)"></i>Avances y logros</span><span><i style="background:var(--urg)"></i>Retrocesos</span><span><i style="background:var(--att)"></i>Preocupaciones</span></div><div class="fig" id="xMes" style="height:220px"></div></section>`;
    if (ev.length > 1) grafEval($('#xEv'), ev);
    grafMes($('#xMes'), os);
    $('#xfil').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; $('#xfil').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('#xobs').innerHTML = listaObs(os.filter(o => !b.dataset.f || o.clase === b.dataset.f)); };
  }
  function tarjeta(p, t) {
    const ss = sesiones(p.id, t.id), a = asistencia(ss), ult = ss[0], obj = t.objetivos || [], log = obj.filter(o => o.e === 'logrado').length;
    return `<div class="card" style="box-shadow:none;padding:12px 14px;margin-bottom:10px;${t.estado === 'finalizada' ? 'opacity:.7' : ''}"><div style="display:flex;justify-content:space-between;gap:8px"><div><b>${esc(DISC[t.disciplina] || t.disciplina)}</b>${t.estado === 'finalizada' ? ' <span class="chip">Finalizada</span>' : ''}<div class="note">${esc([t.terapeuta, t.centro].filter(Boolean).join(' · '))}${t.frecuencia ? ' · ' + esc(t.frecuencia) + (+t.frecuencia === 1 ? ' sesión' : ' sesiones') + '/semana' : ''}${t.duracion ? ' · ' + esc(t.duracion) + ' min' : ''}</div><div class="note">Desde ${fF(t.inicio)}${t.fin ? ' hasta ' + fF(t.fin) : ''} · ${ss.filter(s => s.asistencia === 'asistio').length} ${ss.filter(s => s.asistencia === 'asistio').length === 1 ? 'sesión' : 'sesiones'}${a != null ? ' · asistencia ' + a + '%' : ''}${ult ? ' · última ' + fF(ult.fecha) : ''}</div></div><div style="display:flex"><button class="ib" data-a="x-ter-edit" data-v="${esc(t.id)}" aria-label="Editar">${ic('edit')}</button></div></div>
      ${obj.length ? `<div style="margin-top:8px"><div class="note" style="margin-bottom:4px">Objetivos (${log} de ${obj.length} logrados) · toque para cambiar el estado</div><div class="meter" style="margin-bottom:6px"><i style="width:${Math.round(log / obj.length * 100)}%;background:var(--ok)"></i></div>${obj.map((o, i) => `<button class="chip ${OBJ[o.e || 'pendiente'][1]}" style="margin:2px;cursor:pointer;white-space:normal;text-align:left" data-a="x-objetivo" data-v="${esc(t.id)}" data-i="${i}" title="${esc(OBJ[o.e || 'pendiente'][0])}">${o.e === 'logrado' ? '✓ ' : ''}${esc(o.t)}${o.e === 'logrado' && o.f ? ' · ' + fF(o.f) : ''}</button>`).join('')}</div>` : ''}
      ${t.estado !== 'finalizada' ? `<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm p" data-a="x-ses" data-v="${esc(t.id)}">${ic('check', 16)} Registrar sesión</button></div>` : ''}
      ${ss.length ? `<details style="margin-top:8px"><summary class="note" style="cursor:pointer">Ver sesiones (${ss.length})</summary>${ss.slice(0, 40).map(s => `<div style="border-top:1px solid var(--line);padding:8px 0;display:flex;justify-content:space-between;gap:8px"><div><b>${fF(s.fecha)}</b> <span class="chip ${ASIS[s.asistencia || 'asistio'][1]}">${ASIS[s.asistencia || 'asistio'][0]}</span>${+s.conducta && (s.asistencia || 'asistio') === 'asistio' ? ' <span class="note">· conducta ' + CONDUCTA[+s.conducta].toLowerCase() + '</span>' : ''}${s.actividades ? `<div class="note"><b>Trabajó:</b> ${esc(s.actividades)}</div>` : ''}${s.logros ? `<div class="note" style="color:var(--ok)"><b>Logros:</b> ${esc(s.logros)}</div>` : ''}${s.dificultades ? `<div class="note" style="color:var(--att)"><b>Dificultades:</b> ${esc(s.dificultades)}</div>` : ''}${s.casa ? `<div class="note"><b>Para casa:</b> ${esc(s.casa)}</div>` : ''}</div><div style="display:flex"><button class="ib" data-a="x-ses-edit" data-v="${esc(s.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(s.id)}" aria-label="Eliminar">${ic('del')}</button></div></div>`).join('')}</details>` : ''}</div>`;
  }
  const listaObs = os => os.length ? os.slice(0, 80).map(o => `<div style="border-top:1px solid var(--line);padding:9px 0;display:flex;justify-content:space-between;gap:8px"><div><span class="chip ${TIPO_O[o.clase][1]}">${TIPO_O[o.clase][0]}</span> <b>${fF(o.fecha)}</b> <span class="note">· ${esc(AREAS[o.area] || o.area || '')}${o.contexto ? ' · ' + esc(o.contexto) : ''}</span><div style="margin-top:3px">${esc(o.texto)}</div>${o.desencadenante ? `<div class="note">Antes de que pasara: ${esc(o.desencadenante)}</div>` : ''}${o.ayudo ? `<div class="note">Lo que ayudó: ${esc(o.ayudo)}</div>` : ''}</div><div style="display:flex"><button class="ib" data-a="x-obs-edit" data-v="${esc(o.id)}" aria-label="Editar">${ic('edit')}</button><button class="ib" data-a="eliminar" data-v="${esc(o.id)}" aria-label="Eliminar">${ic('del')}</button></div></div>`).join('') : '<div class="empty">Anote lo que observe: una palabra nueva, que tolera un ruido, una crisis distinta, que dejó de hacer algo que ya hacía…</div>';
  const areasCon = ev => Object.keys(AREAS).filter(k => ev.some(e => +((e.niveles || {})[k]) > 0));
  function tablaEval(ev) {
    const u = ev[ev.length - 1], a = ev.length > 1 ? ev[ev.length - 2] : null;
    return `<div class="scroll"><table class="stack"><thead><tr><th>Área</th><th>${fF(u.fecha)}</th>${a ? `<th>${fF(a.fecha)}</th><th>Cambio</th>` : ''}</tr></thead><tbody>${areasCon(ev).map(k => { const nu = +((u.niveles || {})[k]) || 0, na = a ? +((a.niveles || {})[k]) || 0 : 0; const d = a && nu && na ? nu - na : null; return `<tr><td>${esc(AREAS[k])}</td><td>${nu ? nu + ' · ' + NIVEL[nu] : '—'}</td>${a ? `<td>${na ? na + ' · ' + NIVEL[na] : '—'}</td><td>${d == null ? '' : d > 0 ? '<span class="chip ok">▲ mejoró</span>' : d < 0 ? '<span class="chip urg">▼ retrocedió</span>' : '<span class="chip">igual</span>'}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>${u.notas ? `<p class="note" style="margin-top:6px">${esc(u.notas)}</p>` : ''}<div style="margin-top:6px"><button class="btn sm ghost" data-a="x-eval-edit" data-v="${esc(u.id)}">${ic('edit', 16)} Editar la última evaluación</button></div>`;
  }
  function grafEval(el, ev) { grafLinea(el, { titulo: 'Evolución de habilidades', y: [0, 5], step: 1, fmt: v => NIVEL[Math.round(v)], series: areasCon(ev).map((k, i) => ({ n: AREAS[k], c: COL[i % COL.length], pts: ev.filter(e => +((e.niveles || {})[k]) > 0).map(e => [t0(e.fecha), +e.niveles[k]]) })) }); }
  function grafMes(el, os) {
    if (!el) return;
    const hoy = E.parse(E.hoyISO()), meses = [];
    for (let i = 11; i >= 0; i--) meses.push(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1));
    const MS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const grupos = [['var(--ok)', o => o.clase === 'avance' || o.clase === 'logro'], ['var(--urg)', o => o.clase === 'retroceso'], ['var(--att)', o => o.clase === 'preocupacion']];
    const dat = meses.map(d => grupos.map(([, f]) => os.filter(o => { const x = E.parse(o.fecha); return x && x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && f(o); }).length));
    const mx = Math.max(1, ...dat.flat());
    if (!os.length) { el.innerHTML = '<div class="empty">Sin observaciones</div>'; return; }
    const W = el.clientWidth || 760, H = el.clientHeight || 220, pl = 30, pr = 8, pt = 10, pb = 26, w = W - pl - pr, h = H - pt - pb, st = Math.max(1, Math.ceil(mx / 4)), top = Math.ceil(mx / st) * st;
    const Y = v => pt + h - v / top * h, gw = w / 12, bw = Math.min(14, (gw - 8) / 3);
    let g = '';
    for (let v = 0; v <= top; v += st) g += `<line x1="${pl}" x2="${pl + w}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--grid)"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" style="fill:var(--mut);font-size:12px">${v}</text>`;
    dat.forEach((vs, i) => { const x0 = pl + i * gw + (gw - bw * 3 - 4) / 2; vs.forEach((v, j) => { if (v) g += `<rect x="${x0 + j * (bw + 2)}" y="${Y(v)}" width="${bw}" height="${pt + h - Y(v)}" rx="2" style="fill:${grupos[j][0]}"><title>${v}</title></rect>`; }); g += `<text x="${pl + i * gw + gw / 2}" y="${pt + h + 18}" text-anchor="middle" style="fill:var(--mut);font-size:12px">${MS[meses[i].getMonth()]}</text>`; });
    el.innerHTML = `<svg role="img" aria-label="Observaciones por mes" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  }

  /* ---------- Formularios ---------- */
  const fld = (id, l, inner, w) => `<div class="f${w ? ' w' : ''}"><label for="${id}">${l}</label>${inner}</div>`;
  const sel = (id, opts, v) => `<select id="${id}">${Object.entries(opts).map(([k, x]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${esc(Array.isArray(x) ? x[0] : x)}</option>`).join('')}</select>`;
  const inp = (id, v, extra = '') => `<input id="${id}" value="${esc(v || '')}" ${extra}>`;
  const area = (id, v, ph = '') => `<textarea id="${id}" placeholder="${esc(ph)}">${esc(v || '')}</textarea>`;
  const val = id => ($('#' + id) ? $('#' + id).value.trim() : '');
  function formTerapia(p, t) {
    const x = t || { disciplina: 'lenguaje', inicio: E.hoyISO(), estado: 'activa' };
    abrirModal(`<header><h2>${t ? 'Editar terapia' : 'Nueva terapia'}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <form id="fte"><div class="form">${fld('x_d', 'Tipo de terapia *', sel('x_d', DISC, x.disciplina))}${fld('x_t', 'Terapeuta', inp('x_t', x.terapeuta))}${fld('x_c', 'Centro o lugar', inp('x_c', x.centro))}${fld('x_f', 'Sesiones por semana', inp('x_f', x.frecuencia, 'type="text" inputmode="decimal" autocomplete="off"'))}${fld('x_m', 'Duración de cada sesión (min)', inp('x_m', x.duracion, 'type="number" inputmode="numeric"'))}${fld('x_i', 'Inicio', inp('x_i', x.inicio, 'type="date"'))}${fld('x_e', 'Estado', sel('x_e', { activa: 'Activa', pausada: 'En pausa', finalizada: 'Finalizada' }, x.estado))}${fld('x_fi', 'Fin', inp('x_fi', x.fin, 'type="date"'))}
    ${fld('x_o', 'Objetivos (uno por línea)', area('x_o', (x.objetivos || []).map(o => o.t).join('\n'), 'Ej.:\nPedir lo que quiere con 2 palabras\nTolerar el corte de cabello\nVestirse la parte de arriba sola'), true)}${fld('x_n', 'Notas', area('x_n', x.notas), true)}</div>
    <footer>${t ? '<button type="button" class="btn danger" id="x_del">Eliminar</button>' : ''}<button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
    const del = $('#x_del'); if (del) del.onclick = async () => { cerrarModal(); if (await preguntar('Eliminar terapia', 'Se eliminará la terapia y sus ' + sesiones(p.id, t.id).length + ' sesiones registradas.', 'Eliminar')) { for (const s of sesiones(p.id, t.id)) await borrar('registros', s.id); await borrar('registros', t.id); toast('Eliminada.'); } };
    $('#fte').addEventListener('submit', async e => {
      e.preventDefault();
      const viejos = new Map((x.objetivos || []).map(o => [o.t, o]));
      const objetivos = val('x_o').split('\n').map(s => s.trim()).filter(Boolean).map(s => viejos.get(s) || { t: s, e: 'progreso' });
      const o = { ...(t || { id: uid('r'), pid: p.id, tipo: 'terapia' }), disciplina: val('x_d'), terapeuta: val('x_t'), centro: val('x_c'), frecuencia: val('x_f'), duracion: val('x_m'), inicio: val('x_i'), estado: val('x_e'), fin: val('x_fi'), objetivos, notas: val('x_n'), fecha: val('x_i') };
      if (o.estado === 'finalizada' && !o.fin) o.fin = E.hoyISO();
      cerrarModal(); await guardar('registros', o).catch(() => { }); toast('Terapia guardada.');
    });
  }
  function formSesion(p, t, s) {
    const x = s || { fecha: E.hoyISO(), asistencia: 'asistio', duracion: t.duracion || '' };
    abrirModal(`<header><h2>Sesión de ${esc((DISC[t.disciplina] || t.disciplina).toLowerCase())}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <form id="fse"><div class="form">${fld('s_f', 'Fecha', inp('s_f', x.fecha, 'type="date" required'))}${fld('s_a', 'Asistencia', sel('s_a', ASIS, x.asistencia))}${fld('s_d', 'Duración (min)', inp('s_d', x.duracion, 'type="number" inputmode="numeric"'))}${fld('s_c', 'Conducta en la sesión', `<select id="s_c">${CONDUCTA.map((c, i) => `<option value="${i || ''}" ${+x.conducta === i ? 'selected' : ''}>${c || '—'}</option>`).join('')}</select>`)}
    ${fld('s_ac', 'Qué se trabajó', area('s_ac', x.actividades, 'Actividades y objetivos de la sesión'), true)}${fld('s_l', 'Logros o avances', area('s_l', x.logros, 'Lo que logró hoy o lo que el terapeuta destacó'), true)}${fld('s_di', 'Dificultades', area('s_di', x.dificultades, 'Lo que le costó, conductas difíciles'), true)}${fld('s_ca', 'Indicaciones para casa', area('s_ca', x.casa, 'Ejercicios o recomendaciones del terapeuta'), true)}${fld('s_n', 'Notas', area('s_n', x.notas), true)}</div>
    <footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar sesión</button></footer></form>`);
    $('#fse').addEventListener('submit', async e => {
      e.preventDefault();
      const o = { ...(s || { id: uid('r'), pid: p.id, tipo: 'sesion', terapia: t.id }), fecha: val('s_f'), asistencia: val('s_a'), duracion: val('s_d'), conducta: val('s_c'), actividades: val('s_ac'), logros: val('s_l'), dificultades: val('s_di'), casa: val('s_ca'), notas: val('s_n'), disciplina: t.disciplina };
      cerrarModal(); await guardar('registros', o).catch(() => { }); toast('Sesión guardada.');
    });
  }
  function formObs(p, ob) {
    const x = ob || { fecha: E.hoyISO(), clase: 'avance', area: 'comunicacion', contexto: 'Casa' };
    abrirModal(`<header><h2>${ob ? 'Editar observación' : 'Nueva observación'}</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <form id="fob"><div class="seg" style="margin-bottom:12px;flex-wrap:wrap" id="o_cl">${Object.entries(TIPO_O).map(([k, v]) => `<button type="button" data-c="${k}" class="${x.clase === k ? 'on' : ''}">${v[0]}</button>`).join('')}</div>
    <div class="form">${fld('o_f', 'Fecha', inp('o_f', x.fecha, 'type="date" required'))}${fld('o_a', 'Área', sel('o_a', AREAS, x.area))}${fld('o_c', 'Dónde se observó', `<input id="o_c" list="dlCtx" value="${esc(x.contexto || '')}"><datalist id="dlCtx"><option value="Casa"><option value="Escuela"><option value="Terapia"><option value="Calle o lugar público"><option value="Consulta médica"></datalist>`)}${fld('o_q', 'Quién lo observó', inp('o_q', x.quien, 'placeholder="Mamá, papá, maestra, terapeuta…"'))}
    ${fld('o_t', 'Qué pasó *', area('o_t', x.texto, 'Describa lo que hizo o dejó de hacer. Ej.: dijo «agua» para pedir; se tapó los oídos y lloró en el supermercado; ya no come pollo'), true)}${fld('o_ds', 'Qué pasó antes (desencadenante)', area('o_ds', x.desencadenante, 'Opcional: ruido, cambio de rutina, hambre, cansancio…'), true)}${fld('o_ay', 'Qué ayudó o cómo se resolvió', area('o_ay', x.ayudo), true)}</div>
    <footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
    let clase = x.clase;
    $('#o_cl').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; clase = b.dataset.c; $('#o_cl').querySelectorAll('button').forEach(y => y.classList.toggle('on', y === b)); };
    $('#fob').addEventListener('submit', async e => {
      e.preventDefault(); if (!val('o_t')) { toast('Describa lo que observó.'); return; }
      const o = { ...(ob || { id: uid('r'), pid: p.id, tipo: 'observacion' }), clase, fecha: val('o_f'), area: val('o_a'), contexto: val('o_c'), quien: val('o_q'), texto: val('o_t'), desencadenante: val('o_ds'), ayudo: val('o_ay') };
      cerrarModal(); await guardar('registros', o).catch(() => { }); toast('Observación guardada.');
    });
  }
  function formEval(p, ev) {
    const prev = evaluaciones(p.id).pop(), x = ev || { fecha: E.hoyISO(), niveles: prev ? { ...prev.niveles } : {} };
    abrirModal(`<header><h2>Evaluación de habilidades</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <p class="note" style="margin:-6px 0 12px">Califique cómo lo hace hoy en cada área.${prev && !ev ? ' Se muestran los valores de la evaluación anterior (' + fF(prev.fecha) + '): cambie solo lo que haya variado.' : ''}</p>
    <form id="fev"><div class="form">${fld('v_f', 'Fecha', inp('v_f', x.fecha, 'type="date" required'))}${fld('v_q', 'Evaluado por', inp('v_q', x.quien, 'placeholder="Familia, terapeuta…"'))}</div>
    <div style="margin:10px 0">${Object.entries(AREAS).map(([k, n]) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--line);padding:6px 0"><span>${esc(n)}</span><select data-ar="${k}" style="width:auto;min-width:190px">${NIVEL.map((t, i) => `<option value="${i}" ${(+((x.niveles || {})[k]) || 0) === i ? 'selected' : ''}>${i ? i + ' · ' + t : '—'}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="form">${fld('v_n', 'Comentarios', area('v_n', x.notas), true)}</div>
    <footer><button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn p" type="submit">Guardar</button></footer></form>`);
    $('#fev').addEventListener('submit', async e => {
      e.preventDefault();
      const niveles = Object.fromEntries([...document.querySelectorAll('#fev [data-ar]')].map(s => [s.dataset.ar, +s.value]).filter(([, v]) => v > 0));
      const o = { ...(ev || { id: uid('r'), pid: p.id, tipo: 'evaluacion' }), fecha: val('v_f'), quien: val('v_q'), niveles, notas: val('v_n') };
      cerrarModal(); await guardar('registros', o).catch(() => { }); toast('Evaluación guardada.');
    });
  }

  /* ---------- Acciones ---------- */
  async function accion(a, v, b, p) {
    if (!p) return;
    const rec = id => recsDe(p.id).find(r => r.id === id);
    switch (a) {
      case 'x-ter': formTerapia(p); break;
      case 'x-ter-edit': { const t = rec(v); t && formTerapia(p, t); break; }
      case 'x-ses': { const t = rec(v); t && formSesion(p, t); break; }
      case 'x-ses-edit': { const s = rec(v), t = s && rec(s.terapia); t && formSesion(p, t, s); break; }
      case 'x-obs': formObs(p); break;
      case 'x-obs-edit': { const o = rec(v); o && formObs(p, o); break; }
      case 'x-eval': formEval(p); break;
      case 'x-eval-edit': { const o = rec(v); o && formEval(p, o); break; }
      case 'x-cond': S.formRegistro(p, 'condicion', null, { clase: 'neurodesarrollo', estado: 'activa' }); break;
      case 'x-objetivo': { const t = rec(v), i = +b.dataset.i; if (!t || !t.objetivos || !t.objetivos[i]) break; const o = t.objetivos.map(x => ({ ...x })), sig = { pendiente: 'progreso', progreso: 'logrado', logrado: 'pendiente' }[o[i].e || 'pendiente']; o[i].e = sig; o[i].f = sig === 'logrado' ? E.hoyISO() : ''; await guardar('registros', { ...t, objetivos: o }); if (sig === 'logrado') { toast('¡Objetivo logrado! Quedó registrado en la bitácora.'); await guardar('registros', { id: uid('r'), pid: p.id, tipo: 'observacion', clase: 'logro', fecha: E.hoyISO(), area: { lenguaje: 'comunicacion', ocupacional: 'autonomia', temprana: 'motorGruesa', conductual: 'conducta', integracion: 'sensorial', fisica: 'motorGruesa', psicologia: 'conducta', psicopedagogia: 'atencion' }[t.disciplina] || 'conducta', contexto: 'Terapia', texto: 'Objetivo logrado en ' + (DISC[t.disciplina] || t.disciplina).toLowerCase() + ': ' + o[i].t }); } break; }
      case 'x-pdf': if (window.formPDF) window.formPDF(p, 'especialista'); break;
    }
  }
  /* Texto para el asesor IA */
  function expediente(p) {
    const L = [], ts = terapias(p.id), os = observaciones(p.id).slice(0, 40), ev = evaluaciones(p.id);
    if (!ts.length && !os.length && !ev.length) return '';
    L.push('\nTERAPIAS:'); ts.forEach(t => { const ss = sesiones(p.id, t.id); L.push(`- ${DISC[t.disciplina] || t.disciplina} (${t.estado || 'activa'}) desde ${t.inicio || '?'}${t.frecuencia ? ', ' + t.frecuencia + '/semana' : ''}; ${ss.filter(s => s.asistencia === 'asistio').length} sesiones, asistencia ${asistencia(ss) ?? '—'}%. Objetivos: ${(t.objetivos || []).map(o => o.t + ' [' + OBJ[o.e || 'pendiente'][0] + ']').join('; ') || '—'}`); ss.slice(0, 5).forEach(s => L.push(`  · ${s.fecha}: ${[s.actividades, s.logros && 'logros: ' + s.logros, s.dificultades && 'dificultades: ' + s.dificultades].filter(Boolean).join(' | ')}`)); });
    if (os.length) { L.push('\nOBSERVACIONES DE CONDUCTA (recientes primero):'); os.forEach(o => L.push(`- ${o.fecha} [${TIPO_O[o.clase][0]} · ${AREAS[o.area] || o.area}] ${o.texto}${o.desencadenante ? ' (antes: ' + o.desencadenante + ')' : ''}`)); }
    if (ev.length) { L.push('\nEVALUACIONES DE HABILIDADES (1 no lo hace … 5 lo domina):'); ev.slice(-4).forEach(e => L.push(`- ${e.fecha}: ` + Object.entries(e.niveles || {}).map(([k, v]) => AREAS[k] + ' ' + v).join(', '))); }
    return L.join('\n');
  }
  window.TERA = { tab, accion, terapias, sesiones, observaciones, evaluaciones, asistencia, condiciones, areasCon, grafEval, grafMes, expediente, DISC, AREAS, TIPO_O, ASIS, CONDUCTA, NIVEL, OBJ, COL };
};
