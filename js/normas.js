/* Módulo «Normas nuevas»: incorpora cualquier norma (PDF, PDF escaneado con OCR, DOCX o texto pegado)
   con revisión previa, metadatos y versiones. Al publicarla queda en data/normas/ y aparece sola en el
   buscador, el lector con enlaces por artículo, compartir, la consulta legal y el conector de Claude. */
(function () {
  'use strict';
  const N = window.NCP;
  if (!N || !window.NormasNucleo) return;
  const { E, esc, aviso, icono } = N;
  const NN = window.NormasNucleo;
  const vista = () => document.getElementById('vista');

  // Estado del asistente de incorporación (se pierde si se recarga la página).
  let S = null;
  const nuevoEstado = () => ({ meta: { sigla: '', titulo: '', tipo: 'reglamento', emisor: '', registroOficial: '', ultimaReforma: '', estado: 'vigente', fuente: '' }, articulos: [], modo: '', avisos: [], fuente: '', anterior: null, local: null, abiertos: new Set() });

  const esAdmin = () => !!(E.acceso && E.acceso.admin);
  const conPortero = () => !/github\.io$/.test(location.hostname) && location.protocol !== 'file:';
  async function leerJSON(ruta) { const r = await fetch(ruta, { cache: 'no-cache' }); if (!r.ok) throw new Error(ruta + ': ' + r.status); return r.json(); }
  const fechaCorta = f => f ? N.fechaCorta(f.slice(0, 10)) : '';

  // ------------------------------------------------------------ lista de normas incorporadas
  function locales() {
    const ids = new Set((E.normasRegistro || []).map(n => n.id));
    return [...E.docs.values()].filter(d => d.origen === 'importado' && d.tipo !== 'pge' && !/^pge-/.test(d.id) && !(E.fuentes.favoritos || []).some(f => f.id === d.id && f.modo === 'importar') && !ids.has(d.id));
  }

  function vistaLista() {
    const reg = E.normasRegistro || [];
    const loc = locales();
    vista().innerHTML = `
      <div class="encabezado"><div><h1>Normas nuevas</h1>
        <p>Incorpora cualquier norma (ley, reglamento, resolución, acuerdo, norma técnica) desde un PDF, un PDF escaneado, un Word o texto pegado. La app separa artículos, disposiciones y capítulos; tú revisas y publicas. Queda en el buscador, el lector con enlaces por artículo, compartir, la consulta legal y el conector de Claude, en todos tus equipos.</p></div>
        <a class="btn primario" href="#/normas/nueva">${icono.subir} Agregar norma</a></div>
      ${loc.length ? `<div class="alerta-caja"><b>${loc.length === 1 ? 'Una norma importada solo en este equipo' : loc.length + ' normas importadas solo en este equipo'}</b> (no las ven tus otros equipos ni Claude). Incorpóralas para que queden en la normativa compartida:
        <div class="tarjeta lista" style="margin-top:10px">${loc.map(d => `<div class="fila"><div class="grow"><div class="t">${esc(d.titulo)}</div><div class="s">${(d.articulos || []).length} unidades · importado el ${esc(fechaCorta(d.importado || ''))}</div></div><a class="btn peq primario" href="#/normas/nueva?local=${encodeURIComponent(d.id)}">Incorporar</a></div>`).join('')}</div></div>` : ''}
      <h2 class="seccion">Normas incorporadas <span class="cuenta">${reg.length}</span></h2>
      ${reg.length ? `<div class="tarjeta lista">${reg.map(n => `<div class="fila"><span class="sigla-mini">${esc(n.sigla)}</span><div class="grow">
          <a class="t" href="#/doc/${esc(n.id)}" style="text-decoration:none">${esc(n.titulo)}</a>
          <div class="s">${esc(NN.TIPO_TEXTO[n.tipo] || n.tipo || '')}${n.registroOficial ? ' · ' + esc(n.registroOficial) : ''} · ${n.articulos} unidades${n.ultimaReforma ? ' · última reforma ' + esc(fechaCorta(n.ultimaReforma)) : ''}${(n.versiones || []).length ? ' · ' + n.versiones.length + ' versión(es) anterior(es)' : ''}</div></div>
          <span class="etiqueta ${n.estado === 'derogada' ? 'alerta' : 'ok'}">${n.estado === 'derogada' ? '▲ Derogada' : '● Vigente'}</span>
          ${esAdmin() || !conPortero() ? `<a class="btn peq" href="#/normas/nueva?version=${encodeURIComponent(n.id)}">Versión nueva</a>` : ''}</div>`).join('')}</div>`
        : '<div class="tarjeta vacio">Todavía no incorporaste normas con este módulo.</div>'}
      <p style="color:var(--texto-2);font-size:14px;margin-top:14px">Cómo se publica: el administrador revisa la división y toca «Publicar». La norma se guarda en el repositorio (data/normas/) con el permiso de GitHub que ya conectaste; en unos minutos está en todos tus equipos y en el conector de Claude (listar_normas, buscar_normativa, leer_articulos y temas_relacionados).</p>`;
  }

  // ------------------------------------------------------------ paso 1: fuente
  async function vistaNueva(params) {
    S = nuevoEstado();
    const idVersion = params.get('version'), idLocal = params.get('local');
    if (idVersion) {
      const n = (E.normasRegistro || []).find(x => x.id === idVersion);
      if (n) {
        try { S.anterior = await leerJSON(n.archivo); } catch { S.anterior = E.docs.get(idVersion) || null; }
        Object.assign(S.meta, { id: n.id, sigla: n.sigla, titulo: n.titulo, tipo: n.tipo || 'otro', emisor: n.emisor || '', registroOficial: n.registroOficial || '', estado: n.estado || 'vigente', fuente: (S.anterior && S.anterior.fuente) || '' });
      }
    }
    if (idLocal && E.docs.get(idLocal)) {
      const d = E.docs.get(idLocal);
      S.local = d.id;
      Object.assign(S.meta, { titulo: d.titulo || '', ultimaReforma: d.version || '', fuente: d.fuente || '', sigla: d.sigla || '' });
      S.fuente = d.archivo || d.titulo;
      const paginas = d.paginas || [((d.articulos || []).map(a => (a.num && a.num !== 'Preámbulo' ? a.num + '.- ' : '') + (a.titulo ? a.titulo + '.- ' : '') + a.texto).join('\n')).split('\n')];
      return analizarYRevisar(paginas, d.paginas ? '' : 'Se volvió a dividir el texto que tenías importado.');
    }
    vista().innerHTML = `
      <div class="encabezado"><div><h1>${S.anterior ? 'Versión nueva de ' + esc(S.meta.sigla) : 'Agregar norma'}</h1>
        <p>${S.anterior ? `La versión actual (${S.anterior.articulos.length} unidades${S.anterior.version ? ', reforma ' + esc(fechaCorta(S.anterior.version)) : ''}) quedará guardada como histórica y verás qué artículos cambiaron.` : 'Paso 1 de 2: elige el archivo o pega el texto de la norma.'}</p></div>
        <a class="btn peq" href="#/normas">← Normas nuevas</a></div>
      <section class="tarjeta" style="padding:20px">
        <h2 style="margin:0 0 6px;font-size:18px">Archivo</h2>
        <p style="margin:0 0 10px;color:var(--texto-2);font-size:14px">PDF (con texto o escaneado: si es una imagen, la app lo lee con OCR en este equipo), Word (.docx) o texto (.txt).</p>
        <input type="file" id="nn-archivo" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain">
        <h2 style="margin:18px 0 6px;font-size:18px">O pega el texto</h2>
        <textarea id="nn-texto" rows="8" placeholder="Pega aquí el texto completo de la norma (desde el título hasta las disposiciones finales)…"></textarea>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="nn-paginas"> No tiene artículos (sentencia, oficio, informe): dividir por páginas</label>
        <div style="margin-top:12px"><button class="btn primario" data-nn="analizar">Analizar</button></div>
        <div id="nn-estado" style="margin-top:12px"></div>
      </section>`;
  }

  const pintarEstado = h => { const e = document.getElementById('nn-estado'); if (e) e.innerHTML = h; };
  const barra = (txt, p) => `<div>${esc(txt)}</div><div class="progreso"><div style="width:${Math.round(p * 100)}%"></div></div>`;

  async function leerArchivo(f) {
    const nombre = f.name || 'archivo';
    S.fuente = nombre;
    const buf = await f.arrayBuffer();
    if (/\.docx$/i.test(nombre) || f.type.includes('wordprocessingml')) return NN.lineasDeTexto(await NN.textoDeDOCX(buf));
    if (/\.txt$/i.test(nombre) || f.type === 'text/plain') return NN.lineasDeTexto(new TextDecoder().decode(buf));
    // PDF: primero el texto; si casi no tiene (escaneado), OCR.
    const datos = new Uint8Array(buf);
    const paginas = await window.Importador.leerPDF(datos.slice(), p => pintarEstado(barra('Leyendo el PDF…', p)));
    const letras = paginas.reduce((s, ls) => s + ls.join('').replace(/\s/g, '').length, 0);
    if (letras / Math.max(1, paginas.length) >= 200) return paginas;
    return ocrPDF(datos);
  }

  // OCR en el propio equipo (tesseract.js, español). Solo se descarga la primera vez que se usa.
  function cargarScript(src) {
    return new Promise((ok, mal) => {
      if (document.querySelector(`script[src="${src}"]`) && window.Tesseract) return ok();
      const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src)); document.head.appendChild(s);
    });
  }
  async function ocrPDF(datos) {
    pintarEstado(barra('El PDF es una imagen escaneada: preparando el lector OCR (solo la primera vez tarda un poco)…', 0));
    await cargarScript('vendor/tesseract/tesseract.min.js');
    const base = new URL('vendor/tesseract/', location.href).href;
    const w = await window.Tesseract.createWorker('spa', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false });
    try {
      const pdfjs = window.pdfjsLib;
      pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      const doc = await pdfjs.getDocument({ data: datos.slice(), isEvalSupported: false }).promise;
      const paginas = [];
      for (let p = 1; p <= doc.numPages; p++) {
        pintarEstado(barra(`Leyendo con OCR: página ${p} de ${doc.numPages}…`, (p - 1) / doc.numPages));
        const pag = await doc.getPage(p);
        const vp = pag.getViewport({ scale: 2.2 });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const { data } = await w.recognize(c);
        paginas.push(data.text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
        pag.cleanup();
      }
      await doc.destroy();
      S.ocr = true;
      return paginas;
    } finally { await w.terminate(); }
  }

  async function analizar() {
    const f = document.getElementById('nn-archivo').files[0];
    const texto = document.getElementById('nn-texto').value;
    S.porPaginas = document.getElementById('nn-paginas').checked;
    try {
      let paginas;
      if (f) paginas = await leerArchivo(f);
      else if (texto.trim().length > 30) { S.fuente = 'Texto pegado'; paginas = NN.lineasDeTexto(texto); }
      else { aviso('Elige un archivo o pega el texto de la norma.'); return; }
      if (!S.meta.ultimaReforma) S.meta.ultimaReforma = window.Importador.detectarReforma(paginas).fecha || '';
      if (!S.meta.titulo) S.meta.titulo = adivinarTitulo(paginas);
      analizarYRevisar(paginas, S.ocr ? 'Texto obtenido con OCR: revisa especialmente cifras, números de artículo y tildes.' : '');
    } catch (e) { console.error(e); pintarEstado(`<div class="alerta-caja">No se pudo leer: ${esc(e.message)}</div>`); }
  }

  function adivinarTitulo(paginas) {
    const ls = (paginas[0] || []).slice(0, 12);
    const t = ls.find(l => /^(LEY|REGLAMENTO|C[ÓO]DIGO|RESOLUCI[ÓO]N|ACUERDO|DECRETO|NORMA|ORDENANZA)\b/i.test(l) && l.length < 200);
    return t ? (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t) : '';
  }

  function analizarYRevisar(paginas, nota) {
    const r = NN.analizar(paginas, { porPaginas: S.porPaginas });
    S.articulos = r.articulos; S.modo = r.modo; S.avisos = r.avisos; S.nota = nota || '';
    if (!S.meta.tipo || S.meta.tipo === 'reglamento') S.meta.tipo = adivinarTipo(S.meta.titulo) || S.meta.tipo;
    vistaRevision();
  }
  function adivinarTipo(t) {
    const x = (t || '').toLowerCase();
    return /^reglamento/.test(x) ? 'reglamento' : /^ley/.test(x) ? 'ley' : /^c[oó]digo/.test(x) ? 'codigo' : /^resoluci/.test(x) ? 'resolucion' : /^acuerdo/.test(x) ? 'acuerdo' : /^decreto/.test(x) ? 'decreto' : /^norma/.test(x) ? 'norma tecnica' : /^ordenanza/.test(x) ? 'ordenanza' : '';
  }

  // ------------------------------------------------------------ paso 2: metadatos y revisión
  function filaArticulo(a, i) {
    const abierto = S.abiertos.has(i);
    const aviso_ = S.avisos.filter(v => v.i === i);
    return `<div class="nn-art${aviso_.length ? ' nn-con-aviso' : ''}" id="nn-a-${i}" data-i="${i}">
      <div class="nn-cab">
        <input class="nn-num" value="${esc(a.num)}" data-campo="num" aria-label="Número">
        <input class="nn-tit" value="${esc(a.titulo)}" data-campo="titulo" placeholder="Título del artículo (opcional)" aria-label="Título">
        <span class="nn-acc">
          <button class="btn peq" data-nn="abrir" title="Ver y editar el texto">${abierto ? 'Cerrar' : 'Editar texto'}</button>
          ${i < S.articulos.length - 1 ? '<button class="btn peq" data-nn="unir" title="Unir con el siguiente (corte mal hecho)">Unir ↓</button>' : ''}
          <button class="btn peq" data-nn="eliminar" title="Eliminar esta unidad">✕</button>
        </span>
      </div>
      ${a.grupo ? `<div class="nn-grupo">${esc([a.padre, a.capitulo, a.grupo].filter(Boolean).filter((x, k, l) => l.indexOf(x) === k).join(' › '))}</div>` : ''}
      ${aviso_.map(v => `<div class="nn-aviso">▲ ${esc(v.texto)}</div>`).join('')}
      ${abierto ? `<textarea class="nn-texto" data-campo="texto" rows="${Math.min(18, 3 + Math.ceil(a.texto.length / 90))}">${esc(a.texto)}</textarea>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="btn peq" data-nn="dividir">Dividir aquí</button><span style="font-size:13px;color:var(--texto-2)">Pon el cursor donde empieza el artículo que quedó pegado y toca «Dividir aquí».</span></div>`
        : `<div class="nn-prev">${esc(a.texto.slice(0, 260))}${a.texto.length > 260 ? '…' : ''}</div>`}
      ${a.notas && a.notas.length ? `<div class="nn-notas">${a.notas.length} nota(s) de reforma</div>` : ''}
    </div>`;
  }

  function resumenCambios() {
    if (!S.anterior) return '';
    const c = NN.comparar(S.anterior, { articulos: S.articulos, version: S.meta.ultimaReforma });
    const lista = (t, l) => l.length ? `<div style="margin-top:6px"><b>${t} (${l.length}):</b> ${l.slice(0, 60).map(esc).join(', ')}${l.length > 60 ? '…' : ''}</div>` : '';
    return `<div class="info-caja"><b>Cambios frente a la versión publicada${S.anterior.version ? ' (' + esc(fechaCorta(S.anterior.version)) + ')' : ''}:</b> ${c.modificados.length} modificados · ${c.agregados.length} nuevos · ${c.eliminados.length} eliminados · ${c.iguales} sin cambios.
      ${lista('Modificados', c.modificados)}${lista('Nuevos', c.agregados)}${lista('Eliminados', c.eliminados)}</div>`;
  }

  function vistaRevision() {
    const m = S.meta;
    S.avisos = NN.validar(S.articulos, S.modo);
    const cuenta = t => S.articulos.filter(a => t(a.num)).length;
    vista().innerHTML = `
      <div class="encabezado"><div><h1>Revisar antes de publicar</h1>
        <p>Paso 2 de 2. ${esc(S.fuente || '')}: se detectaron <b>${cuenta(n => n.startsWith('Art.'))} artículos</b>, <b>${cuenta(n => /^D[GTDRF] /.test(n))} disposiciones</b>${cuenta(n => n.startsWith('Pág.')) ? ', ' + cuenta(n => n.startsWith('Pág.')) + ' páginas' : ''}${cuenta(n => n === 'Preámbulo') ? ' y el preámbulo' : ''}. Corrige los cortes y la numeración marcados y completa los datos de la norma.</p></div>
        <a class="btn peq" href="#/normas">Cancelar</a></div>
      ${S.nota ? `<div class="info-caja">${esc(S.nota)}</div>` : ''}
      <section class="tarjeta" style="padding:18px;margin-bottom:16px">
        <h2 style="margin:0 0 10px;font-size:18px">Datos de la norma</h2>
        <div class="rejilla-2">
          <label class="campo">Sigla (para citar: «SIGLA Art. N»)<input id="nn-sigla" value="${esc(m.sigla)}" placeholder="Ej.: CC, R.E-SERCOP-2026-0008" ${S.anterior ? 'readonly' : ''}></label>
          <label class="campo">Tipo<select id="nn-tipo">${NN.TIPOS.map(t => `<option value="${t}" ${t === m.tipo ? 'selected' : ''}>${esc(NN.TIPO_TEXTO[t])}</option>`).join('')}</select></label>
        </div>
        <label class="campo">Título completo<input id="nn-titulo" value="${esc(m.titulo)}" placeholder="Ej.: Reglamento General a la Ley Orgánica de Empresas Públicas"></label>
        <div class="rejilla-2">
          <label class="campo">Emisor<input id="nn-emisor" value="${esc(m.emisor)}" placeholder="Ej.: Presidencia de la República · SERCOP"></label>
          <label class="campo">Registro Oficial<input id="nn-ro" value="${esc(m.registroOficial)}" placeholder="Ej.: Suplemento del R.O. 123, 5-mar-2024"></label>
          <label class="campo">Fecha de la última reforma<input id="nn-fecha" type="date" value="${esc(m.ultimaReforma)}"></label>
          <label class="campo">Estado<select id="nn-estado-norma"><option value="vigente" ${m.estado === 'vigente' ? 'selected' : ''}>Vigente</option><option value="derogada" ${m.estado === 'derogada' ? 'selected' : ''}>Derogada</option></select></label>
        </div>
        <label class="campo">Enlace a la fuente oficial (opcional)<input id="nn-fuente" type="url" value="${esc(m.fuente)}" placeholder="https://…"></label>
        ${S.meta.sigla ? `<p style="margin:6px 0 0;font-size:13px;color:var(--texto-2)">Enlace de cada artículo: <code>#/doc/${esc(m.id || NN.idNorma(m.sigla))}/art-N</code></p>` : ''}
      </section>
      ${resumenCambios()}
      ${S.avisos.length ? `<div class="alerta-caja"><b>${S.avisos.length} punto(s) para revisar</b> (toca para ir):<ul class="pasos">${S.avisos.slice(0, 40).map(v => `<li>${v.i !== undefined ? `<a href="javascript:void 0" data-nn="ir" data-i="${v.i}">${esc(S.articulos[v.i] ? S.articulos[v.i].num : '')}</a>: ` : ''}${esc(v.texto)}</li>`).join('')}</ul></div>` : '<div class="info-caja">✓ La numeración es correlativa y no hay números repetidos.</div>'}
      <h2 class="seccion">Unidades detectadas <span class="cuenta">${S.articulos.length}</span></h2>
      <div id="nn-lista">${S.articulos.map(filaArticulo).join('')}</div>
      <section class="tarjeta nn-barra" style="padding:18px;margin-top:16px">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <button class="btn primario" data-nn="publicar">${S.anterior ? 'Publicar versión nueva' : 'Publicar norma'}</button>
          <button class="btn peq" data-nn="descargar">Descargar archivo (.json)</button>
          <span style="font-size:13px;color:var(--texto-2)">${esAdmin() ? 'Se publica en todos tus equipos y en el conector de Claude.' : conPortero() ? 'Solo el administrador puede publicar; puedes descargar el archivo y enviárselo.' : 'En esta copia no hay portero: descarga el archivo y súbelo con el script (ver README).'}</span>
        </div>
        <div id="nn-pub"></div>
      </section>`;
  }

  function leerMeta() {
    const v = id => (document.getElementById(id) || {}).value || '';
    Object.assign(S.meta, { sigla: v('nn-sigla').trim(), tipo: v('nn-tipo'), titulo: v('nn-titulo').trim(), emisor: v('nn-emisor').trim(), registroOficial: v('nn-ro').trim(), ultimaReforma: v('nn-fecha'), estado: v('nn-estado-norma') || 'vigente', fuente: v('nn-fuente').trim() });
  }
  function repintar(i) {
    const y = window.scrollY;
    leerMeta();
    vistaRevision();
    window.scrollTo(0, y);
    if (i !== undefined) { const el = document.getElementById('nn-a-' + i); if (el) el.classList.add('nn-resalte'); }
  }

  async function publicar(soloDescargar) {
    leerMeta();
    const errores = NN.validarMeta(S.meta);
    const igual = x => NN.idNorma(x || '') === NN.idNorma(S.meta.sigla);
    const choca = !S.anterior && (E.fuentes.favoritos || []).find(f => !f.norma && (igual(f.id) || igual(f.sigla)));
    if (choca) {
      // Caso típico: el reglamento de una ley importado con la sigla de la ley («LOSNCP» en vez de «RGLOSNCP»).
      const sug = S.meta.tipo === 'reglamento' && !/^R/i.test(S.meta.sigla) ? ` Para su reglamento usa, por ejemplo, «R${S.meta.sigla}».` : '';
      errores.push(`La sigla «${S.meta.sigla}» ya es de «${choca.titulo || choca.sigla}»: elige otra para que no se mezclen.${sug}`);
    }
    const caja = document.getElementById('nn-pub');
    if (errores.length) { caja.innerHTML = `<div class="alerta-caja" style="margin-top:10px">${errores.map(esc).join('<br>')}</div>`; return; }
    const repetidos = S.avisos.filter(v => v.tipo === 'repetido').length;
    if (!soloDescargar && repetidos && !confirm(`Hay ${repetidos} número(s) de artículo repetido(s). ¿Publicar igual? (cada uno tendrá su propio enlace, pero conviene corregirlos)`)) return;
    let indice = null;
    try { indice = await leerJSON('data/normas/indice.json'); } catch { indice = { normas: [] }; }
    const pq = NN.paquete(S.meta, S.articulos, indice, S.anterior);
    if (soloDescargar || !esAdmin() || !conPortero()) {
      const blob = new Blob([JSON.stringify({ paquete: pq.archivos }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `norma-${pq.id}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      caja.innerHTML = `<div class="info-caja" style="margin-top:10px">Archivo descargado: <b>norma-${esc(pq.id)}.json</b>. Para publicarlo sin el portero: <code>node scripts/normas_cli.js publicar norma-${esc(pq.id)}.json</code> en el repositorio (ver data/normas/README.md).</div>`;
      return;
    }
    caja.innerHTML = '<div style="margin-top:10px">Publicando…</div>';
    try {
      const r = await fetch('/_acceso/admin/normas/publicar', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ archivos: pq.archivos, mensaje: `${S.anterior ? 'Versión nueva' : 'Norma nueva'}: ${S.meta.sigla}` }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'el portero respondió ' + r.status);
      // Disponible de inmediato en este equipo.
      const doc = pq.doc;
      doc.origen = 'norma';
      E.docs.set(doc.id, doc);
      const reg = (E.normasRegistro || []).filter(n => n.id !== doc.id);
      reg.push(JSON.parse(pq.archivos.find(a => a.ruta.endsWith('indice.json')).contenido).normas.find(n => n.id === doc.id));
      E.normasRegistro = reg;
      if (!E.fuentes.favoritos.some(f => f.id === doc.id)) E.fuentes.favoritos.push({ id: doc.id, sigla: doc.sigla, titulo: doc.titulo, corto: doc.sigla, emisor: [doc.emisor, doc.registroOficial].filter(Boolean).join(' · '), modo: 'automatico', archivo: `data/normas/${doc.id}.json`, norma: true, estado: doc.estado });
      let borrado = '';
      if (S.local && confirm('La norma quedó publicada. ¿Quitar la copia que estaba solo en este equipo?')) {
        try { const d = E.docs.get(S.local); E.docs.delete(S.local); await borrarLocal(S.local); borrado = ' Se quitó la copia local' + (d ? ' «' + esc(d.titulo) + '»' : '') + '.'; } catch { }
      }
      caja.innerHTML = `<div class="info-caja" style="margin-top:10px"><b>Publicada.</b> ${esc(doc.sigla)} ya está en este equipo; en tus otros equipos y en el conector de Claude aparece en unos minutos.${borrado}${pq.cambios ? ` Cambios: ${pq.cambios.modificados.length} modificados, ${pq.cambios.agregados.length} nuevos, ${pq.cambios.eliminados.length} eliminados.` : ''}
        <div style="margin-top:8px"><a class="btn peq primario" href="#/doc/${esc(doc.id)}">Abrir ${esc(doc.sigla)}</a> <a class="btn peq" href="#/normas">Ver normas incorporadas</a></div></div>`;
      S = null;
    } catch (e) { caja.innerHTML = `<div class="alerta-caja" style="margin-top:10px">No se pudo publicar: ${esc(e.message)}</div>`; }
  }

  const borrarLocal = id => N.BD.borrar(id);

  // ------------------------------------------------------------ versiones históricas
  async function vistaHistorica(id, k) {
    const n = (E.normasRegistro || []).find(x => x.id === id);
    const v = n && (n.versiones || [])[+k];
    if (!v) { vista().innerHTML = '<div class="alerta-caja">No se encontró esa versión.</div>'; return; }
    vista().innerHTML = '<div class="vacio">Cargando versión histórica…</div>';
    try {
      const d = await leerJSON(v.archivo);
      const idH = `${id}--v${k}`;
      E.docs.set(idH, { ...d, id: idH, origen: 'norma', historica: true, titulo: `${d.titulo} (versión histórica${d.version ? ' · reforma ' + fechaCorta(d.version) : ''})`, sigla: d.sigla + ' (hist.)' });
      location.replace('#/doc/' + encodeURIComponent(idH));
    } catch (e) { vista().innerHTML = `<div class="alerta-caja">No se pudo leer la versión histórica: ${esc(e.message)}</div>`; }
  }

  // Caja que el lector muestra en las normas incorporadas: estado, cambios de la última versión e históricas.
  N.cajaNorma = function (d) {
    if (d.origen !== 'norma') return '';
    if (d.historica) {
      const idBase = d.id.replace(/--v\d+$/, '');
      return `<div class="alerta-caja"><b>Versión histórica.</b> No es el texto vigente. <a href="#/doc/${esc(idBase)}">Ir a la versión vigente</a></div>`;
    }
    const n = (E.normasRegistro || []).find(x => x.id === d.id) || {};
    const c = d.cambios;
    const enlace = num => { const a = (d.articulos || []).find(x => x.num === num); return a ? `<a class="chip ref" href="#/doc/${esc(d.id)}/${esc(a.id)}">${esc(num)}</a>` : `<span class="chip">${esc(num)}</span>`; };
    const partes = [];
    if (d.estado === 'derogada') partes.push('<div class="alerta-caja"><b>Norma derogada.</b> Se conserva para consulta histórica.</div>');
    if (c && (c.modificados.length || c.agregados.length || c.eliminados.length)) {
      partes.push(`<div class="info-caja"><b>Cambios en esta versión</b>${c.desde ? ' (frente a la de ' + esc(fechaCorta(c.desde)) + ')' : ''}: ${c.modificados.length} modificados · ${c.agregados.length} nuevos · ${c.eliminados.length} eliminados.
        ${c.modificados.length ? `<div class="chips" style="margin-top:8px">${c.modificados.slice(0, 40).map(enlace).join('')}</div>` : ''}
        ${c.agregados.length ? `<div style="margin-top:6px"><b>Nuevos:</b></div><div class="chips">${c.agregados.slice(0, 40).map(enlace).join('')}</div>` : ''}
        ${c.eliminados.length ? `<div style="margin-top:6px"><b>Eliminados:</b> ${c.eliminados.slice(0, 40).map(esc).join(', ')}</div>` : ''}</div>`);
    }
    const vers = n.versiones || d.versiones || [];
    const botones = [vers.length ? vers.map((v, k) => `<a class="btn peq" href="#/normas/version/${esc(d.id)}/${k}">Versión anterior${v.ultimaReforma ? ' · ' + esc(fechaCorta(v.ultimaReforma)) : ''}</a>`).join(' ') : '',
      esAdmin() || !conPortero() ? `<a class="btn peq" href="#/normas/nueva?version=${esc(d.id)}">${icono.subir} Cargar versión nueva</a>` : ''].filter(Boolean).join(' ');
    if (botones) partes.push(`<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px">${botones}</div>`);
    return partes.join('');
  };

  // ------------------------------------------------------------ eventos
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-nn]');
    if (!b || !S && b.dataset.nn !== 'analizar') return;
    const fila = b.closest('[data-i]');
    const i = fila ? +fila.dataset.i : b.dataset.i !== undefined ? +b.dataset.i : -1;
    const acc = b.dataset.nn;
    if (acc === 'analizar') { b.disabled = true; try { await analizar(); } finally { b.disabled = false; } return; }
    if (acc === 'abrir') { if (S.abiertos.has(i)) S.abiertos.delete(i); else S.abiertos.add(i); return repintar(); }
    if (acc === 'unir') { S.articulos = NN.unirConSiguiente(S.articulos, i); S.abiertos.clear(); return repintar(i); }
    if (acc === 'eliminar') { if (!confirm(`¿Eliminar «${S.articulos[i].num}»?`)) return; S.articulos = NN.eliminar(S.articulos, i); S.abiertos.clear(); return repintar(); }
    if (acc === 'dividir') {
      const ta = fila.querySelector('textarea');
      const pos = ta ? ta.selectionStart : 0;
      if (!pos || pos >= ta.value.length) { aviso('Pon el cursor dentro del texto, donde empieza la parte que va a otro artículo.'); return; }
      S.articulos = NN.cambiar(S.articulos, i, { texto: ta.value });
      const sugerido = (ta.value.slice(pos).match(/^\s*(?:Art[íi]culo|Art\.)\s*([\d.]+(?:\s*(?:bis|ter))?)/i) || [])[1] || '';
      const num = prompt('Número del artículo que empieza ahí (ej.: 15, 15.1, DT Segunda):', sugerido);
      if (num === null) return;
      S.articulos = NN.dividirEn(S.articulos, i, pos, num);
      S.abiertos = new Set([i + 1]);
      return repintar(i + 1);
    }
    if (acc === 'ir') { const el = document.getElementById('nn-a-' + i); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('nn-resalte'); } return; }
    if (acc === 'publicar' || acc === 'descargar') { b.disabled = true; try { await publicar(acc === 'descargar'); } finally { b.disabled = false; } }
  });
  // Ediciones en línea: número, título y texto.
  document.addEventListener('change', e => {
    const c = e.target.closest('[data-campo]');
    if (!c || !S) return;
    const fila = c.closest('[data-i]');
    if (!fila) return;
    const i = +fila.dataset.i;
    S.articulos = NN.cambiar(S.articulos, i, { [c.dataset.campo]: c.value });
    if (c.dataset.campo === 'num') repintar(i); else S.avisos = NN.validar(S.articulos, S.modo);
  });

  N.vistas.normas = function (partes, params) {
    if (partes[0] === 'nueva') return vistaNueva(params);
    if (partes[0] === 'version') return vistaHistorica(partes[1], partes[2]);
    if (partes[0] === 'revisar' && S) return vistaRevision();
    return vistaLista();
  };
})();
