/* Motor clínico: percentiles OMS (método LMS), dosis, vacunas y reglas de alerta. Sin dependencias. */
window.ENG = (() => {
  const R = window.REFS, W = window.WHO_LMS;
  const DAY = 864e5, MES = 30.4375;

  const parse = s => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return y ? new Date(y, (m || 1) - 1, d || 1) : null; };
  const hoyISO = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const dias = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const edadMeses = (nac, fecha) => { const a = parse(nac), b = parse(fecha || hoyISO()); return a && b ? (b - a) / DAY / MES : null; };
  const edadDosis = e => e === 0 ? 'al nacer' : edadTexto(e);
  const edadTexto = m => {
    if (m == null || isNaN(m)) return '—';
    if (m < 0) return 'por nacer';
    if (m < 1) return Math.max(0, Math.round(m * MES)) + ' días';
    if (m < 24) { const mm = Math.floor(m); return mm + (mm === 1 ? ' mes' : ' meses'); }
    const a = Math.floor(m / 12), r = Math.floor(m - a * 12);
    return a + ' años' + (r ? ' ' + r + (r === 1 ? ' mes' : ' meses') : '');
  };
  /* Edad corregida para prematuros (< 37 semanas) hasta los 24 meses */
  const edadCrec = (p, fecha) => {
    let m = edadMeses(p.nacimiento, fecha);
    const g = +((p.parto || {}).semanas || 0);
    if (m != null && g && g < 37 && m < 24) m -= (40 - g) * 7 / MES;
    return m;
  };

  /* ---------- LMS ---------- */
  const tabla = (ind, sexo) => (W[ind] || {})[sexo === 'M' ? 'M' : 'F'];
  const lms = (ind, sexo, m) => {
    const t = tabla(ind, sexo); if (!t || m == null || m < 0 || m > t[t.length - 1][0]) return null;
    const i = Math.min(Math.floor(m), t.length - 2), f = m - t[i][0], a = t[i], b = t[i + 1];
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
  };
  const valZ = ([L, M, S], z) => L === 0 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);
  const zDe = (ind, sexo, m, y) => {
    const p = lms(ind, sexo, m); if (!p || !(y > 0)) return null;
    const [L, M, S] = p;
    let z = L === 0 ? Math.log(y / M) / S : (Math.pow(y / M, L) - 1) / (L * S);
    if ((ind === 'wfa' || ind === 'bmi') && Math.abs(z) > 3) { // ajuste OMS para colas
      const s3 = valZ(p, z > 0 ? 3 : -3), s2 = valZ(p, z > 0 ? 2 : -2), d = Math.abs(s3 - s2);
      z = z > 0 ? 3 + (y - s3) / d : -3 + (y - s3) / d;
    }
    return Math.max(-6, Math.min(6, z));
  };
  const cdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const pct = z => z == null ? null : Math.min(99.9, Math.max(0.1, cdf(z) * 100));
  const pctTxt = z => { const p = pct(z); return p == null ? '—' : p < 1 ? '< P1' : p > 99 ? '> P99' : 'P' + Math.round(p); };
  const curva = (ind, sexo, m0, m1, zs) => { const out = []; const st = (m1 - m0) > 60 ? 2 : 1; for (let m = Math.max(0, Math.floor(m0)); m <= m1; m += st) { const p = lms(ind, sexo, m); if (p) out.push([m, ...zs.map(z => valZ(p, z))]); } return out; };
  const rangoInd = ind => { const t = tabla(ind, 'F'); return t ? t[t.length - 1][0] : 0; };

  /* Clasificación OMS */
  const clasif = (ind, z, m) => {
    if (z == null) return null;
    if (ind === 'bmi') {
      if (m < 60) return z > 3 ? ['Obesidad', 'urg'] : z > 2 ? ['Sobrepeso', 'att'] : z > 1 ? ['Riesgo de sobrepeso', 'info'] : z < -3 ? ['Emaciación severa', 'urg'] : z < -2 ? ['Emaciación', 'att'] : ['Normal', 'ok'];
      return z > 2 ? ['Obesidad', 'att'] : z > 1 ? ['Sobrepeso', 'att'] : z < -3 ? ['Delgadez severa', 'urg'] : z < -2 ? ['Delgadez', 'att'] : ['Normal', 'ok'];
    }
    if (ind === 'hfa') return z < -3 ? ['Talla baja severa', 'urg'] : z < -2 ? ['Talla baja', 'att'] : z > 3 ? ['Talla muy alta', 'att'] : ['Adecuada', 'ok'];
    if (ind === 'wfa') return z < -3 ? ['Bajo peso severo', 'urg'] : z < -2 ? ['Bajo peso', 'att'] : z > 2 ? ['Peso alto para la edad', 'info'] : ['Adecuado', 'ok'];
    if (ind === 'hc') return z < -2 ? ['Microcefalia', 'att'] : z > 2 ? ['Macrocefalia', 'att'] : ['Normal', 'ok'];
    return null;
  };

  /* Serie de mediciones con z por indicador */
  const mediciones = (p, recs) => recs.filter(r => r.tipo === 'medida' && r.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : 1).map(r => {
    const m = edadCrec(p, r.fecha), o = { r, m, fecha: r.fecha };
    const peso = +r.peso || null, talla = +r.talla || null, pc = +r.pc || null;
    if (peso) o.wfa = zDe('wfa', p.sexo, m, peso);
    if (talla) o.hfa = zDe('hfa', p.sexo, m, talla);
    if (peso && talla) { o.imc = peso / Math.pow(talla / 100, 2); o.bmi = zDe('bmi', p.sexo, m, o.imc); }
    if (pc) o.hc = zDe('hc', p.sexo, m, pc);
    return o;
  });
  const ultimo = (ms, campo) => { for (let i = ms.length - 1; i >= 0; i--) if (ms[i].r[campo] != null && ms[i].r[campo] !== '') return ms[i]; return null; };

  /* ---------- Medicamentos ---------- */
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const buscarMed = nombre => {
    const n = norm(nombre); if (!n) return null;
    for (const d of R.MED) { if (n.includes(norm(d.k)) || (d.al || []).some(a => n.includes(norm(a)))) return d; }
    for (const d of R.MED) if (n.includes(norm(d.n).split(' ')[0])) return d;
    return null;
  };
  const activo = (r, hoy) => r.tipo === 'medicamento' && (!r.fin || r.fin >= (hoy || hoyISO())) && (!r.inicio || r.inicio <= (hoy || hoyISO()));
  // Horario con dosis distintas según la hora: [{h:'08:00', d:'10'}, …]
  const horarioDe = r => Array.isArray(r && r.horario) ? r.horario.filter(x => x && /^\d{1,2}:\d{2}$/.test(x.h) && +String(x.d).replace(',', '.') > 0).map(x => ({ h: x.h.padStart(5, '0'), d: String(x.d).replace(',', '.') })).sort((a, b) => a.h < b.h ? -1 : 1) : [];
  const dosisTxt = r => { const hz = horarioDe(r), u = r.unidad || ''; return hz.length ? hz.map(x => `${x.d} ${u}`.trim() + ' (' + x.h + ')').join(' · ') : `${r.dosis || ''} ${u}`.trim(); };
  const comoML = r0 => { let r = r0; if (!r) return r; if (r.unidad === 'cc') r = { ...r, unidad: 'mL' }; const hz = horarioDe(r); if (hz.length) r = { ...r, dosis: String(Math.max(...hz.map(x => +x.d))), frecuencia: String(hz.length), _sumaH: hz.reduce((a, x) => a + +x.d, 0) }; return r; };
  const dosisMg = r0 => { const r = comoML(r0), d = +r.dosis; if (!(d > 0)) return null; if (r.unidad === 'mL' && +r.conc > 0) return d * +r.conc; if (r.unidad === 'mL' && !(+r.conc > 0)) return null; if (r.unidad === 'gotas' && +r.conc > 0) return d * +r.conc; return ['mg', 'UI', 'g', 'mcg', 'puff'].includes(r.unidad || 'mg') ? d : null; };

  /* Evalúa una prescripción: devuelve [{lvl, t}] */
  const evalDosis = (r0, p, pesoKg, m) => {
    const r = comoML(r0), d = buscarMed(r.nombre), out = [];
    if (!d) return { d: null, res: out };
    if (d.prohibe && m != null && m < d.prohibe[0]) out.push({ lvl: d.prohibe[1], t: d.prohibe[2] });
    if (d.minA && m != null && m < d.minA && !d.prohibe) out.push({ lvl: 'att', t: d.n + ': uso habitual a partir de los ' + edadTexto(d.minA) + '. Confirmar indicación con el pediatra.' });
    const mg = dosisMg(r), f = +r.frecuencia || 0;
    const uDef = d.u || 'mg';
    if (mg == null) { if (+r.dosis > 0 && (d.dk || d.dd || d.ab)) out.push({ lvl: 'info', t: 'Para verificar la dosis de ' + d.n + ' indique la concentración (mg/mL o mg/gota) del producto.' }); return { d, res: out, mg }; }
    if ((r.unidad || 'mg') !== uDef && !(r.unidad === 'mL' && uDef === 'mg') && !(r.unidad === 'gotas')) return { d, res: out, mg };
    const dia = r._sumaH ? mg / +r.dosis * r._sumaH : f ? mg * f : null, fx = v => (Math.round(v * 100) / 100).toLocaleString('es');
    if (d.md && mg > d.md * 1.02) out.push({ lvl: 'urg', t: 'Dosis por toma (' + fx(mg) + ' ' + uDef + ') supera el máximo habitual por dosis (' + fx(d.md) + ' ' + uDef + ').' });
    if (d.mday && dia && dia > d.mday * 1.02) out.push({ lvl: 'urg', t: 'Dosis diaria (' + fx(dia) + ' ' + uDef + ') supera el máximo diario habitual (' + fx(d.mday) + ' ' + uDef + ').' });
    if (pesoKg) {
      if (d.dk) { const k = mg / pesoKg; if (k > d.dk[1] * 1.1) out.push({ lvl: k > d.dk[1] * 1.5 ? 'urg' : 'att', t: 'Dosis por toma de ' + fx(k) + ' mg/kg: por encima del rango habitual (' + d.dk[0] + '–' + d.dk[1] + ' mg/kg/dosis).' }); else if (k < d.dk[0] * 0.8) out.push({ lvl: 'info', t: 'Dosis por toma de ' + fx(k) + ' mg/kg: por debajo del rango habitual (' + d.dk[0] + '–' + d.dk[1] + ' mg/kg/dosis); podría ser subterapéutica.' }); else out.push({ lvl: 'ok', t: fx(k) + ' mg/kg/dosis: dentro del rango habitual (' + d.dk[0] + '–' + d.dk[1] + ').' }); }
      if (d.dd && dia) { const k = dia / pesoKg; if (k > d.dd[1] * 1.1) out.push({ lvl: k > d.dd[1] * 1.5 ? 'urg' : 'att', t: 'Dosis diaria de ' + fx(k) + ' ' + uDef + '/kg/día: por encima del rango habitual (' + (d.dd[0] ? d.dd[0] + '–' : 'hasta ') + d.dd[1] + ').' }); else if (d.dd[0] && k < d.dd[0] * 0.8) out.push({ lvl: 'info', t: 'Dosis diaria de ' + fx(k) + ' ' + uDef + '/kg/día: por debajo del rango habitual (' + d.dd[0] + '–' + d.dd[1] + ').' }); else out.push({ lvl: 'ok', t: fx(k) + ' ' + uDef + '/kg/día: dentro del rango habitual.' }); }
      if (d.wbDose) { const b = d.wbDose.find(x => pesoKg >= x[0] && pesoKg <= x[1]); if (b && mg > b[2] * 1.1) out.push({ lvl: 'att', t: 'Para ' + fx(pesoKg) + ' kg la dosis habitual es ' + b[2] + ' mg por toma.' }); }
    } else if (d.dk || d.dd) out.push({ lvl: 'info', t: 'Registre un peso reciente para calcular mg/kg.' });
    if (d.ab && dia && m != null) { const b = d.ab.find(x => m >= x[0] && m <= x[1]); if (b) { if (dia > b[3] * 1.05) out.push({ lvl: dia > b[3] * 1.5 ? 'urg' : 'att', t: 'Dosis diaria ' + fx(dia) + ' ' + uDef + ': por encima del rango para la edad (' + (b[2] === b[3] ? b[3] : b[2] + '–' + b[3]) + ' ' + uDef + '/día).' }); else if (dia < b[2] * 0.95) out.push({ lvl: 'info', t: 'Dosis diaria ' + fx(dia) + ' ' + uDef + ': por debajo del rango para la edad (' + b[2] + '–' + b[3] + ').' }); else if (!d.dk && !d.dd) out.push({ lvl: 'ok', t: 'Dosis diaria dentro del rango para la edad (' + (b[2] === b[3] ? b[3] : b[2] + '–' + b[3]) + ' ' + uDef + '/día).' }); } }
    if (d.abUL && dia && m != null) { const b = d.abUL.find(x => m >= x[0] && m <= x[1]); if (b) out.push(dia > b[2] ? { lvl: 'att', t: fx(dia) + ' UI/día supera el límite superior tolerable para la edad (' + b[2] + ' UI/día).' } : { lvl: 'ok', t: fx(dia) + ' UI/día: dentro del límite seguro para la edad (máx. ' + b[2] + ').' }); }
    if (!f && (d.dd || d.ab || d.abUL || d.mday)) out.push({ lvl: 'info', t: 'Indique cuántas veces al día se administra para verificar la dosis diaria.' });
    return { d, res: out, mg, dia };
  };

  /* ---------- Vacunas ---------- */
  const vacunas = (p, recs) => {
    const esq = R.VAC[p.esquema || 'EC'] || R.VAC.EC, m = edadMeses(p.nacimiento), puestas = recs.filter(r => r.tipo === 'vacuna');
    const filas = [];
    for (const v of esq.lista) {
      if (v.sexo && p.sexo && v.sexo !== p.sexo) continue;
      if (v.anual != null) {
        const ult = puestas.filter(r => r.codigo === v.c).sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
        const toca = m >= v.anual, venc = !ult || dias(ult.fecha, hoyISO()) > 365;
        filas.push({ v, n: 0, edad: v.anual, rec: ult, estado: !toca ? 'futura' : venc ? 'pendiente' : 'puesta', anual: true });
        continue;
      }
      // Las dosis registradas sin número ocupan, por orden de fecha, las dosis que faltan.
      const deV = puestas.filter(r => r.codigo === v.c), asig = new Map();
      deV.filter(r => +r.dosisN >= 1).forEach(r => { if (!asig.has(+r.dosisN)) asig.set(+r.dosisN, r); });
      deV.filter(r => !(+r.dosisN >= 1)).sort((a, b) => (a.fecha || '') < (b.fecha || '') ? -1 : 1).forEach(r => { for (let k = 1; k <= v.d.length; k++) if (!asig.has(k)) { asig.set(k, r); break; } });
      v.d.forEach((e, i) => {
        const rec = asig.get(i + 1);
        const est = rec ? 'puesta' : m == null ? 'futura' : m >= e + 1 ? 'pendiente' : m >= e - 0.5 ? 'proxima' : 'futura';
        filas.push({ v, n: i + 1, total: v.d.length, edad: e, rec, estado: est });
      });
    }
    const otras = puestas.filter(r => !esq.lista.some(v => v.c === r.codigo));
    const debidas = filas.filter(f => !f.anual && f.estado !== 'futura' && f.estado !== 'proxima');
    const ok = debidas.filter(f => f.estado === 'puesta').length;
    return { esq, filas, otras, debidas: debidas.length, ok, pct: debidas.length ? Math.round(ok / debidas.length * 100) : 100 };
  };

  /* ---------- Alertas ---------- */
  const NIVEL = { urg: 0, att: 1, info: 2, ok: 3 };
  const alertas = (p, recs, perfiles, todos) => {
    const A = [], add = (lvl, cat, t, d, src) => A.push({ lvl, cat, t, d, src });
    const hoy = hoyISO(), m = edadMeses(p.nacimiento);
    if (m == null) { add('info', 'Perfil', 'Falta la fecha de nacimiento', 'Sin ella no se pueden calcular percentiles, vacunas ni dosis por edad.'); return A; }
    const ms = mediciones(p, recs), uP = ultimo(ms, 'peso'), uT = ultimo(ms, 'talla');
    const pesoKg = uP ? +uP.r.peso : null;
    const asd = !!(p.tea && p.tea.dx);

    /* Crecimiento */
    if (!ms.length) add('info', 'Crecimiento', 'Sin mediciones registradas', 'Agregue peso y talla (puede empezar por los datos del nacimiento) para activar las curvas de la OMS.');
    else {
      const lim = m < 12 ? 62 : m < 36 ? 120 : 200, d = dias(ms[ms.length - 1].fecha, hoy);
      if (d > lim) add('info', 'Crecimiento', 'Medición desactualizada', 'Última medición hace ' + d + ' días. Para su edad se recomienda medir cada ' + (m < 12 ? '1–2 meses' : m < 36 ? '3–4 meses' : '6 meses (o en cada control)') + '.', 'AAP Bright Futures');
      for (const [ind, nom] of [['wfa', 'Peso para la edad'], ['hfa', 'Talla para la edad'], ['bmi', 'IMC para la edad'], ['hc', 'Perímetro cefálico']]) {
        const u = [...ms].reverse().find(x => x[ind] != null); if (!u) continue;
        if (ind === 'wfa' && u.m > 120) continue;
        if (ind === 'hc' && u.m > 60) continue;
        const c = clasif(ind, u[ind], u.m);
        if (c) add(c[1], 'Crecimiento', nom + ': ' + c[0] + ' (' + pctTxt(u[ind]) + ')', 'Puntuación z ' + u[ind].toFixed(2) + ' según patrones OMS' + (ind === 'hc' && c[1] !== 'ok' && asd ? '. La macrocefalia es más frecuente en niñas y niños con TEA; coméntelo en el control.' : '.') + (c[1] !== 'ok' ? ' Conviene revisarlo con el pediatra.' : ''), u.m < 60 ? 'OMS 2006' : 'OMS 2007');
      }
      const ser = ind => ms.filter(x => x[ind] != null);
      const cambio = (ind, umbral, sube, txt) => {
        const s = ser(ind); if (s.length < 2) return; const b = s[s.length - 1];
        const a = [...s].reverse().find(x => dias(x.fecha, b.fecha) >= 60 && dias(x.fecha, b.fecha) <= 400); if (!a) return;
        const dz = b[ind] - a[ind];
        if (sube ? dz >= umbral : dz <= -umbral) add('att', 'Crecimiento', txt, 'Cambio de ' + (dz > 0 ? '+' : '') + dz.toFixed(2) + ' z entre ' + a.fecha + ' (' + pctTxt(a[ind]) + ') y ' + b.fecha + ' (' + pctTxt(b[ind]) + '). Cruzar dos líneas de percentil merece evaluación.', 'OMS / AAP');
      };
      cambio('wfa', 1, false, 'Caída en el carril de peso');
      if (m > 24) cambio('hfa', 0.75, false, 'Desaceleración de la talla');
      cambio('bmi', 1, true, 'Aumento rápido del IMC');
      const pz = ms.filter(x => x.r.peso).slice(-2);
      if (pz.length === 2 && dias(pz[0].fecha, pz[1].fecha) <= 90 && +pz[1].r.peso < +pz[0].r.peso * 0.95) add('att', 'Crecimiento', 'Pérdida de peso mayor al 5 %', 'De ' + pz[0].r.peso + ' kg a ' + pz[1].r.peso + ' kg en ' + dias(pz[0].fecha, pz[1].fecha) + ' días.');
    }

    /* Signos vitales recientes */
    const vit = recs.filter(r => r.tipo === 'medida' && r.fecha && dias(r.fecha, hoy) <= 7).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
    const temps = vit.filter(r => +r.temp > 0);
    if (temps.length) {
      const t = +temps[0].temp;
      if (t >= 38 && m < 3) add('urg', 'Signos vitales', 'Fiebre en menor de 3 meses', 'Temperatura de ' + t + ' °C. Requiere valoración médica inmediata.', 'AAP 2021 (lactante febril)');
      else if (t >= 40) add('urg', 'Signos vitales', 'Fiebre muy alta (' + t + ' °C)', 'Consulte hoy mismo. Acuda a urgencias si hay decaimiento, dificultad para respirar, manchas en la piel, rigidez de nuca o convulsión.');
      else if (t >= 38) add('att', 'Signos vitales', 'Fiebre registrada (' + t + ' °C)', 'Vigile hidratación y estado general. Consulte si dura más de 3 días' + (asd ? ' o si hay cambios de conducta marcados' : '') + '.');
      const dF = new Set(recs.filter(r => r.tipo === 'medida' && +r.temp >= 38 && dias(r.fecha, hoy) <= 6).map(r => r.fecha));
      if (dF.size >= 3) add('att', 'Signos vitales', 'Fiebre durante ' + dF.size + ' días', 'La fiebre de 3 o más días amerita valoración médica.', 'AAP');
    }
    const sat = vit.find(r => +r.spo2 > 0);
    if (sat && +sat.spo2 < 92) add('urg', 'Signos vitales', 'Saturación de oxígeno baja (' + sat.spo2 + ' %)', 'Por debajo de 92 % requiere atención médica urgente.', 'OMS / GINA');
    const pa = recs.filter(r => r.tipo === 'medida' && +r.pas > 0).sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
    if (pa && m >= 12) {
      const s = +pa.pas, di = +pa.pad || 0;
      if (m >= 156 ? (s >= 130 || di >= 80) : (s >= 120 || di >= 80)) add('att', 'Signos vitales', 'Presión arterial elevada (' + s + '/' + (di || '—') + ')', 'Confirmar en 3 visitas con técnica adecuada' + (m < 156 ? ' y comparar con tablas por percentil de talla' : '') + '.', 'AAP 2017 (hipertensión pediátrica)');
    }

    /* Medicación */
    const act = recs.filter(r => activo(r, hoy));
    const alerg = recs.filter(r => r.tipo === 'condicion' && r.clase === 'alergia' && r.estado !== 'resuelta').map(r => norm(r.nombre + ' ' + (r.notas || '')));
    const gruposAlerg = new Set(); alerg.forEach(a => R.ALERG.forEach(([re, g]) => { if (re.test(a)) gruposAlerg.add(g); }));
    const info = act.map(r => ({ r, ...evalDosis(r, p, pesoKg, m) }));
    for (const x of info) {
      const nom = x.r.nombre;
      x.res.forEach(o => add(o.lvl, 'Medicación', nom + (o.lvl === 'ok' ? ': dosis verificada' : ''), o.t, 'Formulario pediátrico de referencia'));
      if (x.d) {
        if (x.d.g && gruposAlerg.has(x.d.g)) add('urg', 'Medicación', 'Posible alergia: ' + nom, 'Tiene registrada una alergia al grupo «' + x.d.g + '». No administrar sin confirmar con el médico.');
        else if (x.d.g === 'cefalosporina' && gruposAlerg.has('penicilina')) add('att', 'Medicación', 'Cefalosporina con alergia a penicilina', 'Reactividad cruzada baja pero posible; confirmar con el médico.');
        if (alerg.some(a => a.includes(norm(x.d.k)) || a.includes(norm(nom)))) add('urg', 'Medicación', 'Alergia registrada a ' + nom, 'El medicamento activo coincide con una alergia registrada.');
        if (x.d.mon) add('info', 'Medicación', 'Vigilancia: ' + x.d.n, x.d.mon);
        if (x.d.valp && p.sexo === 'F' && m >= 96) add('att', 'Medicación', 'Valproato en niña/adolescente', 'Riesgo teratogénico alto. Las agencias (EMA, MHRA) exigen revisión anual del tratamiento y plan de prevención de embarazo desde la pubertad.', 'EMA 2018 / MHRA 2023');
      }
      if (x.r.fin && dias(hoy, x.r.fin) <= 2 && dias(hoy, x.r.fin) >= 0) add('info', 'Medicación', nom + ' termina el ' + x.r.fin, 'Complete el tratamiento indicado' + (x.d && /penicilina|cefalosporina|macrolido|sulfa/.test(x.d.g || '') ? ' (no suspender antibióticos antes de tiempo).' : '.'));
    }
    const prop = (d, c) => { const [t, v] = c.split(':'); return t === 'k' ? d.k === v : t === 'g' ? d.g === v : !!d[v]; };
    const ds = info.filter(x => x.d);
    R.INTER.forEach(([a, b, lvl, t]) => {
      const A1 = ds.filter(x => prop(x.d, a)), B1 = ds.filter(x => prop(x.d, b));
      const par = A1.flatMap(x => B1.filter(y => y.r !== x.r).map(y => [x, y]))[0];
      if (par) add(lvl, 'Interacciones', par[0].r.nombre + ' + ' + par[1].r.nombre, t, 'Referencias de interacciones farmacológicas');
    });
    const porClave = {}; ds.forEach(x => { (porClave[x.d.k] = porClave[x.d.k] || []).push(x.r.nombre); });
    Object.values(porClave).filter(v => v.length > 1).forEach(v => add('att', 'Medicación', 'Medicamento duplicado', v.join(' y ') + ' parecen ser el mismo principio activo.'));
    const aines = ds.filter(x => x.d.g === 'aine'); if (aines.length > 1) add('att', 'Medicación', 'Dos antiinflamatorios a la vez', aines.map(x => x.r.nombre).join(' y ') + ': no se recomienda combinarlos.');
    const antip = ds.filter(x => x.d.metab);
    if (antip.length) {
      const labs = recs.filter(r => r.tipo === 'laboratorio' && /gluc|lipid|colest|triglic|hba1c/i.test(norm(r.prueba)));
      const ultL = labs.sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
      if (!ultL || dias(ultL.fecha, hoy) > 365) add('att', 'Medicación', 'Control metabólico pendiente (' + antip.map(x => x.r.nombre).join(', ') + ')', 'Con antipsicóticos se recomienda glucosa y perfil lipídico en ayunas al inicio, a los 3 meses y luego cada año. ' + (ultL ? 'Último registro: ' + ultL.fecha + '.' : 'No hay resultados registrados.'), 'ADA/APA; AACAP');
      if (!uP || dias(uP.fecha, hoy) > 92) add('att', 'Medicación', 'Peso sin controlar con antipsicótico', 'Registre peso y talla al menos cada 3 meses mientras tome ' + antip.map(x => x.r.nombre).join(', ') + '.', 'AACAP');
    }
    if (ds.some(x => x.d.estim) && (!pa || dias(pa.fecha, hoy) > 183)) add('att', 'Medicación', 'Presión arterial sin control con estimulante', 'Con estimulantes se recomienda medir presión arterial y frecuencia cardíaca en cada control (al menos cada 6 meses).', 'AAP TDAH 2019');

    /* Vacunas */
    const V = vacunas(p, recs);
    const pend = V.filas.filter(f => f.estado === 'pendiente' && !f.anual);
    if (pend.length) add(pend.length > 2 ? 'att' : 'info', 'Vacunas', pend.length + (pend.length === 1 ? ' dosis posiblemente pendiente' : ' dosis posiblemente pendientes'), pend.slice(0, 6).map(f => f.v.n + ' (dosis ' + f.n + ', ' + edadDosis(f.edad) + ')').join(' · ') + (pend.length > 6 ? '…' : '') + '. Verifique el carnet: si ya están aplicadas, regístrelas.', V.esq.nombre);
    else if (V.debidas) add('ok', 'Vacunas', 'Esquema al día para la edad', V.ok + ' de ' + V.debidas + ' dosis que corresponden están registradas.', V.esq.nombre);
    const prox = V.filas.filter(f => f.estado === 'proxima');
    if (prox.length) add('info', 'Vacunas', 'Próximas vacunas', prox.map(f => f.v.n + ' (dosis ' + f.n + ')').join(' · '), V.esq.nombre);
    const flu = V.filas.find(f => f.anual && f.estado === 'pendiente');
    if (flu) add('info', 'Vacunas', 'Influenza: dosis anual', flu.rec ? 'Última dosis registrada: ' + flu.rec.fecha + '.' : 'No hay dosis de influenza registradas.', 'OMS / MSP');

    /* Controles preventivos */
    const visitas = recs.filter(r => r.tipo === 'consulta').sort((a, b) => a.fecha < b.fecha ? 1 : -1);
    const ctrl = visitas.find(v => v.clase === 'control');
    const intC = m < 12 ? 75 : m < 36 ? 190 : 380;
    if (!ctrl) add('info', 'Prevención', 'Registre el último control de niño sano', 'Se recomienda control ' + (m < 12 ? 'cada 1–3 meses' : m < 36 ? 'cada 3–6 meses' : 'anual') + '.', 'AAP Bright Futures / MSP');
    else if (dias(ctrl.fecha, hoy) > intC) add('att', 'Prevención', 'Control de niño sano vencido', 'Último control: ' + ctrl.fecha + ' (hace ' + dias(ctrl.fecha, hoy) + ' días).', 'AAP Bright Futures');
    if (m >= 12) { const od = visitas.find(v => v.clase === 'odontologia'); if (!od || dias(od.fecha, hoy) > 200) add('info', 'Prevención', 'Control odontológico', od ? 'Último: ' + od.fecha + '. Se recomienda cada 6 meses.' : 'Se recomienda desde el primer diente o el año de edad, cada 6 meses.' + (asd ? ' En TEA ayuda una visita de familiarización previa.' : ''), 'AAPD'); }
    if (m >= 36 && m <= 72) add('info', 'Prevención', 'Tamizaje de visión anual (3–6 años)', 'Pregunte por agudeza visual en el control anual.', 'AAP Bright Futures');
    if (m >= 108 && m <= 132) { const lip = recs.some(r => r.tipo === 'laboratorio' && /colest|lipid/i.test(norm(r.prueba))); if (!lip) add('info', 'Prevención', 'Perfil lipídico (9–11 años)', 'Tamizaje universal de colesterol recomendado una vez en esta edad.', 'AAP/NHLBI'); }
    if (m >= 144) add('info', 'Prevención', 'Tamizaje anual de ánimo (≥ 12 años)', 'Se recomienda tamizaje de depresión (PHQ-A) en el control anual' + (asd ? '; el riesgo es mayor en adolescentes con TEA.' : '.'), 'AAP / USPSTF');
    if (p.sexo === 'F' && m >= 96 && m < 192) add('info', 'Prevención', 'Pubertad', 'Registre la edad de inicio del desarrollo mamario y de la menarquia. Desarrollo mamario antes de los 8 años o ausencia de menarquia a los 15 años requieren evaluación.', 'AAP / Endocrine Society');

    /* Laboratorio fuera de rango */
    const ultLab = {}; recs.filter(r => r.tipo === 'laboratorio').forEach(r => { const k = norm(r.prueba); if (!ultLab[k] || ultLab[k].fecha < r.fecha) ultLab[k] = r; });
    Object.values(ultLab).forEach(r => { const v = +r.valor; if (isNaN(v)) return; if ((r.min !== '' && r.min != null && v < +r.min) || (r.max !== '' && r.max != null && v > +r.max)) add('att', 'Laboratorio', r.prueba + ' fuera de rango (' + r.valor + ' ' + (r.unidad || '') + ')', 'Referencia ' + (r.min || '—') + '–' + (r.max || '—') + '. Fecha ' + r.fecha + '.'); });

    /* Desarrollo (hitos) */
    if (m < 72 && p.hitos && Object.keys(p.hitos).length) {
      const falt = []; R.HITOS.forEach(([e, l]) => { if (e <= m - 1 && e >= m - 15) l.forEach((h, i) => { if (!p.hitos[e + '-' + i]) falt.push(h); }); });
      if (falt.length) add('att', 'Desarrollo', falt.length + ' hitos sin marcar para la edad', falt.slice(0, 4).join(' · ') + (falt.length > 4 ? '…' : '') + '. Coméntelo con el pediatra; la intervención temprana mejora los resultados.', 'CDC 2022');
    }

    /* Hermanos de niña con TEA */
    const herm = (perfiles || []).some(o => o.id !== p.id && o.tea && o.tea.dx);
    if (herm && !asd && m < 36) add('att', 'Neurodesarrollo', 'Tamizaje de autismo en hermana menor', R.TEA.hermanos + ' ' + (p.mchat ? 'Último M-CHAT registrado: ' + p.mchat + '.' : 'No hay M-CHAT registrado.'), 'AAP 2020');

    /* TEA */
    if (asd) {
      const dia = recs.filter(r => r.tipo === 'diario' && r.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
      const d14 = dia.filter(r => dias(r.fecha, hoy) <= 14);
      const s = R.SUENO.find(x => m >= x[0] && m <= x[1]);
      const sh = d14.filter(r => +r.sueno > 0).map(r => +r.sueno);
      if (sh.length >= 3 && s) { const pr = sh.reduce((a, b) => a + b, 0) / sh.length; add(pr < s[2] ? 'att' : 'ok', 'TEA · sueño', 'Sueño promedio ' + pr.toFixed(1) + ' h (últimos 14 días)', 'Recomendado para la edad: ' + s[2] + '–' + s[3] + ' h. ' + (pr < s[2] ? 'Refuerce rutina visual y horario fijo; si persiste, consulte (la melatonina es una opción de primera línea en TEA).' : 'Dentro de lo recomendado.'), 'AASM 2016 · AAN 2020'); }
      else if (!dia.length) add('info', 'TEA · seguimiento', 'Active el diario de seguimiento', 'Registrar sueño, crisis, deposiciones y alimentación permite detectar patrones y causas médicas de cambios de conducta.', 'AAP 2020');
      let sinDep = 0; for (let i = dia.length - 1; i >= 0 && dias(dia[i].fecha, hoy) <= 10; i--) { if (dia[i].deposicion === 'no') sinDep++; else if (dia[i].deposicion === 'si') break; }
      if (sinDep >= 3) add('att', 'TEA · digestivo', sinDep + ' días seguidos sin deposición', 'El estreñimiento es muy frecuente en TEA y puede causar irritabilidad, dolor y autolesiones. Consulte el manejo (hidratación, fibra, polietilenglicol según indicación).', 'ESPGHAN/NASPGHAN 2014');
      const cr = (a, b) => { const x = dia.filter(r => { const d = dias(r.fecha, hoy); return d >= a && d < b; }); return x.length ? x.reduce((s, r) => s + (+r.crisis || 0), 0) / x.length : null; };
      const c7 = cr(0, 7), c28 = cr(7, 35);
      if (c7 != null && c28 != null && c7 >= 1 && c7 > c28 * 1.5) add('att', 'TEA · conducta', 'Aumento de crisis/desregulación', 'Promedio de ' + c7.toFixed(1) + ' por día esta semana frente a ' + c28.toFixed(1) + ' en las semanas previas. Descarte causas médicas: dolor dental, otitis, estreñimiento, sueño, menstruación, efectos de medicamentos.', 'AAP 2020');
      const auto = dia.filter(r => r.autolesion && dias(r.fecha, hoy) <= 14).length;
      if (auto) add(auto >= 3 ? 'urg' : 'att', 'TEA · conducta', 'Autolesiones en ' + auto + ' de los últimos 14 días', 'Requiere evaluación médica y conductual pronta; busque desencadenantes y dolor no comunicado.', 'NICE CG170');
      const conv = dia.filter(r => r.convulsion && dias(r.fecha, hoy) <= 60);
      const epi = recs.some(r => r.tipo === 'condicion' && /epilep|convuls/i.test(norm(r.nombre)) && r.estado !== 'resuelta');
      if (conv.length) add(epi ? 'att' : 'urg', 'TEA · neurológico', 'Posible crisis convulsiva registrada (' + conv[conv.length - 1].fecha + ')', epi ? 'Informe al neurólogo y revise el plan de crisis.' : 'Un primer episodio requiere valoración médica y probablemente EEG. Si dura más de 5 minutos: emergencias (ECU 911).', 'NICE NG217');
      if (p.tea.selectiva) { const nut = recs.some(r => r.tipo === 'laboratorio' && /ferrit|hemoglob|vitamina d|25-oh|hemograma/i.test(norm(r.prueba)) && dias(r.fecha, hoy) <= 365); if (!nut) add('att', 'TEA · nutrición', 'Alimentación selectiva sin control de laboratorio', 'Sugerido: hemograma, ferritina y vitamina D (y B12, zinc o vitamina C según la dieta). Valorar derivación a nutrición o terapia de alimentación.', 'AAP 2020'); }
      if (!p.tea.genetica) add('info', 'TEA · estudios', 'Estudio genético recomendado', 'La AAP recomienda ofrecer microarreglo cromosómico y estudio de X frágil a toda persona con TEA. Marque en el perfil cuando esté hecho.', 'AAP 2020');
      const ses = recs.filter(r => r.tipo === 'sesion' && r.asistencia !== 'falto' && r.asistencia !== 'cancelada' && r.fecha).sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
      const ter = ses || visitas.find(v => v.clase === 'terapia') || dia.slice().reverse().find(r => +r.terapia > 0);
      if (!ter || dias(ter.fecha, hoy) > 30) add('info', 'TEA · intervención', 'Sin sesiones de terapia registradas en 30 días', 'Registre terapias (lenguaje, ocupacional, conductual) para seguir su continuidad.', 'AAP 2020');
      if (p.sexo === 'F' && m >= 96 && m < 168) add('info', 'TEA · pubertad', 'Preparar la pubertad con apoyos visuales', 'Historias sociales y secuencias visuales sobre higiene y menstruación facilitan la transición.', 'AAP 2020');
      if (m >= 156) add('info', 'TEA · transición', 'Planificar la transición a la adultez', 'Desde los 12–14 años: autonomía, salud mental, sexualidad y planificación a largo plazo.', 'AAP 2020');
    }

    A.sort((a, b) => NIVEL[a.lvl] - NIVEL[b.lvl]);
    return A;
  };

  return { parse, hoyISO, dias, edadMeses, edadTexto, edadDosis, edadCrec, lms, valZ, zDe, pct, pctTxt, curva, rangoInd, clasif, mediciones, ultimo, buscarMed, activo, dosisMg, evalDosis, horarioDe, dosisTxt, vacunas, alertas, norm, NIVEL };
})();
