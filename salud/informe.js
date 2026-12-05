/* Salud Familiar: informes en PDF con gráficos, para revisión por un profesional de la salud.
   Usa jsPDF (vendor/jspdf.umd.min.js) y los mismos gráficos del dashboard, rasterizados a PNG. */
window.instalarPDF = function (S) {
  'use strict';
  const { E, R, ST, fF, fN, recsDe, IND, graficoCrec, graficoPct, grafLinea, grafCol, ordDesc, CLASE_K, CLASE_C, MESES, abrirModal, ic, esc, $, toast } = S;
  const LIGHT = { bg: '#f3f6f6', card: '#ffffff', card2: '#f7faf9', ink: '#0f262b', mut: '#566b70', line: '#dce5e6', pri: '#0a7a71', pri2: '#075a53', pris: '#e0f1ee', urg: '#c62f2f', urgs: '#fbe7e6', att: '#b85c00', atts: '#fdf0e0', inf: '#2160c4', infs: '#e6eefb', ok: '#11804f', oks: '#e2f4ea', s1: '#257de0', s2: '#f47230', s3: '#00b894', grid: '#e7eded' };
  const RGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const NIV = { urg: ['URGENTE', LIGHT.urg], att: ['ATENCIÓN', LIGHT.att], info: ['SEGUIMIENTO', LIGHT.inf], ok: ['BIEN', LIGHT.ok] };

  let jsP = null;
  const cargar = () => window.jspdf ? Promise.resolve() : jsP || (jsP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = res; s.onerror = () => { jsP = null; rej(new Error('No se pudo cargar el generador de PDF')); }; document.head.appendChild(s); }));

  // Las fuentes estándar del PDF solo cubren Latin-1: se sustituyen los demás caracteres.
  const T = s => String(s == null ? '' : s).normalize('NFC')
    .replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/≤/g, '<=').replace(/≥/g, '>=')
    .replace(/→/g, '->').replace(/[•●]/g, '·').replace(/✓/g, 'OK').replace(/ /g, ' ').replace(/[^\x09\x0a\x0d\x20-\xff]/g, '');
  const sinMd = s => String(s || '').replace(/```[\s\S]*?```/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/(^|\s)[*_](\S.*?)[*_](?=\s|$)/g, '$1$2').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/`([^`]+)`/g, '$1');

  /* ---------- Gráficos del dashboard a PNG ---------- */
  async function grafico(dibuja, W = 760, H = 340) {
    const el = document.createElement('div');
    el.className = 'fig';
    el.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;min-height:0;background:#fff;` + Object.entries(LIGHT).map(([k, v]) => `--${k}:${v}`).join(';');
    document.body.appendChild(el);
    try {
      dibuja(el);
      const svg = el.querySelector('svg'); if (!svg) return null;
      const c = svg.cloneNode(true);
      c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', W); c.setAttribute('height', H); c.setAttribute('viewBox', `0 0 ${W} ${H}`);
      c.querySelectorAll('#cap,#hov,#xh,.tip').forEach(n => n.remove());
      c.querySelectorAll('[style]').forEach(n => n.setAttribute('style', n.getAttribute('style').replace(/var\(--([\w-]+)\)/g, (m, k) => LIGHT[k] || '#888')));
      ['fill', 'stroke'].forEach(a => c.querySelectorAll(`[${a}^="var("]`).forEach(n => n.setAttribute(a, n.getAttribute(a).replace(/var\(--([\w-]+)\)/, (m, k) => LIGHT[k] || '#888'))));
      c.setAttribute('style', 'font-family:Helvetica,Arial,sans-serif;background:#fff');
      const txt = new XMLSerializer().serializeToString(c);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(txt); });
      const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0, W, H);
      return { url: cv.toDataURL('image/png'), W, H };
    } catch (e) { console.error(e); return null; } finally { el.remove(); }
  }

  /* ---------- Maquetación ---------- */
  class Doc {
    constructor(p, titulo) {
      this.d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      this.p = p; this.titulo = titulo; this.M = 14; this.Wp = 210; this.Hp = 297; this.y = 0; this.pag = 0;
      this.nueva();
    }
    color(h, tipo = 'text') { const [r, g, b] = RGB(h); if (tipo === 'text') this.d.setTextColor(r, g, b); else if (tipo === 'fill') this.d.setFillColor(r, g, b); else this.d.setDrawColor(r, g, b); }
    nueva() {
      if (this.pag) this.d.addPage();
      this.pag++;
      const d = this.d, p = this.p;
      this.color(LIGHT.pri, 'fill'); d.rect(0, 0, this.Wp, 3, 'F');
      d.setFont('helvetica', 'bold'); d.setFontSize(9); this.color(LIGHT.pri); d.text(T('SALUD FAMILIAR · ' + this.titulo.toUpperCase()), this.M, 10);
      d.setFont('helvetica', 'normal'); this.color(LIGHT.mut);
      d.text(T(p.nombre + ' · ' + fF(p.nacimiento) + ' · ' + E.edadTexto(E.edadMeses(p.nacimiento))), this.Wp - this.M, 10, { align: 'right' });
      this.color(LIGHT.line, 'draw'); d.setLineWidth(.2); d.line(this.M, 12.5, this.Wp - this.M, 12.5);
      this.y = 19;
    }
    espacio(h) { if (this.y + h > this.Hp - 16) this.nueva(); }
    h1(t, sub) {
      const d = this.d; d.setFont('helvetica', 'bold'); d.setFontSize(20); this.color(LIGHT.ink); d.text(T(t), this.M, this.y + 6); this.y += 10;
      if (sub) { d.setFont('helvetica', 'normal'); d.setFontSize(10); this.color(LIGHT.mut); d.text(T(sub), this.M, this.y + 2); this.y += 7; }
    }
    h2(t, sub) {
      this.espacio(22); this.y += 3;
      const d = this.d; d.setFont('helvetica', 'bold'); d.setFontSize(13); this.color(LIGHT.pri2); d.text(T(t), this.M, this.y + 4);
      this.color(LIGHT.pri, 'draw'); d.setLineWidth(.5); d.line(this.M, this.y + 6.2, this.Wp - this.M, this.y + 6.2); this.y += 9;
      if (sub) { d.setFont('helvetica', 'normal'); d.setFontSize(8.5); this.color(LIGHT.mut); const l = d.splitTextToSize(T(sub), this.Wp - 2 * this.M); d.text(l, this.M, this.y + 2.5); this.y += l.length * 3.6 + 1.5; }
    }
    h3(t) { this.espacio(12); const d = this.d; d.setFont('helvetica', 'bold'); d.setFontSize(10.5); this.color(LIGHT.ink); d.text(T(t), this.M, this.y + 4); this.y += 6.5; }
    parrafo(t, { tam = 9.5, color = LIGHT.ink, negrita = false, sangria = 0 } = {}) {
      const d = this.d; d.setFont('helvetica', negrita ? 'bold' : 'normal'); d.setFontSize(tam); this.color(color);
      const lin = d.splitTextToSize(T(t), this.Wp - 2 * this.M - sangria), lh = tam * .42;
      lin.forEach(l => { this.espacio(lh + 1); d.text(l, this.M + sangria, this.y + lh); this.y += lh; });
      this.y += 1.5;
    }
    markdown(md) {
      sinMd(md).split('\n').forEach(l => {
        const t = l.trim(); if (!t) { this.y += 1.5; return; }
        let m;
        if ((m = t.match(/^#{1,6}\s+(.*)/))) this.h3(m[1]);
        else if ((m = t.match(/^[-*+]\s+(.*)/))) this.parrafo('·  ' + m[1], { sangria: 3 });
        else if ((m = t.match(/^(\d+)[.)]\s+(.*)/))) this.parrafo(m[1] + '.  ' + m[2], { sangria: 3 });
        else if (/^\|/.test(t)) { if (!/^\|?\s*:?-{2,}/.test(t)) this.parrafo(t.replace(/^\||\|$/g, '').split('|').map(x => x.trim()).join('   ·   '), { tam: 8.5 }); }
        else this.parrafo(t);
      });
    }
    kpis(items) {
      const n = items.length, gap = 3, cols = Math.min(4, n), w = (this.Wp - 2 * this.M - gap * (cols - 1)) / cols, h = 17, d = this.d;
      items.forEach((k, i) => {
        if (i % cols === 0) { if (i) this.y += h + gap; this.espacio(h + 2); }
        const x = this.M + (i % cols) * (w + gap);
        this.color(LIGHT.card2, 'fill'); this.color(LIGHT.line, 'draw'); d.setLineWidth(.2); d.roundedRect(x, this.y, w, h, 2, 2, 'FD');
        d.setFont('helvetica', 'normal'); d.setFontSize(7.5); this.color(LIGHT.mut); d.text(T(k[0]).toUpperCase(), x + 3, this.y + 5);
        d.setFont('helvetica', 'bold'); d.setFontSize(12); this.color(k[3] || LIGHT.ink); d.text(T(k[1]), x + 3, this.y + 11);
        if (k[2]) { d.setFont('helvetica', 'normal'); d.setFontSize(7); this.color(LIGHT.mut); d.text(d.splitTextToSize(T(k[2]), w - 5)[0], x + 3, this.y + 15); }
      });
      this.y += h + 5;
    }
    tabla(cols, filas, { vacio = 'Sin registros.', tam = 8.3, colorFila } = {}) {
      const d = this.d, W = this.Wp - 2 * this.M, tot = cols.reduce((a, c) => a + (c[1] || 1), 0), ws = cols.map(c => W * (c[1] || 1) / tot), lh = tam * .4, pad = 1.6;
      if (!filas.length) { this.parrafo(vacio, { tam: 9, color: LIGHT.mut }); return; }
      const cab = () => {
        d.setFont('helvetica', 'bold'); d.setFontSize(tam);
        const ls = cols.map((c, i) => d.splitTextToSize(T(c[0]), ws[i] - 2 * pad)), hh = Math.max(...ls.map(l => l.length)) * lh + 3.8;
        this.espacio(hh + 3); this.color(LIGHT.pris, 'fill'); d.rect(this.M, this.y, W, hh, 'F'); this.color(LIGHT.pri2);
        let x = this.M; ls.forEach((l, i) => { d.text(l, x + pad, this.y + 1.9 + lh * .85); x += ws[i]; });
        this.y += hh;
      };
      cab();
      filas.forEach((f, ri) => {
        d.setFont('helvetica', 'normal'); d.setFontSize(tam);
        const celdas = f.map((v, i) => d.splitTextToSize(T(v), ws[i] - 2 * pad)), h = Math.max(...celdas.map(c => c.length)) * lh + 2 * pad + .6;
        if (this.y + h > this.Hp - 16) { this.nueva(); cab(); d.setFont('helvetica', 'normal'); d.setFontSize(tam); }
        if (ri % 2) { this.color(LIGHT.card2, 'fill'); d.rect(this.M, this.y, W, h, 'F'); }
        let x = this.M;
        celdas.forEach((c, i) => { const col = colorFila ? colorFila(f, i) : null; this.color(col || LIGHT.ink); if (col) d.setFont('helvetica', 'bold'); d.text(c, x + pad, this.y + pad + lh * .85); d.setFont('helvetica', 'normal'); x += ws[i]; });
        this.color(LIGHT.line, 'draw'); d.setLineWidth(.15); d.line(this.M, this.y + h, this.M + W, this.y + h);
        this.y += h;
      });
      this.y += 4;
    }
    imagen(g, titulo, nota) {
      if (!g) return;
      const w = this.Wp - 2 * this.M, h = w * g.H / g.W;
      this.espacio(h + (titulo ? 8 : 0) + (nota ? 6 : 0));
      if (titulo) this.h3(titulo);
      this.d.addImage(g.url, 'PNG', this.M, this.y, w, h, undefined, 'FAST'); this.y += h + 2;
      if (nota) this.parrafo(nota, { tam: 7.5, color: LIGHT.mut });
      this.y += 2;
    }
    leyenda(items) {
      const d = this.d; let x = this.M; d.setFontSize(7.5); d.setFont('helvetica', 'normal');
      items.forEach(([c, t]) => { const w = d.getTextWidth(T(t)) + 10; if (x + w > this.Wp - this.M) { x = this.M; this.y += 4.5; } this.color(c, 'fill'); d.rect(x, this.y - .2, 3, 3, 'F'); this.color(LIGHT.mut); d.text(T(t), x + 4.5, this.y + 2.4); x += w; });
      this.y += 4.5;
    }
    cerrar() {
      const d = this.d, n = d.getNumberOfPages(), f = new Date().toLocaleString('es');
      for (let i = 1; i <= n; i++) {
        d.setPage(i); d.setFont('helvetica', 'normal'); d.setFontSize(7); this.color(LIGHT.mut);
        d.setFontSize(6.5); d.text(d.splitTextToSize(T('Generado el ' + f + ' con Salud Familiar. Documento de apoyo basado en registros familiares y guías OMS, CDC, AAP, NICE y MSP; no sustituye la valoración clínica.'), this.Wp - 2 * this.M - 26), this.M, this.Hp - 9); d.setFontSize(7);
        d.text(T('Página ' + i + ' de ' + n), this.Wp - this.M, this.Hp - 8, { align: 'right' });
      }
      return d.output('blob');
    }
  }

  /* ---------- Secciones ---------- */
  const SECC = [
    ['resumen', 'Resumen e indicadores', true], ['alertas', 'Alertas y estado clínico', true], ['crec', 'Gráficos de crecimiento (OMS)', true],
    ['medidas', 'Tabla de mediciones y signos vitales', true], ['meds', 'Medicación y verificación de dosis', true], ['vac', 'Vacunación', true],
    ['enf', 'Enfermedades recientes, síntomas y tomas', true], ['cond', 'Condiciones y alergias', true], ['cons', 'Consultas y atenciones', true], ['lab', 'Laboratorio (tabla y tendencias)', true],
    ['diario', 'Registro diario: sueño y crisis (30 días)', true], ['ter', 'Terapias, conducta y evaluación de habilidades', true], ['des', 'Desarrollo, hitos y TEA', true], ['docs', 'Lista de documentos', true], ['ia', 'Última revisión del asesor IA', true],
  ];
  const PRESETS = {
    completo: SECC.map(s => s[0]),
    graficos: ['resumen', 'crec', 'lab', 'diario'],
    consulta: ['resumen', 'alertas', 'crec', 'meds', 'enf', 'vac', 'cond', 'cons', 'lab'],
    tea: ['resumen', 'alertas', 'meds', 'diario', 'ter', 'des', 'cond'],
    especialista: ['resumen', 'ter', 'des', 'diario', 'meds', 'cond', 'alertas'],
  };

  async function construir(p, sel, titulo) {
    await cargar();
    const D = new Doc(p, titulo), recs = recsDe(p.id), m = E.edadMeses(p.nacimiento), ms = E.mediciones(p, recs), a = S.AL()[p.id] || [], v = E.vacunas(p, recs);
    const uP = E.ultimo(ms, 'peso'), uT = E.ultimo(ms, 'talla'), uB = [...ms].reverse().find(x => x.bmi != null), kg = uP ? +uP.r.peso : null;
    const pa = p.parto || {}, t = p.tea || {};
    D.h1(p.nombre, titulo + ' · ' + fF(E.hoyISO()));
    D.tabla([['Fecha de nacimiento', 1], ['Edad', 1], ['Sexo', .7], ['Grupo sanguíneo', .8], ['Pediatra', 1.3], ['Seguro', 1]], [[fF(p.nacimiento), E.edadTexto(m), p.sexo === 'M' ? 'Masculino' : 'Femenino', p.sangre || '—', [p.pediatra, p.telPediatra].filter(Boolean).join(' · ') || '—', p.seguro || '—']]);
    const alergias = recs.filter(r => r.tipo === 'condicion' && r.clase === 'alergia' && r.estado !== 'resuelta');
    D.parrafo('ALERGIAS: ' + (alergias.map(r => r.nombre + (r.severidad ? ' (' + r.severidad + ')' : '')).join(', ') || 'ninguna conocida'), { negrita: true, color: alergias.length ? LIGHT.urg : LIGHT.ink });
    if (pa.semanas || pa.peso) D.parrafo(`Nacimiento: ${pa.semanas ? pa.semanas + ' semanas' : ''}${pa.peso ? ' · ' + pa.peso + ' g' : ''}${pa.talla ? ' · ' + pa.talla + ' cm' : ''}${pa.pc ? ' · PC ' + pa.pc + ' cm' : ''}${pa.apgar ? ' · Apgar ' + pa.apgar : ''}${pa.tipo ? ' · ' + pa.tipo : ''}`, { tam: 8.5, color: LIGHT.mut });

    if (sel.includes('resumen')) {
      D.h2('Resumen');
      const cb = uB ? E.clasif('bmi', uB.bmi, uB.m) : null, u = a.filter(x => x.lvl === 'urg').length, at = a.filter(x => x.lvl === 'att').length;
      D.kpis([
        ['Peso', uP ? fN(uP.r.peso, 2) + ' kg' : '—', uP ? (uP.wfa != null && uP.m <= 120 ? E.pctTxt(uP.wfa) + ' · ' : '') + fF(uP.fecha) : ''],
        ['Talla', uT ? fN(uT.r.talla) + ' cm' : '—', uT ? (uT.hfa != null ? E.pctTxt(uT.hfa) + ' · ' : '') + fF(uT.fecha) : ''],
        ['IMC', uB ? fN(uB.imc) + ' kg/m2' : '—', cb ? cb[0] + ' · ' + E.pctTxt(uB.bmi) : ''],
        ['Vacunas', v.ok + ' / ' + v.debidas, v.pct + '% de las dosis para la edad'],
        ['Medicamentos activos', String(recs.filter(r => E.activo(r)).length), recs.filter(r => E.activo(r)).map(r => r.nombre).join(', ') || 'Ninguno'],
        ['Alertas urgentes', String(u), '', u ? LIGHT.urg : LIGHT.ink], ['Alertas de atención', String(at), '', at ? LIGHT.att : LIGHT.ink],
        ['Condiciones activas', String(recs.filter(r => r.tipo === 'condicion' && r.clase !== 'alergia' && r.estado !== 'resuelta').length), recs.filter(r => r.tipo === 'condicion' && r.clase !== 'alergia' && r.estado !== 'resuelta').map(r => r.nombre).join(', ')],
      ]);
    }
    if (sel.includes('alertas')) {
      D.h2('Alertas y estado clínico', 'Revisión automática con patrones OMS, dosis pediátricas de referencia, interacciones, esquemas de vacunación y guías de TEA.');
      const ord = { urg: 0, att: 1, info: 2, ok: 3 };
      D.tabla([['Nivel', 1.1], ['Área', .9], ['Hallazgo', 2.2], ['Detalle', 3]], a.slice().sort((x, y) => ord[x.lvl] - ord[y.lvl]).map(x => [NIV[x.lvl][0], x.cat || '', x.t, (x.d || '') + (x.src ? ' [' + x.src + ']' : '')]), { colorFila: (f, i) => i === 0 ? Object.values(NIV).find(n => n[0] === f[0])[1] : null, vacio: 'Sin alertas.' });
    }
    if (sel.includes('crec')) {
      D.h2('Crecimiento', 'Patrones de crecimiento OMS 2006 (0-5 años) y referencia OMS 2007 (5-19 años). Bandas: P15-P85 y P3-P97; línea central: mediana (P50).' + (pa.semanas && +pa.semanas < 37 ? ' Edad corregida por prematuridad hasta los 24 meses.' : ''));
      const inds = ['wfa', 'hfa', 'bmi', 'hc'].filter(k => { const r = E.rangoInd(k); return m <= r + 1 || ms.some(x => x[k] != null && x.m <= r); });
      for (const k of inds) {
        const g = await grafico(el => graficoCrec(el, p, k));
        if (g) { D.espacio(95); D.h3(IND[k][0] + ' (' + IND[k][1] + ')'); D.leyenda([[LIGHT.ink, 'Mediciones'], [LIGHT.pri, 'Mediana P50'], ['#b7dcd8', 'P15-P85'], ['#d6ebe9', 'P3-P97']]); D.imagen(g); }
      }
      const gp = await grafico(el => graficoPct(el, ms, m), 760, 300);
      if (gp) { D.espacio(90); D.h3('Evolución de percentiles'); D.leyenda([[LIGHT.s1, 'Peso'], [LIGHT.s2, 'Talla'], [LIGHT.s3, 'IMC']]); D.imagen(gp, null, 'Banda sombreada: P15-P85. Un cambio mayor de dos carriles de percentil merece evaluación.'); }
    }
    if (sel.includes('medidas')) {
      D.h2('Mediciones y signos vitales');
      const z = (x, k) => x[k] != null ? ' (' + E.pctTxt(x[k]) + ', z ' + x[k].toFixed(2) + ')' : '';
      D.tabla([['Fecha', .9], ['Edad', 1], ['Peso', 1.3], ['Talla', 1.3], ['IMC', 1.2], ['P. cefálico', 1], ['Signos vitales', 1.3]], ms.slice().reverse().map(x => [fF(x.fecha), E.edadTexto(x.m), x.r.peso ? fN(x.r.peso, 2) + ' kg' + z(x, 'wfa') : '', x.r.talla ? fN(x.r.talla) + ' cm' + z(x, 'hfa') : '', x.imc ? fN(x.imc) + z(x, 'bmi') : '', x.r.pc ? fN(x.r.pc) + ' cm' + z(x, 'hc') : '', [x.r.temp && x.r.temp + ' °C', x.r.fc && 'FC ' + x.r.fc, x.r.fr && 'FR ' + x.r.fr, x.r.spo2 && 'SpO2 ' + x.r.spo2 + '%', x.r.pas && 'PA ' + x.r.pas + '/' + (x.r.pad || '')].filter(Boolean).join(' · ')]));
    }
    if (sel.includes('meds')) {
      D.h2('Medicación', kg ? 'Dosis verificadas con el último peso: ' + fN(kg, 2) + ' kg (' + fF(uP.fecha) + ').' : 'Sin peso registrado: no se pudo verificar la dosis por kg.');
      const act = recs.filter(r => E.activo(r));
      D.h3('Activos');
      D.tabla([['Medicamento', 1.3], ['Dosis', 1.4], ['Desde', .8], ['Indicación', 1.1], ['Verificación', 2.6]], act.map(r => { const ev = E.evalDosis(r, p, kg, m); return [r.nombre + (r.via ? ' (' + r.via + ')' : ''), `${r.dosis || ''} ${r.unidad || ''}${(r.unidad === 'mL' || r.unidad === 'cc') && r.conc && ev.mg ? ' = ' + fN(ev.mg, 1) + ' mg' : ''}${r.frecuencia ? ' x ' + r.frecuencia + '/día' : ''}`, fF(r.inicio), r.indicacion || '', ev.res.map(o => (NIV[o.lvl] ? NIV[o.lvl][0] + ': ' : '') + o.t).join(' | ') || (ev.d ? 'Sin rangos automáticos' : 'No está en la base local')]; }), { vacio: 'Sin medicamentos activos.' });
      const hist = ordDesc(recs.filter(r => r.tipo === 'medicamento' && !E.activo(r)), 'inicio');
      if (hist.length) { D.h3('Historial'); D.tabla([['Medicamento', 1.4], ['Dosis', 1.3], ['Periodo', 1.4], ['Indicación', 1.5], ['Prescriptor', 1]], hist.map(r => [r.nombre, `${r.dosis || ''} ${r.unidad || ''}${r.frecuencia ? ' x ' + r.frecuencia + '/día' : ''}`, fF(r.inicio) + ' - ' + (r.fin ? fF(r.fin) : ''), r.indicacion || '', r.prescriptor || ''])); }
    }
    if (sel.includes('vac')) {
      D.h2('Vacunación · ' + v.esq.nombre, v.ok + ' de ' + v.debidas + ' dosis que corresponden a la edad están registradas (' + v.pct + '%). ' + (v.esq.nota || ''));
      const est = { puesta: 'Aplicada', pendiente: 'SIN REGISTRO', proxima: 'Próxima', futura: 'Futura' };
      D.tabla([['Edad', 1], ['Vacuna', 2.2], ['Dosis', .7], ['Estado', 1], ['Aplicada', 1.4]], v.filas.filter(f => f.estado !== 'futura').map(f => [f.anual ? 'Anual desde ' + E.edadTexto(f.edad) : E.edadDosis(f.edad), f.v.n, f.anual ? 'Anual' : f.n + ' de ' + f.total, est[f.estado], f.rec ? fF(f.rec.fecha) + (f.rec.lote ? ' · lote ' + f.rec.lote : '') : '']), { colorFila: (f, i) => i === 3 && f[3] === 'SIN REGISTRO' ? LIGHT.att : null });
      if (v.otras.length) { D.h3('Otras vacunas registradas'); D.tabla([['Fecha', 1], ['Vacuna', 2.2], ['Dosis', .7], ['Lote / lugar', 1.6]], ordDesc(v.otras).map(r => [fF(r.fecha), r.nombre || r.codigo, r.dosisN || '', [r.lote, r.lugar].filter(Boolean).join(' · ')])); }
    }
    if (sel.includes('enf') && window.TRAT) {
      const eps = TRAT.episodios(p.id).filter(e => e.estado !== 'resuelto' || E.dias(e.fin || e.inicio, E.hoyISO()) <= 90);
      if (eps.length) for (const ep of eps) await seccionEpisodio(D, p, ep, true);
      else { D.h2('Enfermedades recientes'); D.parrafo('Sin enfermedades registradas en los últimos 90 días.', { color: LIGHT.mut }); }
    }
    if (sel.includes('cond')) {
      D.h2('Condiciones, diagnósticos y alergias');
      D.tabla([['Condición', 2], ['Tipo', 1.2], ['Estado', .9], ['Desde', .9], ['Severidad / notas', 2]], recs.filter(r => r.tipo === 'condicion').map(r => [r.nombre, CLASE_K[r.clase] || '', r.estado || 'activa', r.desde ? fF(r.desde) : '', [r.severidad, r.notas].filter(Boolean).join(' · ')]));
    }
    if (sel.includes('cons')) {
      D.h2('Consultas y atenciones');
      D.tabla([['Fecha', .8], ['Tipo', .9], ['Profesional', 1.2], ['Motivo', 1.4], ['Diagnóstico', 1.4], ['Tratamiento / próxima', 1.6]], ordDesc(recs.filter(r => r.tipo === 'consulta')).map(r => [fF(r.fecha), CLASE_C[r.clase] || '', [r.medico, r.especialidad].filter(Boolean).join(' · '), r.motivo || '', r.diagnostico || '', [r.tratamiento, r.proxima && 'Próxima: ' + fF(r.proxima)].filter(Boolean).join(' · ')]));
    }
    if (sel.includes('lab')) {
      D.h2('Laboratorio');
      const labs = ordDesc(recs.filter(r => r.tipo === 'laboratorio'));
      const fuera = r => !isNaN(+r.valor) && ((r.min !== '' && r.min != null && +r.valor < +r.min) || (r.max !== '' && r.max != null && +r.valor > +r.max));
      D.tabla([['Fecha', .9], ['Prueba', 1.8], ['Resultado', 1.2], ['Referencia', 1.2], ['', .8]], labs.map(r => [fF(r.fecha), r.prueba, (r.valor || '') + ' ' + (r.unidad || ''), (r.min || '') + ' - ' + (r.max || ''), fuera(r) ? 'FUERA DE RANGO' : '']), { colorFila: (f, i) => i === 4 && f[4] ? LIGHT.urg : null });
      const g = {}; labs.filter(r => !isNaN(+r.valor)).forEach(r => (g[E.norm(r.prueba)] = g[E.norm(r.prueba)] || []).push(r));
      for (const k of Object.keys(g).filter(x => g[x].length >= 2)) {
        const rs = g[k], b = rs.find(r => r.min !== '' && r.min != null && r.max !== '' && r.max != null);
        const gi = await grafico(el => grafLinea(el, { titulo: rs[0].prueba, band: b ? [+b.min, +b.max] : null, series: [{ n: rs[0].prueba, c: 'var(--s1)', pts: rs.map(r => [E.parse(r.fecha).getTime(), +r.valor]) }] }), 760, 240);
        D.imagen(gi, rs[0].prueba + (rs[0].unidad ? ' (' + rs[0].unidad + ')' : ''), b ? 'Banda sombreada: rango de referencia ' + b.min + ' - ' + b.max + '.' : null);
      }
    }
    if (sel.includes('diario')) {
      const d = recs.filter(r => r.tipo === 'diario' && E.dias(r.fecha, E.hoyISO()) <= 30 && E.dias(r.fecha, E.hoyISO()) >= 0).sort((x, y) => x.fecha < y.fecha ? -1 : 1);
      D.h2('Registro diario (últimos 30 días)');
      if (!d.length) D.parrafo('Sin registros diarios en los últimos 30 días.', { color: LIGHT.mut });
      else {
        const s = R.SUENO.find(x => m >= x[0] && m <= x[1]);
        const gs = await grafico(el => grafLinea(el, { titulo: 'Horas de sueño', band: s ? [s[2], s[3]] : null, min0: true, series: [{ n: 'Sueño', c: 'var(--s1)', pts: d.filter(r => +r.sueno > 0).map(r => [E.parse(r.fecha).getTime(), +r.sueno]) }] }), 760, 260);
        D.imagen(gs, 'Horas de sueño en 24 h', s ? 'Banda sombreada: ' + s[2] + '-' + s[3] + ' h recomendadas para la edad (AASM).' : null);
        const hoy = E.parse(E.hoyISO()), dias = [];
        for (let i = 29; i >= 0; i--) { const f = new Date(hoy.getTime() - i * 864e5), iso = f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0'); const r = d.find(x => x.fecha === iso); dias.push({ l: f.getDate() + ' ' + MESES[f.getMonth()], v: r ? +r.crisis || 0 : 0 }); }
        const gk = await grafico(el => grafCol(el, { titulo: 'Crisis por día', d: dias, c: 'var(--s2)' }), 760, 240);
        D.imagen(gk, 'Crisis o desregulaciones por día');
        const num = k => d.map(r => +r[k]).filter(x => !isNaN(x) && x !== 0 || false);
        const prom = k => { const x = d.map(r => r[k]).filter(v => v !== '' && v != null && !isNaN(+v)).map(Number); return x.length ? fN(x.reduce((a, b) => a + b, 0) / x.length, 1) : '—'; };
        D.kpis([['Días registrados', String(d.length)], ['Sueño promedio', prom('sueno') + ' h'], ['Crisis totales', String(d.reduce((a, r) => a + (+r.crisis || 0), 0))], ['Días sin deposición', String(d.filter(r => r.deposicion === 'no').length)]]);
        const notas = d.filter(r => r.notas || r.animo || r.alimentacion).slice(-15);
        if (notas.length) D.tabla([['Fecha', .8], ['Ánimo', 1], ['Alimentación', 1.4], ['Notas', 3]], notas.map(r => [fF(r.fecha), r.animo || '', r.alimentacion || '', r.notas || '']));
        void num;
      }
    }
    if (sel.includes('ter') && window.TERA) {
      const X = window.TERA, ts = X.terapias(p.id), os = X.observaciones(p.id), ev = X.evaluaciones(p.id), ss = X.sesiones(p.id), cond = X.condiciones(p);
      D.h2('Terapias y conducta', cond.length ? 'Condición: ' + cond.join(' · ') : null);
      D.h3('Terapias');
      D.tabla([['Terapia', 1.4], ['Terapeuta / centro', 1.4], ['Frecuencia', .8], ['Periodo', 1.2], ['Sesiones', .7], ['Asistencia', .7], ['Objetivos logrados', .9]], ts.map(t => { const s2 = X.sesiones(p.id, t.id), a2 = X.asistencia(s2), ob = t.objetivos || []; return [(X.DISC[t.disciplina] || t.disciplina) + (t.estado && t.estado !== 'activa' ? ' (' + t.estado + ')' : ''), [t.terapeuta, t.centro].filter(Boolean).join(' · '), t.frecuencia ? t.frecuencia + '/semana' + (t.duracion ? ', ' + t.duracion + ' min' : '') : '', fF(t.inicio) + (t.fin ? ' - ' + fF(t.fin) : ' - actual'), String(s2.filter(x => x.asistencia === 'asistio').length), a2 == null ? '—' : a2 + '%', ob.length ? ob.filter(o => o.e === 'logrado').length + ' de ' + ob.length : '—']; }), { vacio: 'Sin terapias registradas.' });
      const conObj = ts.filter(t => (t.objetivos || []).length);
      if (conObj.length) { D.h3('Objetivos terapéuticos'); D.tabla([['Terapia', 1.2], ['Objetivo', 3], ['Estado', .9]], conObj.flatMap(t => t.objetivos.map(o => [X.DISC[t.disciplina] || t.disciplina, o.t, X.OBJ[o.e || 'pendiente'][0] + (o.e === 'logrado' && o.f ? ' (' + fF(o.f) + ')' : '')])), { colorFila: (f, i) => i === 2 && /^Logrado/.test(f[2]) ? LIGHT.ok : null }); }
      if (ev.length) {
        D.h3('Evaluación de habilidades (1 no lo hace · 5 lo domina)');
        const u = ev[ev.length - 1], a2 = ev.length > 1 ? ev[ev.length - 2] : null, pri = ev[0];
        D.tabla([['Área', 2], ['Primera (' + fF(pri.fecha) + ')', 1.2], ...(a2 ? [['Anterior (' + fF(a2.fecha) + ')', 1.2]] : []), ['Última (' + fF(u.fecha) + ')', 1.2], ['Cambio', .9]], X.areasCon(ev).map(k => { const n = e => +((e.niveles || {})[k]) || 0, nu = n(u), na = a2 ? n(a2) : 0, np = n(pri), d = a2 && nu && na ? nu - na : null; return [X.AREAS[k], np ? np + ' · ' + X.NIVEL[np] : '—', ...(a2 ? [na ? na + ' · ' + X.NIVEL[na] : '—'] : []), nu ? nu + ' · ' + X.NIVEL[nu] : '—', d == null ? '' : d > 0 ? 'MEJORÓ' : d < 0 ? 'RETROCEDIÓ' : 'Igual']; }), { colorFila: (f, i) => i === f.length - 1 ? (f[i] === 'MEJORÓ' ? LIGHT.ok : f[i] === 'RETROCEDIÓ' ? LIGHT.urg : null) : null });
        if (ev.length > 1) { const g = await grafico(el => X.grafEval(el, ev), 760, 300); D.espacio(95); D.h3('Evolución de las habilidades'); D.leyenda(X.areasCon(ev).map((k, i) => [X.COL[i % X.COL.length], X.AREAS[k]])); D.imagen(g); }
      }
      if (os.length) {
        D.h3('Avances y retrocesos por mes');
        D.leyenda([[LIGHT.ok, 'Avances y logros'], [LIGHT.urg, 'Retrocesos'], [LIGHT.att, 'Preocupaciones']]);
        D.imagen(await grafico(el => X.grafMes(el, os), 760, 220));
        D.h3('Bitácora de observaciones (últimos 6 meses)');
        const COLT = { avance: LIGHT.ok, logro: LIGHT.ok, retroceso: LIGHT.urg, preocupacion: LIGHT.att, nuevo: LIGHT.inf };
        D.tabla([['Fecha', .8], ['Tipo', .9], ['Área', 1.2], ['Qué pasó', 3], ['Contexto / desencadenante / qué ayudó', 2]], os.filter(o => E.dias(o.fecha, E.hoyISO()) <= 183).map(o => [fF(o.fecha), X.TIPO_O[o.clase][0], X.AREAS[o.area] || o.area || '', o.texto, [o.contexto, o.quien && 'por ' + o.quien, o.desencadenante && 'Antes: ' + o.desencadenante, o.ayudo && 'Ayudó: ' + o.ayudo].filter(Boolean).join(' · ')]), { tam: 7.8, colorFila: (f, i) => i === 1 ? COLT[Object.keys(X.TIPO_O).find(k => X.TIPO_O[k][0] === f[1])] : null });
      }
      if (ss.length) {
        D.h3('Sesiones de terapia (más recientes)');
        D.tabla([['Fecha', .8], ['Terapia', 1.1], ['Asistencia', .8], ['Qué se trabajó', 1.8], ['Logros', 1.6], ['Dificultades', 1.5], ['Para casa', 1.3]], ss.slice(0, 40).map(s2 => [fF(s2.fecha), X.DISC[s2.disciplina] || '', X.ASIS[s2.asistencia || 'asistio'][0] + (+s2.conducta && (s2.asistencia || 'asistio') === 'asistio' ? ' · conducta ' + X.CONDUCTA[+s2.conducta].toLowerCase() : ''), s2.actividades || '', s2.logros || '', s2.dificultades || '', s2.casa || '']), { tam: 7.5 });
      }
    }
    if (sel.includes('des')) {
      D.h2('Desarrollo', 'Hitos CDC "Aprenda los signos. Reaccione pronto" (2022). Tamizaje AAP a los 9, 18 y 30 meses; M-CHAT-R/F a los 18 y 24 meses.');
      const h = p.hitos || {}, filas = [];
      R.HITOS.filter(([e]) => e <= m && e > m - 24).forEach(([e, l]) => l.forEach((x, i) => filas.push([E.edadTexto(e), x, h[e + '-' + i] ? 'Lo hace' : 'No marcado'])));
      if (filas.length) D.tabla([['Edad', .8], ['Hito', 4], ['Estado', 1]], filas, { colorFila: (f, i) => i === 2 && f[2] === 'No marcado' ? LIGHT.att : null });
      if (p.mchat) D.parrafo('M-CHAT: ' + p.mchat);
      if (t.dx) {
        D.h3('Trastorno del espectro autista (TEA)');
        D.tabla([['Aspecto', 1], ['Detalle', 3]], [['Nivel de apoyo', t.nivel || '—'], ['Diagnóstico', t.fechaDx ? fF(t.fechaDx) : '—'], ['Comunicación', t.comunicacion || '—'], ['Terapias', t.terapias || '—'], ['Perfil sensorial', t.sensorial || '—'], ['Desencadenantes', t.desencadenantes || '—'], ['Estrategias de calma', t.estrategias || '—'], ['Alimentación selectiva', t.selectiva ? 'Sí' : 'No'], ['Estudio genético', t.genetica ? 'Realizado' : 'Pendiente']].filter(f => f[1] !== '—'));
        if (R.TEA && R.TEA.vigilar) { D.h3('Aspectos que conviene vigilar (guías NICE, AAP)'); (Array.isArray(R.TEA.vigilar) ? R.TEA.vigilar : []).forEach(x => D.parrafo('·  ' + (Array.isArray(x) ? x.join(': ') : (x.t ? x.t + (x.d ? ': ' + x.d : '') : x)), { tam: 8.5, sangria: 3 })); }
      }
    }
    if (sel.includes('docs')) {
      D.h2('Documentos archivados');
      D.tabla([['Fecha', .9], ['Documento', 1.8], ['Categoría', 1], ['Resumen', 3.2]], ordDesc(recs.filter(r => r.tipo === 'documento')).map(r => [fF(r.fecha), r.titulo, r.categoria || '', r.ia || r.notas || '']));
    }
    if (sel.includes('ia')) {
      const inf = ST.informes.find(x => x.id === p.id);
      D.h2('Revisión del asesor IA', inf ? 'Generada el ' + new Date(inf.t).toLocaleString('es') + '. Orientación de apoyo; requiere validación profesional.' : null);
      if (inf) D.markdown(inf.texto); else D.parrafo('Todavía no se ha generado una revisión con el asesor IA.', { color: LIGHT.mut });
    }
    return D.cerrar();
  }

  /* ---------- Interfaz ---------- */
  const nombreArchivo = (p, tipo) => 'informe-' + tipo + '-' + E.norm(p.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + E.hoyISO() + '.pdf';
  const TIT = { completo: 'Historia clínica completa', graficos: 'Gráficos de seguimiento', consulta: 'Informe para consulta médica', tea: 'Informe de neurodesarrollo y TEA', especialista: 'Informe para el especialista', personal: 'Informe clínico' };
  window.formPDF = function (p, preset = 'completo') {
    const marcado = new Set(PRESETS[preset] || PRESETS.completo);
    abrirModal(`<header><h2>Exportar informe en PDF</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
    <p class="note">Informe de ${esc(p.nombre)} con gráficos y tablas, listo para imprimir o enviar al pediatra, neurólogo o terapeuta.</p>
    <div class="seg" style="margin:10px 0 12px;flex-wrap:wrap" id="pdfPre">${[['completo', 'Completo'], ['consulta', 'Para consulta'], ['especialista', 'Para especialista y terapeutas'], ['graficos', 'Solo gráficos'], ...(p.tea && p.tea.dx ? [['tea', 'Neurodesarrollo y TEA']] : [])].map(([k, l]) => `<button type="button" class="${k === preset ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
    <div class="grid g2e" id="pdfSec">${SECC.map(([k, l]) => `<label class="hito"><input type="checkbox" value="${k}" ${marcado.has(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
    <div id="pdfEst" class="note" style="margin-top:10px"></div>
    <footer><button class="btn" data-a="cerrar">Cancelar</button><button class="btn p" id="pdfGo">${ic('down', 16)} Generar PDF</button></footer>`);
    let actual = preset;
    $('#pdfPre').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; actual = b.dataset.p; const s = new Set(PRESETS[actual]); $('#pdfPre').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('#pdfSec').querySelectorAll('input').forEach(i => i.checked = s.has(i.value)); };
    $('#pdfSec').onchange = () => { actual = 'personal'; $('#pdfPre').querySelectorAll('button').forEach(x => x.classList.remove('on')); };
    $('#pdfGo').onclick = async () => {
      const sel = [...$('#pdfSec').querySelectorAll('input:checked')].map(i => i.value);
      if (!sel.length) { toast('Elija al menos una sección.'); return; }
      const go = $('#pdfGo'); go.disabled = true; $('#pdfEst').innerHTML = '<span class="spin" style="width:14px;height:14px;display:inline-block;vertical-align:-2px"></span> Generando gráficos y tablas…';
      try {
        const blob = await construir(p, sel, TIT[actual] || TIT.personal), fn = nombreArchivo(p, actual);
        const file = typeof File === 'function' ? new File([blob], fn, { type: 'application/pdf' }) : null;
        const compartir = file && navigator.canShare && navigator.canShare({ files: [file] });
        const url = URL.createObjectURL(blob);
        $('#pdfEst').innerHTML = `<b>Informe listo</b> · ${fN(blob.size / 1024, 0)} KB`;
        go.outerHTML = `${compartir ? `<button class="btn" id="pdfSh">${ic('send', 16)} Compartir</button>` : ''}<a class="btn" href="${url}" target="_blank" rel="noopener">${ic('eye', 16)} Ver</a><button class="btn p" id="pdfDl">${ic('down', 16)} Descargar</button>`;
        $('#pdfDl').onclick = async () => { try { if (ST.dl) await ST.dl.save({ filename: fn, data: blob, mimeType: 'application/pdf' }); else { const l = document.createElement('a'); l.href = url; l.download = fn; l.click(); } toast('PDF descargado.'); } catch (er) { if (er.code !== 'declined') toast('No se pudo descargar.'); } };
        const sh = $('#pdfSh'); if (sh) sh.onclick = () => navigator.share({ files: [file], title: TIT[actual] || 'Informe', text: 'Informe de ' + p.nombre }).catch(() => { });
      } catch (e) { console.error(e); $('#pdfEst').textContent = 'No se pudo generar el PDF: ' + (e.message || e); go.disabled = false; }
    };
  };
  /* ---------- Enfermedades: síntomas y tomas ---------- */
  async function seccionEpisodio(D, p, ep, compacto) {
    const TR = window.TRAT; if (!TR) return;
    const ss = TR.sintomasDe(p.id, ep.id), ev = TR.evolucion(ss), ms = TR.medsDe(p.id, ep.id);
    const dias = E.dias(ep.inicio, ep.fin || E.hoyISO()) + 1;
    D.h2((compacto ? 'Enfermedad: ' : '') + ep.titulo, (ep.estado === 'resuelto' ? 'Del ' + fF(ep.inicio) + ' al ' + fF(ep.fin) + ' (' + dias + ' días)' : 'En curso desde ' + fF(ep.inicio) + ' · día ' + dias) + (ep.diagnostico ? ' · Diagnóstico: ' + ep.diagnostico : '') + (ep.medico ? ' · ' + ep.medico : ''));
    if (ep.notas) D.parrafo(ep.notas, { tam: 9 });
    const ESTC = { Resuelto: LIGHT.ok, Mejorando: LIGHT.inf, Persistente: LIGHT.att, Empeorando: LIGHT.urg };
    D.h3('Estado actual de los síntomas');
    if (ev.length) {
      D.tabla([['Síntoma', 1.6], ['Al inicio', 1.3], ['Máximo', .9], ['Último registro', 1.4], ['Evolución', 1]], ev.map(x => [x.n, TR.INT[x.prim.v] + ' (' + TR.fDT(x.prim.h) + ')', TR.INT[x.max], TR.INT[x.ult.v] + ' (' + TR.fDT(x.ult.h) + ')', x.est.toUpperCase()]), { colorFila: (f, i) => i === 4 ? ESTC[f[4].charAt(0) + f[4].slice(1).toLowerCase()] : null });
      const pers = ev.filter(x => x.ult.v > 0), res = ev.filter(x => x.ult.v === 0);
      D.parrafo('Persisten: ' + (pers.map(x => x.n + ' (' + TR.INT[x.ult.v].toLowerCase() + ')').join(', ') || 'ninguno') + '.   Desaparecieron: ' + (res.map(x => x.n).join(', ') || 'ninguno') + '.', { negrita: true, tam: 9 });
      const g = await grafico(el => TR.grafSint(el, p, ep), 760, 260);
      D.espacio(80); D.h3('Evolución de la intensidad de los síntomas'); D.leyenda(ev.filter(x => x.max > 0).slice(0, 8).map((x, i) => [TR.COL[i % TR.COL.length], x.n]));
      D.imagen(g, null, 'Escala: 0 sin síntoma · 1 leve · 2 moderado · 3 intenso.');
    } else D.parrafo('Sin síntomas registrados.', { color: LIGHT.mut });
    const temps = ss.filter(x => x.temp && !isNaN(+x.temp)).map(x => [TR.pDT(x.hora).getTime(), +x.temp]);
    if (temps.length >= 2) { const gt = await grafico(el => grafLinea(el, { titulo: 'Temperatura', band: [36, 37.9], series: [{ n: 'Temperatura', c: 'var(--s2)', pts: temps }] }), 760, 220); D.imagen(gt, 'Temperatura (°C)', 'Banda sombreada: 36,0 - 37,9 °C.'); }
    if (ss.length && !compacto) {
      D.h3('Bitácora de síntomas');
      D.tabla([['Fecha y hora', 1.2], ['Temp.', .6], ['Síntomas', 2.6], ['General', .7], ['Observaciones', 2]], ss.map(x => [TR.fDT(x.hora), x.temp ? fN(x.temp, 1) + ' °C' : '', Object.entries(x.lista || {}).filter(([, v]) => +v > 0).map(([k, v]) => (k === 'otro' ? x.otro || 'Otro' : TR.SN[k]) + ': ' + TR.INT[v].toLowerCase()).join(', ') || 'Sin síntomas', { mejor: 'Mejor', igual: 'Igual', peor: 'Peor' }[x.evol] || '', x.notas || '']), { colorFila: (f, i) => i === 1 && parseFloat(String(f[1]).replace(',', '.')) >= 38 ? LIGHT.urg : null });
    }
    D.h3('Medicación administrada');
    if (!ms.length) D.parrafo('Sin medicamentos registrados para esta enfermedad.', { color: LIGHT.mut });
    for (const r of ms) {
      const st = TR.estado(p, r), ih = TR.intervalo(r);
      D.parrafo(r.nombre + ' · ' + [`${r.dosis || ''} ${r.unidad || ''}`.trim(), ih ? 'cada ' + fN(ih, 1) + ' h' : '', r.dias ? 'por ' + r.dias + ' días' : '', r.via, r.prescriptor ? 'indicado por ' + r.prescriptor : ''].filter(Boolean).join(' · '), { negrita: true, tam: 9.5 });
      if (st.pl) {
        const omit = st.tomas.filter(t => t.estado === 'omitida' || t.estado === 'rechazo').length;
        D.kpis([['Dosis dadas', st.dadasProg + ' / ' + st.pl.n], ['Cumplimiento', st.adh + '%', 'de las dosis ya vencidas', st.adh < 80 ? LIGHT.att : LIGHT.ok], ['Omitidas o rechazadas', String(omit + st.atr.length), st.atr.length ? st.atr.length + ' sin registrar' : '', omit + st.atr.length ? LIGHT.att : LIGHT.ink], ['Días restantes', st.terminado ? 'Terminado' : String(st.diasRest), 'Última dosis: ' + TR.fDT(st.pl.slots[st.pl.slots.length - 1])]]);
      }
      const ahora = new Date();
      const filas = st.pl ? st.filas.filter(f => f.t || f.d <= ahora).map(f => [TR.fDT(f.d), f.t ? TR.fDT(f.t.hora) : '', f.t ? TR.EST_T[f.t.estado][0] : 'NO REGISTRADA', f.t ? f.t.dosis || '' : '', f.t ? f.t.notas || '' : '']) : [];
      st.tomas.filter(t => !t.prog || !st.pl).forEach(t => filas.push(['Fuera de horario', TR.fDT(t.hora), TR.EST_T[t.estado][0], t.dosis || '', t.notas || '']));
      if (filas.length) D.tabla([['Programada', 1.1], ['Administrada', 1.1], ['Resultado', .9], ['Dosis', .8], ['Observación', 2.4]], filas, { tam: 7.8, colorFila: (f, i) => i === 2 && /NO REGISTRADA|Omitida|Rechaz|vomit/i.test(f[2]) ? LIGHT.att : null });
      else D.parrafo('Todavía no hay tomas registradas.', { color: LIGHT.mut, tam: 8.5 });
    }
  }
  async function construirEpisodio(p, ep) {
    await cargar();
    const D = new Doc(p, 'Informe de enfermedad'), recs = recsDe(p.id), ms = E.mediciones(p, recs), uP = E.ultimo(ms, 'peso');
    D.h1(p.nombre, 'Informe de enfermedad para el médico · ' + fF(E.hoyISO()));
    D.tabla([['Fecha de nacimiento', 1], ['Edad', 1], ['Peso', 1], ['Grupo sanguíneo', .8], ['Pediatra', 1.4]], [[fF(p.nacimiento), E.edadTexto(E.edadMeses(p.nacimiento)), uP ? fN(uP.r.peso, 2) + ' kg (' + fF(uP.fecha) + ')' : '—', p.sangre || '—', [p.pediatra, p.telPediatra].filter(Boolean).join(' · ') || '—']]);
    const al = recs.filter(r => r.tipo === 'condicion' && r.clase === 'alergia' && r.estado !== 'resuelta');
    D.parrafo('ALERGIAS: ' + (al.map(r => r.nombre).join(', ') || 'ninguna conocida'), { negrita: true, color: al.length ? LIGHT.urg : LIGHT.ink });
    const cron = recs.filter(r => r.tipo === 'condicion' && r.clase !== 'alergia' && r.estado !== 'resuelta').map(r => r.nombre), otros = recs.filter(r => E.activo(r) && r.episodio !== ep.id).map(r => r.nombre);
    if (cron.length || otros.length) D.parrafo((cron.length ? 'Condiciones: ' + cron.join(', ') + '.  ' : '') + (otros.length ? 'Otra medicación habitual: ' + otros.join(', ') + '.' : ''), { tam: 9 });
    if (p.tea && p.tea.dx) D.parrafo(['TEA' + (p.tea.nivel ? ' nivel ' + p.tea.nivel : ''), p.tea.comunicacion && 'Comunicación: ' + p.tea.comunicacion, p.tea.sensorial && 'Sensibilidades: ' + p.tea.sensorial, p.tea.estrategias && 'Cómo calmarla: ' + p.tea.estrategias].filter(Boolean).join('. ') + '.', { tam: 9 });
    await seccionEpisodio(D, p, ep, false);
    return D.cerrar();
  }
  async function entregar(gen, fn, titulo, p, est, go) {
    est.innerHTML = '<span class="spin" style="width:14px;height:14px;display:inline-block;vertical-align:-2px"></span> Generando informe…';
    const blob = await gen();
    const file = typeof File === 'function' ? new File([blob], fn, { type: 'application/pdf' }) : null;
    const compartir = file && navigator.canShare && navigator.canShare({ files: [file] }), url = URL.createObjectURL(blob);
    est.innerHTML = `<b>Informe listo</b> · ${fN(blob.size / 1024, 0)} KB`;
    go.outerHTML = `${compartir ? `<button class="btn" id="pdfSh">${ic('send', 16)} Compartir</button>` : ''}<a class="btn" href="${url}" target="_blank" rel="noopener">${ic('eye', 16)} Ver</a><button class="btn p" id="pdfDl">${ic('down', 16)} Descargar</button>`;
    $('#pdfDl').onclick = async () => { try { if (ST.dl) await ST.dl.save({ filename: fn, data: blob, mimeType: 'application/pdf' }); else { const l = document.createElement('a'); l.href = url; l.download = fn; l.click(); } toast('PDF descargado.'); } catch (er) { if (er.code !== 'declined') toast('No se pudo descargar.'); } };
    const sh = $('#pdfSh'); if (sh) sh.onclick = () => navigator.share({ files: [file], title: titulo, text: titulo + ' · ' + p.nombre }).catch(() => { });
  }
  function episodio(p, ep) {
    abrirModal(`<header><h2>Informe de «${esc(ep.titulo)}»</h2><button class="ib" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header><p>Incluye la evolución de los síntomas (cuáles persisten y cuáles desaparecieron), la temperatura, y cada dosis administrada con su hora y observaciones.</p><div id="pdfEst" class="note" style="margin-top:10px"></div><footer><button class="btn" data-a="cerrar">Cerrar</button><button class="btn p" id="pdfGo">${ic('down', 16)} Generar PDF</button></footer>`);
    $('#pdfGo').onclick = () => { const go = $('#pdfGo'); go.disabled = true; entregar(() => construirEpisodio(p, ep), 'enfermedad-' + E.norm(p.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + E.norm(ep.titulo).replace(/[^a-z0-9]+/g, '-').slice(0, 30) + '-' + E.hoyISO() + '.pdf', 'Informe de enfermedad', p, $('#pdfEst'), go).catch(e => { console.error(e); $('#pdfEst').textContent = 'No se pudo generar: ' + (e.message || e); go.disabled = false; }); };
  }
  window.SALUD_PDF = { construir, grafico, episodio, construirEpisodio };
};
