/* Normativa CP — aplicación principal. */
(function () {
  'use strict';

  // ------------------------------------------------------------ estado
  const E = {
    fuentes: { favoritos: [], enlaces: [], consultasRapidas: [] },
    novedades: [],
    contraloria: [],
    meta: null,
    docs: new Map(),       // id -> documento con artículos
    seleccion: new Map(),  // clave -> fragmento
    visitaAnterior: null,
    filtroNov: 'todo',
    subOtros: 'todo',
    textoNov: '',
    limiteNov: 40,
    importPendiente: null,
  };
  const CATS = {
    sercop: 'SERCOP', ley: 'Leyes y decretos', pge: 'Procuraduría', cge: 'Contraloría', otros: 'Otras entidades', disc: 'Discapacidad', viv: 'Vivienda', gen: 'Otros'
  };
  // «Otros»: el resto de lo publicado en el Registro Oficial (solo para estar enterado, últimos 30 días).
  const SUB_OTROS = [
    ['todo', 'Todo'],
    ['leyes', 'Leyes y decretos', n => /decreto|^ley|reglamento|asamblea|presidencia/i.test(`${n.tipo} ${n.institucion}`)],
    ['resol', 'Resoluciones y acuerdos', n => /resoluci|acuerdo/i.test(n.tipo)],
    ['orden', 'Ordenanzas', n => /ordenanza/i.test(`${n.tipo} ${n.texto}`)],
    ['sent', 'Sentencias y dictámenes', n => /sentencia|dictamen|corte constitucional/i.test(`${n.tipo} ${n.institucion}`)],
  ];
  const esPrincipal = n => n.categoria !== 'gen';
  const vista = document.getElementById('vista');
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('ncp.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('ncp.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  };

  // ------------------------------------------------------------ utilidades
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Normaliza conservando la longitud (para resaltar coincidencias en el texto original).
  const normLen = s => Array.from(String(s || '')).map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join('');
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fechaCorta = iso => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-'); return `${+d} ${MES[+m - 1]} ${a}`; };
  const fechaLarga = iso => iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const MESES_N = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const fechaDeVigencia = s => {
    const m = String(s || '').match(/(\d{1,2})\/([a-záéíóú]+)\/(\d{4})/i);
    if (!m || !MESES_N[m[2].toLowerCase()]) return '';
    return `${m[3]}-${String(MESES_N[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  };
  const icono = {
    estrella: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    pdf: '<svg viewBox="0 0 24 24"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
    img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>',
    copiar: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    externo: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    buscar: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg>',
    subir: '<svg viewBox="0 0 24 24"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>',
    borrar: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/></svg>',
  };

  let temporizadorAviso;
  function aviso(msg, ms = 2800) {
    const el = document.getElementById('aviso');
    el.textContent = msg; el.classList.add('ver');
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => el.classList.remove('ver'), ms);
  }

  // ------------------------------------------------------------ IndexedDB (documentos importados)
  const BD = {
    abrir() {
      if (this._p) return this._p;
      this._p = new Promise((ok, mal) => {
        if (!('indexedDB' in window)) return mal(new Error('sin IndexedDB'));
        const r = indexedDB.open('normativa-cp', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => mal(r.error);
      });
      return this._p;
    },
    async op(modo, fn) {
      const db = await this.abrir();
      return new Promise((ok, mal) => {
        const tx = db.transaction('docs', modo);
        const req = fn(tx.objectStore('docs'));
        tx.oncomplete = () => ok(req && req.result);
        tx.onerror = () => mal(tx.error);
      });
    },
    todos() { return this.op('readonly', s => s.getAll()); },
    guardar(doc) { return this.op('readwrite', s => s.put(doc)); },
    borrar(id) { return this.op('readwrite', s => s.delete(id)); },
  };

  // ------------------------------------------------------------ carga de datos
  async function json(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ': ' + r.status);
    return r.json();
  }

  async function cargar() {
    const [fuentes, nov, cge, meta] = await Promise.all([
      json('data/fuentes.json'),
      json('data/novedades.json').catch(() => ({ items: [] })),
      json('data/contraloria.json').catch(() => ({ items: [] })),
      json('data/meta.json').catch(() => null),
    ]);
    E.oficial = await json('data/oficial.json').catch(() => ({}));
    E.versiones = await json('data/versiones.json').catch(() => ({}));
    E.fuentes = fuentes; E.novedades = nov.items || []; E.contraloria = cge.items || []; E.meta = meta;
    // Texto de cada artículo citado en los módulos tal como estaba al redactar los resúmenes.
    json('data/modulos-base.json').then(b => { E.base = b; if (/^#\/(modulo|inicio)|^#?$/.test(location.hash)) render(); }).catch(() => {});
    // Normas incorporadas con el módulo «Normas nuevas» (data/normas/): se tratan como cualquier
    // documento automático, así aparecen en el buscador, el lector, compartir y la consulta legal.
    try {
      const reg = await json('data/normas/indice.json');
      E.normasRegistro = reg.normas || [];
      for (const n of E.normasRegistro) {
        if (fuentes.favoritos.some(f => f.id === n.id)) continue;
        fuentes.favoritos.push({ id: n.id, sigla: n.sigla, titulo: n.titulo, corto: n.sigla, emisor: [n.emisor, n.registroOficial].filter(Boolean).join(' · '), modo: 'automatico', archivo: n.archivo, norma: true, estado: n.estado, ultimaReforma: n.ultimaReforma });
      }
    } catch { E.normasRegistro = []; }
    for (const f of fuentes.favoritos) {
      // Las normas que descarga el robot (modo importar) usan su copia anterior mientras llega el PDF oficial.
      if (f.archivo && (f.modo === 'automatico' || (f.modo === 'importar' && !(E.oficial || {})[f.id]))) {
        try {
          const d = await json(f.archivo);
          d.sigla = f.sigla; d.origen = f.norma ? 'norma' : 'automatico';
          d.version = ultimaFechaNCI(d) || d.version || '';
          E.docs.set(f.id, d);
        } catch (e) { console.warn(e); }
      }
    }
    try {
      for (const d of await BD.todos()) {
        // Si mejoró el importador, se vuelve a dividir con el texto guardado (sin reimportar).
        if (d.paginas && d.formato !== Importador.FORMATO) {
          try {
            const { unidades, modo } = dividirSegun(favPorId(d.id), d.paginas);
            Object.assign(d, { articulos: unidades, modo, tipoUnidad: modo === 'paginas' ? 'pagina' : 'articulo', formato: Importador.FORMATO });
            BD.guardar(d).catch(() => {});
          } catch (e) { console.warn('redividir', d.id, e); }
        } else if (!d.paginas && d.origen === 'importado') d.reimportar = true;
        E.docs.set(d.id, d);
      }
    } catch (e) { console.warn('IndexedDB', e); }
  }

  // Sentencias y documentos sin articulado: una unidad por página.
  function dividirSegun(fav, paginas) {
    if (fav && fav.division === 'paginas') {
      return {
        modo: 'paginas',
        unidades: paginas.map((ls, i) => ({ id: 'pag-' + (i + 1), num: 'Pág. ' + (i + 1), titulo: '', grupo: '', pagina: i + 1, texto: Importador.unirParrafos(ls) })).filter(u => u.texto.trim()),
      };
    }
    return Importador.dividir(paginas);
  }

  // LOSNCP y RGLOSNCP: la actualización automática deja el PDF oficial del SERCOP
  // en data/oficial/. La app lo divide en artículos en el iPad, sin intervención,
  // y lo vuelve a procesar cuando el SERCOP publica un PDF distinto.
  const FORMATO_OFICIAL = Importador.FORMATO;
  async function sincronizarOficiales() {
    const pendientes = E.fuentes.favoritos.filter(f => {
      const o = (E.oficial || {})[f.id], d = E.docs.get(f.id);
      return f.modo === 'importar' && o && o.archivo && !(d && d.oficialSha === o.sha256 && d.formato === FORMATO_OFICIAL);
    });
    for (const fav of pendientes) {
      const o = E.oficial[fav.id];
      E.cargandoOficial = fav.id;
      pintarMenu();
      if (!E.docs.has(fav.id)) aviso('Cargando el texto oficial: ' + (fav.corto || fav.sigla) + '…', 4000);
      try {
        const r = await fetch(o.archivo + '?v=' + o.sha256.slice(0, 12));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const paginas = await Importador.leerPDF(new Uint8Array(await r.arrayBuffer()));
        const { unidades, modo } = dividirSegun(fav, paginas);
        const ref = Importador.detectarReforma(paginas);
        const version = ref.fecha || o.reforma || (o.url === fav.pdf ? fav.ultimaReforma : '') || '';
        const previo = E.docs.get(fav.id);
        // No pisar una copia que el usuario importó a mano y es más reciente.
        if (previo && previo.origen === 'importado' && previo.version && version && previo.version > version) {
          previo.oficialSha = o.sha256; await BD.guardar(previo); continue;
        }
        const doc = {
          id: fav.id, tipo: fav.id, origen: 'oficial', modo, sigla: fav.sigla, titulo: fav.titulo,
          instrumento: fav.emisor, version, versionTexto: ref.fragmento, fuente: o.url,
          archivo: o.url.split('/').pop(), emisorDescarga: o.origen || 'SERCOP', importado: (o.descargado || hoyISO()).slice(0, 10),
          oficialSha: o.sha256, formato: FORMATO_OFICIAL, paginas, articulos: unidades, tipoUnidad: modo === 'paginas' ? 'pagina' : 'articulo',
        };
        await BD.guardar(doc).catch(e => console.warn('IndexedDB', e));
        E.docs.set(fav.id, doc);
        aviso(fav.sigla + ' actualizada: ' + unidades.length + ' artículos' + (version ? ' · reforma ' + fechaCorta(version) : ''), 4000);
      } catch (e) {
        console.warn('Texto oficial', fav.id, e);
      } finally {
        E.cargandoOficial = null;
      }
      pintarMenu();
      const r0 = ruta().partes[0];
      if (['inicio', 'favoritos', 'doc'].includes(r0) || !r0) render();
    }
  }

  // Extractos de pronunciamientos de la PGE descargados del Registro Oficial: cada uno se carga
  // como documento (un pronunciamiento por unidad) para leerlo, buscarlo y exportarlo.
  async function cargarExtractosPGE() {
    const lista = E.novedades.filter(n => n.categoria === 'pge' && n.pronunciamientos !== undefined && !E.docs.has('pge-ro-' + n.id));
    if (!lista.length) return;
    await Promise.all(lista.map(async n => {
      try {
        const x = await json('data/pge/' + n.id + '.json');
        let arts = (x.pronunciamientos || []).map((p, i) => ({
          id: 'p' + (i + 1), num: p.oficio ? 'Oficio ' + p.oficio : 'Pronunciamiento ' + (i + 1),
          titulo: (p.tema || p.consultante || '').replace(/\.$/, ''), consultante: p.consultante || '', fechaOficio: p.fecha || '', grupo: '',
          texto: p.consulta || p.pronunciamiento
            ? [p.consultante && 'Consultante: ' + p.consultante, p.fecha && 'Fecha del oficio: ' + p.fecha, p.consulta && 'Consulta: ' + p.consulta, p.pronunciamiento && 'Pronunciamiento: ' + p.pronunciamiento].filter(Boolean).join('\n')
            : p.texto,
        }));
        if (!arts.length) arts = (x.paginas || []).map((t, i) => ({ id: 'pag-' + (i + 1), num: 'Página ' + (i + 1), titulo: '', grupo: '', texto: t.trim() })).filter(a => a.texto);
        E.docs.set('pge-ro-' + n.id, {
          id: 'pge-ro-' + n.id, tipo: 'pge', origen: 'automatico', sigla: 'PGE',
          titulo: 'Extracto de pronunciamientos · ' + fechaCorta(n.fecha), subtitulo: n.texto,
          instrumento: 'Procuraduría General del Estado · ' + n.edicion, version: n.fecha, fuente: n.pdf || n.url,
          articulos: arts, tipoUnidad: x.pronunciamientos && x.pronunciamientos.length ? 'pronunciamiento' : 'pagina',
        });
      } catch (e) { console.warn('Extracto PGE', n.id, e); }
    }));
    const r0 = ruta().partes[0];
    if (['doc', 'buscar', 'inicio'].includes(r0) || !r0) render();
  }

  function ultimaFechaNCI(d) {
    const fechas = [...(d.vigencia || []), ...(d.reformas || []).flatMap(r => r.vigencia || [])].map(fechaDeVigencia).filter(Boolean);
    return fechas.sort().pop() || '';
  }

  function registrarVisita() {
    let anterior = null;
    try { anterior = sessionStorage.getItem('ncp.anterior'); } catch { /* */ }
    if (anterior === null) {
      anterior = LS.get('ultimaVisita', '');
      try { sessionStorage.setItem('ncp.anterior', anterior); } catch { /* */ }
      LS.set('ultimaVisita', new Date().toISOString());
    }
    E.visitaAnterior = anterior || null;
  }

  function esNueva(n) {
    if (!E.visitaAnterior) {
      const hace30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      return n.fecha >= hace30;
    }
    return (n.detectado || '') > E.visitaAnterior || n.fecha > E.visitaAnterior.slice(0, 10);
  }

  // ------------------------------------------------------------ estado de favoritos
  function alertasDe(fav, version) {
    if (!fav.alertaReforma || !version) return [];
    const re = new RegExp(fav.alertaReforma, 'i');
    const ex = fav.excluirAlerta ? new RegExp(fav.excluirAlerta, 'i') : null;
    return E.novedades.filter(n => n.fecha > version && re.test(n.texto) && !(ex && ex.test(n.texto))
      && ['ley', 'sercop', 'cge', 'otros', 'disc', 'viv'].includes(n.categoria));
  }

  function estadoFav(fav) {
    const d = E.docs.get(fav.id);
    if (fav.modo === 'pronunciamientos') {
      const ext = E.novedades.filter(n => n.categoria === 'pge');
      const ult = ext[0];
      return { clase: 'ok', texto: ult ? 'Último: ' + fechaCorta(ult.fecha) : 'Sin publicaciones', alertas: [], doc: null };
    }
    if (!d) {
      if (fav.modo === 'importar' && (E.oficial || {})[fav.id]) return { clase: 'pend', texto: 'Cargando texto oficial…', alertas: [], doc: null };
      return fav.modo === 'importar'
        ? { clase: 'pend', texto: 'Falta importar el PDF oficial', alertas: [], doc: null }
        : { clase: 'pend', texto: 'Sin datos todavía', alertas: [], doc: null };
    }
    const version = d.version || '';
    if (fav.norma && (d.estado || fav.estado) === 'derogada') return { clase: 'alerta', texto: 'Derogada' + (version ? ' · versión ' + fechaCorta(version) : ''), alertas: [], doc: d };
    const alertas = fav.norma ? [] : alertasDe(fav, version);
    if (fav.ultimaReforma && version && version < fav.ultimaReforma) {
      alertas.unshift({ fecha: fav.ultimaReforma, texto: fav.ultimaReformaTexto || 'Existe una versión más reciente', edicion: '', url: fav.pagina, interna: true });
    }
    const pendiente = versionesDe(fav.id).some(v => v.estado === 'pendiente' && !(E.decisiones || {})[v.sha256]);
    if (alertas.length) return { clase: 'alerta', texto: 'Posible reforma posterior', alertas, doc: d, pendiente };
    if (pendiente) return { clase: 'alerta', texto: 'Versión nueva por verificar', alertas, doc: d, pendiente };
    return { clase: 'ok', texto: 'Vigente' + (version ? ' · reforma ' + fechaCorta(version) : ''), alertas, doc: d };
  }

  // ------------------------------------------------------------ navegación
  function ruta() {
    const h = location.hash.replace(/^#\/?/, '') || 'inicio';
    const [camino, qs] = h.split('?');
    const partes = camino.split('/').map(decodeURIComponent);
    const params = new URLSearchParams(qs || '');
    return { partes, params };
  }

  function marcarMenu(nombre) {
    document.querySelectorAll('[data-ruta]').forEach(a => a.classList.toggle('activo', a.dataset.ruta === nombre));
  }

  function render() {
    document.body.classList.remove('indice-abierto');
    const { partes, params } = ruta();
    const r = partes[0];
    vista.scrollTop = 0;
    if (r === 'doc') { const f = favPorId(partes[1]); marcarMenu(f && f.modulo ? 'mod-' + f.modulo : 'fav-' + partes[1]); vistaDoc(partes[1], partes[2], params.get('q') || ''); }
    else if (r === 'buscar') { marcarMenu('buscar'); vistaBuscar(params.get('q') || ''); }
    else if (r === 'guardados') { marcarMenu('guardados'); vistaGuardados(); }
    else if (r === 'biblioteca') { marcarMenu('biblioteca'); vistaBiblioteca(); }
    else if (r === 'importar') { marcarMenu('biblioteca'); vistaBiblioteca(partes[1] || 'otro'); }
    else if (r === 'favoritos') { marcarMenu('favoritos'); vistaFavoritos(); }
    else if (r === 'modulo') { marcarMenu('mod-' + partes[1]); vistaModulo(partes[1], partes[2]); }
    else if (r === 'accesos') { marcarMenu('accesos'); vistaAccesos(); }
    else if (r === 'normas' && window.NCP.vistas.normas) { marcarMenu('normas'); window.NCP.vistas.normas(partes.slice(1), params); }
    else if (r === 'revisar' && window.NCP.vistas.revisar) { marcarMenu('revisar'); window.NCP.vistas.revisar(); }
    else if (r === 'preguntar' && window.NCP.vistas.preguntar) { marcarMenu('preguntar'); window.NCP.vistas.preguntar(params.get('q') || ''); }
    else { marcarMenu('inicio'); vistaInicio(); }
    actualizarBarraSel();
    if (partes[0] !== 'doc' || !partes[2]) window.scrollTo(0, 0);
  }

  function pintarMenu() {
    const cont = document.getElementById('menu-favoritos');
    cont.innerHTML = favPrincipales().map(f => {
      const st = estadoFav(f);
      return `<a href="#/doc/${f.id}" data-ruta="fav-${f.id}"><span class="sigla">${esc(f.sigla)}</span>${esc(f.corto || f.sigla)}${st.clase !== 'ok' ? '<span class="punto" title="' + esc(st.texto) + '"></span>' : ''}</a>`;
    }).join('') + modulos().map(m => {
      const est = estadoModulo(m);
      return `<a href="#/modulo/${m.id}" data-ruta="mod-${m.id}"><span class="sigla">${esc(m.sigla)}</span>${esc(m.corto || m.titulo)}${est.clase !== 'ok' ? '<span class="punto" title="' + esc(est.texto) + '"></span>' : ''}</a>`;
    }).join('');
    const ed = document.getElementById('estado-datos');
    const act = E.meta && E.meta.actualizado;
    ed.innerHTML = act
      ? `Datos oficiales al<br><b>${esc(new Date(act).toLocaleString('es-EC', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</b>${navigator.onLine ? '' : '<br>Sin conexión: mostrando copia guardada'}`
      : 'Sin datos descargados';
  }

  // ------------------------------------------------------------ Inicio
  function tarjetasFavoritos() {
    return `<div class="favoritos">${favPrincipales().map(f => {
      const st = estadoFav(f);
      const d = st.doc;
      const n = d ? (d.articulos || []).length : 0;
      const detalle = f.modo === 'pronunciamientos'
        ? `${E.novedades.filter(x => x.categoria === 'pge' && /extracto/i.test(x.tipo)).length} extractos mensuales publicados`
        : d ? `${n} ${d.tipoUnidad === 'norma' ? 'normas' : 'artículos y disposiciones'}` : esc(f.emisor);
      return `<a class="tarjeta fav" href="#/doc/${f.id}">
        <span class="sigla">${esc(f.sigla)}</span>
        <h3>${esc(f.titulo)}</h3>
        <span class="meta">${detalle}</span>
        <span class="etiqueta ${st.clase}">${st.clase === 'ok' ? '●' : st.clase === 'alerta' ? '▲' : '○'} ${esc(st.texto)}</span>
      </a>`;
    }).join('')}${modulos().map(m => {
      const est = estadoModulo(m);
      return `<a class="tarjeta fav modulo" href="#/modulo/${m.id}">
        <span class="sigla">Módulo · ${esc(m.sigla)}</span>
        <h3>${esc(m.titulo)}</h3>
        <span class="meta">${m.documentos.length} documentos · ${m.bloques.reduce((n, b) => n + b.temas.length, 0)} temas</span>
        <span class="etiqueta ${est.clase}">${est.clase === 'ok' ? '●' : est.clase === 'alerta' ? '▲' : '○'} ${esc(est.texto)}</span>
      </a>`;
    }).join('')}</div>`;
  }

  // ------------------------------------------------------------ módulos temáticos (p. ej. discapacidad)
  const modulos = () => E.fuentes.modulos || [];
  const favPrincipales = () => E.fuentes.favoritos.filter(f => !f.modulo);
  const moduloPorId = id => modulos().find(m => m.id === id);

  function novedadesModulo(m) {
    const re = new RegExp(m.patronNovedades, 'i');
    const fuera = m.excluirNovedades ? new RegExp(m.excluirNovedades, 'i') : null;
    return E.novedades.filter(n => { const t = `${n.institucion} ${n.texto}`; return re.test(t) && !(fuera && fuera.test(t)); });
  }

  function estadoModulo(m) {
    const favs = m.documentos.map(favPorId).filter(Boolean);
    const est = favs.map(f => ({ f, st: estadoFav(f) }));
    const alerta = est.filter(x => x.st.clase === 'alerta');
    const pend = est.filter(x => x.st.clase === 'pend');
    const nuevas = novedadesModulo(m).filter(esNueva).length;
    if (alerta.length) return { clase: 'alerta', texto: alerta.length === 1 ? alerta[0].f.sigla + ': ' + alerta[0].st.texto.toLowerCase() : alerta.length + ' documentos por revisar', est };
    if (pend.length === favs.length) return { clase: 'pend', texto: 'Cargando textos oficiales…', est };
    if (nuevas) return { clase: 'ok', texto: nuevas + ' novedad' + (nuevas > 1 ? 'es' : '') + ' nueva' + (nuevas > 1 ? 's' : ''), est };
    return { clase: pend.length ? 'pend' : 'ok', texto: pend.length ? `${favs.length - pend.length} de ${favs.length} textos cargados` : 'Todo vigente', est };
  }

  // Referencia "lopd:7", "mdt-2025-105:3", "lopd:DT Segunda" o "scc-1937-19-jp" (documento completo).
  function resolverRef(ref) {
    const i = ref.indexOf(':');
    const docId = i === -1 ? ref : ref.slice(0, i);
    const num = i === -1 ? '' : ref.slice(i + 1);
    const d = E.docs.get(docId);
    const fav = favPorId(docId);
    if (!num) return { docId, d, fav, a: null };
    if (!d) return { docId, d, fav, a: null, num };
    const buscado = /^\d/.test(num) ? 'Art. ' + num : num;
    const a = (d.articulos || []).find(x => x.num === buscado) || (d.articulos || []).find(x => x.num === num) || (d.articulos || []).find(x => norm(x.num) === norm(buscado)) || (d.articulos || []).find(x => x.id === num);
    return { docId, d, fav, a, num };
  }

  function etiquetaRef(r) {
    const sig = (r.fav && r.fav.sigla) || (r.d && r.d.sigla) || r.docId;
    return r.num ? `${sig} ${r.a ? r.a.num : /^\d/.test(r.num) ? 'Art. ' + r.num : r.num}` : sig;
  }

  // ------------------------------------------------------------ reformas en los temas de los módulos
  // Compara el texto vigente de cada artículo citado con el que había cuando se redactó el tema.
  const huella = t => norm((t || '').split('\n').filter(l => !/^Nota:/.test(l.trim())).join(' ')).replace(/[^a-z0-9ñ]+/g, '');
  function textoBase(ref) {
    const loc = LS.get('baseLocal', {});
    if (loc[ref] != null) return loc[ref];
    const b = E.base && E.base.refs[ref];
    return b ? b.texto : null;
  }
  function cambiosTema(t) {
    if (!E.base) return [];
    return t.refs.map(ref => {
      const viejo = textoBase(ref);
      if (viejo == null || viejo === '') return null;
      const r = resolverRef(ref);
      if (!r.d) return null;
      if (!r.a) return { ref, r, viejo, nuevo: '', tipo: 'falta' };
      return huella(r.a.texto) === huella(viejo) ? null : { ref, r, viejo, nuevo: r.a.texto, tipo: 'cambio' };
    }).filter(Boolean);
  }
  const claveTema = (m, t) => m.id + '::' + t.titulo;
  function temaAjustado(m, t) {
    const aj = LS.get('temasAjustados', {})[claveTema(m, t)];
    return aj ? { ...t, resumen: aj.resumen, guia: aj.guia || undefined, ajustado: aj.fecha } : { ...t, ajustado: t.actualizado };
  }
  function temasReformados(m) {
    return m.bloques.flatMap(b => b.temas).filter(t => cambiosTema(t).length).length;
  }

  // Diferencias palabra por palabra (LCS sobre la parte distinta).
  function diffHTML(a, b) {
    const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
    let i0 = 0; while (i0 < A.length && i0 < B.length && A[i0] === B[i0]) i0++;
    let fa = A.length, fb = B.length; while (fa > i0 && fb > i0 && A[fa - 1] === B[fb - 1]) { fa--; fb--; }
    const x = A.slice(i0, fa), y = B.slice(i0, fb);
    const pre = A.slice(Math.max(0, i0 - 40), i0).join(''), pos = A.slice(fa, fa + 40).join('');
    let medio = '';
    if (x.length * y.length > 3e6) medio = `<del>${esc(x.join(''))}</del><ins>${esc(y.join(''))}</ins>`;
    else {
      const n = x.length, m = y.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0; const out = [];
      const push = (k, v) => { if (out.length && out[out.length - 1][0] === k) out[out.length - 1][1] += v; else out.push([k, v]); };
      while (i < n && j < m) { if (x[i] === y[j]) { push('=', x[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push('-', x[i++]); else push('+', y[j++]); }
      while (i < n) push('-', x[i++]); while (j < m) push('+', y[j++]);
      medio = out.map(([k, v]) => k === '=' ? esc(v) : k === '-' ? `<del>${esc(v)}</del>` : `<ins>${esc(v)}</ins>`).join('');
    }
    return `${i0 > 40 ? '… ' : ''}${esc(pre)}${medio}${esc(pos)}${fa + 40 < A.length ? ' …' : ''}`;
  }

  // Marca los artículos como revisados: la nueva redacción pasa a ser la base de comparación.
  function marcarRevisado(cambios) {
    const loc = LS.get('baseLocal', {});
    for (const c of cambios) loc[c.ref] = c.tipo === 'falta' ? '' : c.nuevo;
    LS.set('baseLocal', loc);
  }
  async function publicarBase(cambios, sigla) {
    await escribirJSONRepo(repositorio(), 'data/modulos-base.json', B => {
      B = B || { refs: {} };
      for (const c of cambios) {
        if (c.tipo === 'falta') delete B.refs[c.ref];
        else B.refs[c.ref] = { num: c.r.a.num, version: c.r.d.version || '', texto: c.nuevo };
      }
      return B;
    }, `Revisión de artículos reformados citados en ${sigla}`);
  }
  function propuestaHTML(p) {
    return `<div class="propuesta"><b>Propuesta de actualización</b>
      <p class="ia-cambios">${esc(p.cambios || '')}</p>
      <p class="tema-resumen">${esc(p.resumen)}</p>${guiaHTML(p.guia)}
      <div class="acc-reforma"><button class="btn peq primario" data-accion="ia-aplicar">Aplicar en este equipo</button>${LS.get('tokenGitHub', '') ? '<button class="btn peq oro" data-accion="ia-publicar">Publicar en todos mis equipos</button>' : ''}<button class="btn peq" data-accion="ia-descartar">Descartar</button></div>
      <p class="tema-aviso">Revisa la propuesta antes de aplicarla: compárala con el texto oficial de abajo.</p></div>`;
  }
  async function accionReforma(acc, b) {
    const el = b.closest('.tema');
    const m = moduloPorId(el.dataset.mod);
    const t = m.bloques[+el.dataset.ib].temas[+el.dataset.it];
    const cambios = cambiosTema(t);
    const caja = el.querySelector('.propuesta-ia');
    const clave = claveTema(m, t);
    const reabrir = () => vistaModulo(m.id, el.dataset.clave);
    const token = !!LS.get('tokenGitHub', '');
    if (acc === 'tema-revisado') {
      marcarRevisado(cambios);
      if (token) publicarBase(cambios, m.sigla).then(() => aviso('Revisión registrada en todos tus equipos')).catch(e => aviso('Quedó registrada solo en este equipo: ' + e.message, 7000));
      else aviso('Marcado como revisado en este equipo');
      return reabrir();
    }
    if (acc === 'tema-ia') {
      if (!window.NCP.proponerTema) return aviso('El asistente no está disponible.');
      b.disabled = true;
      caja.innerHTML = '<div class="info-caja">Analizando la reforma y redactando la propuesta… (puede tardar un minuto)</div>';
      try {
        const otros = t.refs.map(resolverRef).filter(r => r.a && !cambios.some(c => c.r.a === r.a)).map(r => ({ cita: etiquetaRef(r), titulo: r.a.titulo || '', texto: r.a.texto.slice(0, 5000) }));
        const p = await window.NCP.proponerTema(m, temaAjustado(m, t), cambios.map(c => ({ cita: etiquetaRef(c.r), titulo: (c.r.a && c.r.a.titulo) || '', anterior: c.viejo, vigente: c.tipo === 'falta' ? '(ya no consta en la versión vigente: derogado o renumerado)' : c.nuevo })), otros);
        E.propuestas = E.propuestas || {}; E.propuestas[clave] = p;
        caja.innerHTML = propuestaHTML(p);
      } catch (e) {
        caja.innerHTML = `<div class="alerta-caja">No se pudo generar la propuesta: ${esc(e.message)}${/clave/i.test(e.message) ? ' <a href="#/preguntar">Configurar</a>' : ''}</div>`;
      }
      b.disabled = false; return;
    }
    const p = (E.propuestas || {})[clave];
    if (acc === 'ia-descartar' || !p) { caja.innerHTML = ''; return; }
    if (acc === 'ia-aplicar') {
      const aj = LS.get('temasAjustados', {}); aj[clave] = { resumen: p.resumen, guia: p.guia || null, fecha: hoyISO() }; LS.set('temasAjustados', aj);
      marcarRevisado(cambios); aviso('Tema actualizado en este equipo'); return reabrir();
    }
    if (acc === 'ia-publicar') {
      b.disabled = true; aviso('Publicando…');
      try {
        const aplicar = F => {
          const tt = (F.modulos.find(x => x.id === m.id) || { bloques: [] }).bloques.flatMap(x => x.temas).find(x => x.titulo === t.titulo);
          if (!tt) throw new Error('no se encontró el tema en el repositorio');
          tt.resumen = p.resumen; if (p.guia) tt.guia = p.guia; else delete tt.guia; tt.actualizado = hoyISO();
          return F;
        };
        await escribirJSONRepo(repositorio(), 'data/fuentes.json', aplicar, `Actualizar tema "${t.titulo}" de ${m.sigla} por reforma`);
        await publicarBase(cambios, m.sigla);
        aplicar(E.fuentes); marcarRevisado(cambios);
        const aj = LS.get('temasAjustados', {}); delete aj[clave]; LS.set('temasAjustados', aj);
        aviso('Publicado: en unos minutos estará en todos tus equipos', 6000); return reabrir();
      } catch (e) { b.disabled = false; aviso('No se pudo publicar: ' + e.message, 8000); }
    }
  }

  function avisoReforma(m, t, cambios) {
    if (!cambios.length) return '';
    const fecha = E.base && E.base.generado ? fechaCorta(E.base.generado) : '';
    return `<div class="alerta-caja cambio-tema"><b>▲ Este tema cita artículos que cambiaron</b> desde que se redactó su resumen${fecha ? ' (' + fecha + ')' : ''}: ${cambios.map(c => esc(etiquetaRef(c.r)) + (c.tipo === 'falta' ? ' (ya no consta: derogado o renumerado)' : '')).join(', ')}. El texto oficial que ves abajo ya es el vigente; el resumen y la guía podrían necesitar ajuste.
      <details class="cambios"><summary>Ver qué cambió</summary>${cambios.map(c => `<div class="diff-art"><b>${esc(etiquetaRef(c.r))}</b><div class="diff">${c.tipo === 'falta' ? `<del>${esc(c.viejo)}</del>` : diffHTML(c.viejo, c.nuevo)}</div></div>`).join('')}</details>
      <div class="acc-reforma"><button class="btn peq oro" data-accion="tema-ia">Actualizar el resumen con IA</button><button class="btn peq" data-accion="tema-revisado">Ya lo revisé: sin cambios</button></div>
      <div class="propuesta-ia"></div></div>`;
  }

  // Tarjeta de un artículo citado (texto vigente, acciones y enlace al documento).
  function htmlRef(r) {
      if (!r.num) {
        const f = r.fav || {};
        return `<div class="ref-art"><div class="ref-cab"><b>${esc(f.sigla || r.docId)}</b> ${esc(f.titulo || '')}</div>
          <p class="ref-nota">${esc(f.emisor || '')}</p><a class="btn peq" href="#/doc/${esc(r.docId)}">Leer el documento completo →</a>${f.pagina ? ` <a class="btn peq" href="${esc(f.pagina)}" target="_blank" rel="noopener">${icono.externo} Registro Oficial</a>` : ''}</div>`;
      }
      if (!r.d) return `<div class="ref-art"><div class="ref-cab"><b>${esc(etiquetaRef(r))}</b></div><p class="ref-nota">Cargando el texto oficial en este equipo…</p></div>`;
      if (!r.a) return `<div class="ref-art"><div class="ref-cab"><b>${esc(etiquetaRef(r))}</b></div><p class="ref-nota">No se encontró en la versión cargada. <a href="#/doc/${esc(r.docId)}">Abrir el documento</a></p></div>`;
      const nota = notaDe(r.docId, r.a.id);
      return `<div class="ref-art" data-clave="${esc(r.d.id + '::' + r.a.id)}"><div class="ref-cab"><b>${esc(etiquetaRef(r))}</b>${r.a.titulo ? ' · ' + esc(r.a.titulo) : ''}<span class="ref-doc">${esc((r.fav && r.fav.corto) || r.d.titulo)}</span></div>
        <div class="ref-acc">
          <button class="icono-btn ${LS.get('guardados', []).some(g => g.clave === r.d.id + '::' + r.a.id) ? 'on' : ''}" data-accion="guardar" title="Guardar en Mis fragmentos">${icono.estrella}</button>
          <button class="icono-btn" data-accion="copiar" title="Copiar texto">${icono.copiar}</button>
          <button class="icono-btn" data-accion="pdf" title="Exportar PDF">${icono.pdf}</button>
          <button class="icono-btn" data-accion="img" title="Exportar imagen">${icono.img}</button>
        </div>
        <div class="ref-texto">${esc(r.a.texto).split('\n').map(x => `<p>${x}</p>`).join('')}</div>
        ${nota ? `<div class="reforma"><b>${esc(nota.titulo)}</b> · ${esc(nota.texto)}${nota.url ? ` <a href="${esc(nota.url)}" target="_blank" rel="noopener">PDF ↗</a>` : ''}</div>` : ''}
        <a class="ref-ir" href="#/doc/${esc(r.docId)}/${esc(r.a.id)}">Ver en el documento →</a></div>`;
  }

  function temaHTML(m, b, t0, ib, it) {
    const clave = `${ib}-${it}`;
    const t = temaAjustado(m, t0);
    const cambios = cambiosTema(t0);
    const refs = t.refs.map(resolverRef);
    const chips = refs.map(r => `<a class="chip ref" href="#/doc/${esc(r.docId)}${r.a ? '/' + esc(r.a.id) : ''}">${esc(etiquetaRef(r))}</a>`).join('');
    const cuerpo = refs.map(htmlRef).join('');
    return `<details class="tema" id="tema-${clave}" data-clave="${clave}" data-mod="${esc(m.id)}" data-ib="${ib}" data-it="${it}">
      <summary><span class="tema-t">${esc(t.titulo)}${cambios.length ? ' <span class="tema-reforma">▲ Reformado</span>' : ''}${t.ajustado ? ' <span class="tema-ajustado">Actualizado ' + esc(fechaCorta(t.ajustado)) + '</span>' : ''}</span><span class="tema-n">${refs.length}</span></summary>
      <div class="tema-cuerpo">${avisoReforma(m, t, cambios)}<p class="tema-resumen">${esc(t.resumen)}</p>${guiaHTML(t.guia)}<div class="chips">${chips}</div>${cuerpo}
      ${refs.some(r => r.a) ? `<div class="tema-compartir"><button class="btn peq" data-accion="tema-pdf">${icono.pdf} Todo el tema en PDF</button><button class="btn peq" data-accion="tema-img">${icono.img} Todo el tema en imagen</button></div>` : ''}
      <p class="tema-aviso">Resumen orientativo. Lo que rige es el texto oficial de cada artículo, mostrado arriba.</p></div>
    </details>`;
  }

  // Guía de contenido de un instrumento (informe de necesidad, EETT, TDR…): lista numerada copiable.
  function guiaHTML(g) {
    if (!g || !(g.items || []).length) return '';
    return `<div class="guia"><div class="guia-cab"><b>${esc(g.titulo || 'Contenido')}</b><button class="btn peq" data-accion="guia-copiar">${icono.copiar} Copiar como borrador</button></div>
      <ol>${g.items.map(x => `<li><b>${esc(x.t)}</b>${x.d ? `<span>${esc(x.d)}</span>` : ''}${x.base ? `<em>Base: ${esc(x.base)}</em>` : ''}</li>`).join('')}</ol>
      ${g.nota ? `<p class="guia-nota">${esc(g.nota)}</p>` : ''}</div>`;
  }

  function vistaModulo(id, abrir) {
    const m = moduloPorId(id);
    if (!m) { vista.innerHTML = '<div class="vacio">Módulo no encontrado.</div>'; return; }
    const est = estadoModulo(m);
    const nov = novedadesModulo(m);
    const esLocal = n => /cant[oó]n|municip|gobierno aut[oó]nomo|parroqu|provincial|ordenanza/i.test(`${n.institucion} ${n.texto}`);
    const nac = nov.filter(n => !esLocal(n)), loc = nov.filter(esLocal);
    const pendientes = (m.pendientes || []).map(p => ({ p, pub: E.novedades.find(n => (!p.desde || (n.fecha || '') >= p.desde) && new RegExp(p.patron, 'i').test(n.texto)) }));
    // Pronunciamientos de la Procuraduría que tratan el tema.
    const reTema = new RegExp(m.patronNovedades, 'i');
    const pge = [...E.docs.values()].filter(d => d.tipo === 'pge' && d.tipoUnidad === 'pronunciamiento')
      .flatMap(d => d.articulos.filter(a => reTema.test(a.titulo + ' ' + a.texto)).map(a => ({ d, a })));
    const filtro = E.filtroMod || '';
    vista.innerHTML = `
      <div class="tarjeta doc-cab">
        <div class="sigla">Módulo · ${esc(m.sigla)}</div>
        <h1>${esc(m.titulo)}</h1>
        <p>${esc(m.descripcion)}</p>
        <div class="acciones"><a class="btn peq" href="#modulo-docs">Documentos</a><a class="btn peq" href="#modulo-nov">Novedades (${nov.length})</a><a class="btn peq oro" href="#/preguntar?q=${encodeURIComponent(m.pregunta || '¿Qué dice la normativa sobre ' + m.titulo.toLowerCase() + '?')}">Preguntar sobre el tema</a></div>
      </div>
      ${(n => n ? `<div class="alerta-caja"><b>${n} ${n === 1 ? 'tema cita' : 'temas citan'} artículos reformados</b> desde que se redactaron. Están marcados con ▲ Reformado: ábrelos para ver qué cambió y actualizar su resumen con un toque.</div>` : '')(temasReformados(m))}
      ${est.est.filter(x => x.st.clase === 'alerta').map(({ f, st }) => `<div class="alerta-caja"><b>${esc(f.sigla)}:</b> ${esc(st.alertas[0] ? st.alertas[0].texto + ' (' + fechaCorta(st.alertas[0].fecha) + ')' : st.texto)}. <a href="#/doc/${f.id}">Revisar</a></div>`).join('')}
      ${pendientes.map(({ p, pub }) => pub
        ? `<div class="info-caja"><b>Publicado: ${esc(p.titulo)}</b> · ${esc(pub.edicion)} (${fechaCorta(pub.fecha)}). ${pub.pdf ? `<a href="${esc(pub.pdf)}" target="_blank" rel="noopener">Abrir documento (PDF) ↗</a>` : `<a href="${esc(pub.url)}" target="_blank" rel="noopener">Ver ↗</a>`}</div>`
        : `<div class="info-caja"><b>Pendiente: ${esc(p.titulo)}.</b> ${esc(p.texto)}</div>`).join('')}
      ${window.NCP.extrasModulo[id] ? '<div id="mod-extra"></div>' : ''}
      <div class="buscador" style="margin:18px 0 6px">${icono.buscar}<input id="buscar-mod" type="search" placeholder="${esc(m.placeholder || 'Buscar un tema…')}" value="${esc(filtro)}" autocomplete="off"></div>
      <div id="bloques">${m.bloques.map((b, ib) => `<section class="bloque" data-b="${ib}"><h2 class="seccion">${esc(b.titulo)}</h2><div class="tarjeta temas">${b.temas.map((t, it) => temaHTML(m, b, t, ib, it)).join('')}</div></section>`).join('')}</div>
      <div id="sin-temas" class="vacio" hidden>${icono.buscar}<div>Ningún tema coincide. <a href="#/buscar?q=${encodeURIComponent(filtro)}" id="ir-buscador">Buscar en todos los textos →</a></div></div>
      <h2 class="seccion" id="modulo-docs">Documentos del módulo</h2>
      <div class="tarjeta lista docs-mod">${m.documentos.map(favPorId).filter(Boolean).map(f => {
        const st = estadoFav(f); const d = st.doc;
        return `<a class="fila" href="#/doc/${f.id}"><span class="sigla-mini">${esc(f.sigla)}</span><div class="grow"><div class="t">${esc(f.titulo)}</div><div class="s">${esc(f.emisor || '')}${d ? ' · ' + (d.articulos || []).length + (d.tipoUnidad === 'pagina' ? ' páginas' : ' artículos') : ''}</div></div><span class="etiqueta ${st.clase}">${st.clase === 'ok' ? '●' : st.clase === 'alerta' ? '▲' : '○'} ${esc(st.texto)}</span></a>`;
      }).join('')}</div>
      ${(m.enlaces || []).length ? `<h2 class="seccion">Normas técnicas y manuales (sitios oficiales)</h2><div class="tarjeta lista">${m.enlaces.map(l => `<a class="fila" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="sigla-mini">${esc(l.sigla || '↗')}</span><div class="grow"><div class="t">${esc(l.titulo)}</div><div class="s">${esc(l.nota || '')}</div></div><span class="etiqueta">${icono.externo}</span></a>`).join('')}</div>` : ''}
      <p class="nota-mod">Cada documento se revisa automáticamente 4 veces al día (7:00, 12:00, 17:00 y 21:30) en la Contraloría y en el Registro Oficial. Si aparece una versión nueva o una reforma, la verás marcada aquí.</p>
      ${pge.length ? `<h2 class="seccion">Pronunciamientos de la Procuraduría sobre el tema</h2><div class="tarjeta lista">${pge.slice(0, 30).map(({ d, a }) => `<a class="res" href="#/doc/${esc(d.id)}/${esc(a.id)}"><div class="t"><span class="num">${esc(a.num)}</span> ${esc(a.titulo)}</div><div class="s">${esc([a.consultante, a.fechaOficio].filter(Boolean).join(' · '))}</div></a>`).join('')}</div>` : ''}
      <h2 class="seccion" id="modulo-nov">Novedades del Registro Oficial sobre el tema ${nac.filter(esNueva).length ? `<span class="cuenta">${nac.filter(esNueva).length} nuevas</span>` : ''}</h2>
      <div class="tarjeta novedades">${nac.length ? nac.slice(0, 60).map(n => itemNovedad(n, esc)).join('') : `<div class="vacio">Todavía no hay publicaciones registradas. Se agregan solas cuando aparecen en el Registro Oficial.</div>`}</div>
      ${loc.length ? `<details class="tarjeta locales"><summary>Ordenanzas municipales y provinciales (${loc.length})</summary><div class="novedades">${loc.slice(0, 80).map(n => itemNovedad(n, esc)).join('')}</div></details>` : ''}`;
    if (window.NCP.extrasModulo[id]) { try { window.NCP.extrasModulo[id](document.getElementById('mod-extra'), m); } catch (e) { console.error(e); } }
    const inp = document.getElementById('buscar-mod');
    const filtrar = () => {
      const q = norm(inp.value).split(/\s+/).filter(Boolean);
      E.filtroMod = inp.value;
      let alguno = false;
      vista.querySelectorAll('.bloque').forEach(sec => {
        let enBloque = false;
        sec.querySelectorAll('.tema').forEach(el => {
          const ok = !q.length || q.every(w => norm(el.textContent).includes(w));
          el.hidden = !ok; if (ok) enBloque = true;
          if (q.length && ok) el.open = true;
        });
        sec.hidden = !enBloque; if (enBloque) alguno = true;
      });
      document.getElementById('sin-temas').hidden = alguno;
      const ir = document.getElementById('ir-buscador'); if (ir) ir.href = '#/buscar?q=' + encodeURIComponent(inp.value);
    };
    inp.addEventListener('input', filtrar);
    if (filtro) filtrar();
    vista.querySelectorAll('.acciones a[href^="#modulo-"]').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); document.getElementById(a.getAttribute('href').slice(1)).scrollIntoView({ block: 'start' }); }));
    if (abrir) { const el = document.getElementById('tema-' + abrir); if (el) { el.open = true; requestAnimationFrame(() => el.scrollIntoView({ block: 'start' })); } }
  }

  function notaDe(docId, artId) {
    const f = favPorId(docId);
    return f && f.notas ? f.notas[artId] || null : null;
  }

  function vistaInicio() {
    const nuevas = E.novedades.filter(n => esPrincipal(n) && esNueva(n));
    const saludo = (() => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; })();
    const alertas = E.fuentes.favoritos.map(f => ({ f, st: estadoFav(f) })).filter(x => x.st.clase === 'alerta');
    vista.innerHTML = `
      <div class="encabezado">
        <div><h1>${saludo}</h1>
        <p>${nuevas.length ? `<b>${nuevas.length}</b> publicaciones ${E.visitaAnterior ? 'nuevas desde tu última visita (' + fechaCorta(E.visitaAnterior) + ')' : 'en los últimos 30 días'}` : 'No hay publicaciones nuevas desde tu última visita'}.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn primario" href="#/buscar">${icono.buscar} Buscar en la normativa</a><a class="btn" href="#/revisar">Revisar base legal de un documento</a></div>
      </div>
      ${E.acceso && E.acceso.admin ? `<div id="aviso-solicitudes">${cajaSolicitudes()}</div>` : ''}
      ${alertas.filter(x => x.st.pendiente).map(({ f }) => `<div class="alerta-caja"><b>${esc(f.sigla)}:</b> hay una versión nueva del documento pendiente de tu verificación. Se sigue usando la vigente hasta que la revises. <a href="#/doc/${f.id}">Revisar</a></div>`).join('')}
      ${E.base ? E.fuentes.modulos.map(m => ({ m, n: temasReformados(m) })).filter(x => x.n).map(({ m, n }) => `<div class="alerta-caja"><b>${esc(m.titulo)}:</b> ${n} ${n === 1 ? 'tema cita' : 'temas citan'} artículos reformados. <a href="#/modulo/${m.id}">Revisar y actualizar</a></div>`).join('') : ''}
      ${alertas.filter(x => x.st.alertas.length).map(({ f, st }) => `<div class="alerta-caja"><b>${esc(f.sigla)}:</b> ${esc(st.alertas[0].texto)} (${fechaCorta(st.alertas[0].fecha)}). Tu copia podría no incluir esta reforma. <a href="#/doc/${f.id}">Revisar</a></div>`).join('')}
      <form class="tarjeta pregunta-inicio" id="form-pregunta">
        <div><b>Pregunta a la normativa</b><span>Respuestas fundamentadas con artículos de la LOSNCP, el Reglamento y las NCI.</span></div>
        <div class="fila-pregunta"><input id="pregunta-inicio" type="search" placeholder="Ej.: ¿Cómo se aplican las multas por incumplimiento del cronograma?" autocomplete="off" enterkeyhint="go"><button class="btn oro" type="submit">Preguntar</button></div>
      </form>
      <h2 class="seccion">Favoritos</h2>
      ${tarjetasFavoritos()}
      <h2 class="seccion">Novedades del Registro Oficial ${nuevas.length ? `<span class="cuenta">${nuevas.length} nuevas</span>` : ''}</h2>
      <div class="chips" id="filtros-nov" style="margin-bottom:12px"></div><div id="sub-otros"></div>
      <div class="buscador" style="margin-bottom:14px">${icono.buscar}<input id="txt-nov" type="search" placeholder="Filtrar novedades (código, tema, entidad…)" value="${esc(E.textoNov)}" autocomplete="off"></div>
      <div class="tarjeta novedades" id="lista-nov"></div>`;
    pintarFiltrosNov();
    pintarNovedades();
    document.getElementById('form-pregunta').addEventListener('submit', ev => {
      ev.preventDefault();
      const q = document.getElementById('pregunta-inicio').value.trim();
      location.hash = '#/preguntar' + (q ? '?q=' + encodeURIComponent(q) : '');
    });
    document.getElementById('txt-nov').addEventListener('input', e => { E.textoNov = e.target.value; E.limiteNov = 40; pintarNovedades(); });
  }

  function novFiltradas() {
    const q = norm(E.textoNov).split(/\s+/).filter(Boolean);
    return E.novedades.filter(n => {
      if ((E.filtroNov === 'todo' || E.filtroNov === 'nuevas') && !esPrincipal(n)) return false;
      if (E.filtroNov === 'nuevas' && !esNueva(n)) return false;
      if (E.filtroNov === 'gen' && E.subOtros !== 'todo') { const f = SUB_OTROS.find(x => x[0] === E.subOtros); if (f && !f[2](n)) return false; }
      if (E.filtroNov !== 'todo' && E.filtroNov !== 'nuevas' && n.categoria !== E.filtroNov) return false;
      if (q.length) { const t = norm(`${n.texto} ${n.institucion} ${n.codigo} ${n.edicion} ${n.tipo}`); return q.every(w => t.includes(w)); }
      return true;
    });
  }

  function pintarFiltrosNov() {
    const cuenta = c => E.novedades.filter(n => n.categoria === c).length;
    const princ = E.novedades.filter(esPrincipal);
    const opciones = [['todo', 'Todo', princ.length], ['nuevas', 'Solo nuevas', princ.filter(esNueva).length], ...Object.entries(CATS).map(([k, v]) => [k, v, cuenta(k)])];
    const cont = document.getElementById('filtros-nov');
    const gen = E.novedades.filter(n => n.categoria === 'gen');
    cont.innerHTML = opciones.map(([k, t, n]) => `<button class="chip" data-filtro="${k}" aria-pressed="${E.filtroNov === k}">${esc(t)} <span class="n">${n}</span></button>`).join('');
    const sub = document.getElementById('sub-otros');
    sub.innerHTML = (E.filtroNov === 'gen' ? `<div class="sub-otros"><p>Todo lo demás publicado en el Registro Oficial en los últimos 30 días, solo para estar enterado.</p>${SUB_OTROS.map(([k, t, f]) => `<button class="chip peq" data-sub="${k}" aria-pressed="${E.subOtros === k}">${esc(t)} <span class="n">${f ? gen.filter(f).length : gen.length}</span></button>`).join('')}</div>` : '');
    sub.onclick = e => {
      const s2 = e.target.closest('[data-sub]'); if (!s2) return;
      E.subOtros = s2.dataset.sub; E.limiteNov = 40; pintarFiltrosNov(); pintarNovedades();
    };
    cont.onclick = e => {
      const b = e.target.closest('[data-filtro]'); if (!b) return;
      E.filtroNov = b.dataset.filtro; E.limiteNov = 40; pintarFiltrosNov(); pintarNovedades();
    };
  }

  function itemNovedad(n, resaltar) {
    const [a, m, d] = n.fecha.split('-');
    const texto = n.codigo && n.texto.startsWith(n.codigo) ? n.texto.slice(n.codigo.length).trim() : n.texto;
    return `<div class="nov">
      <div class="fecha"><b>${+d}</b>${MES[+m - 1]} ${a}</div>
      <div class="cuerpo">
        <div class="cab"><span class="cat cat-${n.categoria}">${esc(CATS[n.categoria] || n.categoria)}</span>${esNueva(n) ? '<span class="nuevo">NUEVO</span>' : ''}${n.tipo ? `<span class="cat" style="--c:var(--texto-2)">${esc(n.tipo)}</span>` : ''}</div>
        ${n.codigo ? `<div class="codigo">${resaltar(n.codigo)}</div>` : ''}
        <div class="texto">${resaltar(texto)}</div>
        <div class="pie">${n.institucion ? `<span>${esc(n.institucion)}</span>` : ''}<span>${esc(n.edicion)}</span>${E.docs.has('pge-ro-' + n.id) ? `<a href="#/doc/pge-ro-${esc(n.id)}">Leer pronunciamientos →</a>` : ''}${n.pdf ? `<a href="${esc(n.pdf)}" target="_blank" rel="noopener">Abrir documento (PDF) ↗</a><a class="secundario" href="${esc(n.url)}" target="_blank" rel="noopener">Sumario ↗</a>` : `<a href="${esc(n.url)}" target="_blank" rel="noopener">Ver en Registro Oficial ↗</a>`}</div>
      </div>
      <div></div>
    </div>`;
  }

  function pintarNovedades() {
    const lista = novFiltradas();
    const cont = document.getElementById('lista-nov');
    if (!cont) return;
    const terms = norm(E.textoNov).split(/\s+/).filter(Boolean);
    const res = s => resaltar(s, terms);
    if (!lista.length) { cont.innerHTML = `<div class="vacio">${icono.buscar}<div>No hay novedades con ese filtro.</div></div>`; return; }
    cont.innerHTML = lista.slice(0, E.limiteNov).map(n => itemNovedad(n, res)).join('') +
      (lista.length > E.limiteNov ? `<button class="mas" id="mas-nov">Ver más (${lista.length - E.limiteNov} restantes)</button>` : '');
    const mas = document.getElementById('mas-nov');
    if (mas) mas.onclick = () => { E.limiteNov += 60; pintarNovedades(); };
  }

  function vistaFavoritos() {
    vista.innerHTML = `<div class="encabezado"><div><h1>Favoritos</h1><p>Los cuerpos normativos principales y los módulos temáticos.</p></div></div>
      ${tarjetasFavoritos()}
      ${E.fuentes.favoritos.some(f => botonSercop(f)) ? `<h2 class="seccion">Comprobar versión en el SERCOP</h2>
      <div class="tarjeta" style="padding:16px 18px"><p style="margin:0 0 10px;color:var(--texto-2)">Consulta desde este equipo la página oficial del SERCOP, descarga el PDF vigente y lo compara con el que tienes. Si es distinto, queda pendiente de tu verificación.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${E.fuentes.favoritos.map(f => botonSercop(f, f.sigla)).join('')}</div><div id="sercop-estado" style="margin-top:12px"></div></div>` : ''}
      <h2 class="seccion">Accesos</h2>
      <div class="chips"><a class="chip" href="#/guardados">Mis fragmentos guardados</a><a class="chip" href="#/biblioteca">Biblioteca e importación</a></div>`;
  }

  // ------------------------------------------------------------ resaltado
  function resaltar(texto, terms) {
    texto = String(texto || '');
    if (!terms || !terms.length) return esc(texto);
    const base = normLen(texto);
    const rangos = [];
    for (const t of terms) {
      if (!t) continue;
      let i = base.indexOf(t);
      while (i !== -1) { rangos.push([i, i + t.length]); i = base.indexOf(t, i + t.length); }
    }
    if (!rangos.length) return esc(texto);
    rangos.sort((a, b) => a[0] - b[0]);
    const unidos = [];
    for (const r of rangos) { const u = unidos[unidos.length - 1]; if (u && r[0] <= u[1]) u[1] = Math.max(u[1], r[1]); else unidos.push([...r]); }
    const chars = Array.from(texto);
    let out = '', pos = 0;
    for (const [a, b] of unidos) { out += esc(chars.slice(pos, a).join('')) + '<mark>' + esc(chars.slice(a, b).join('')) + '</mark>'; pos = b; }
    return out + esc(chars.slice(pos).join(''));
  }

  function terminos(q) {
    const out = [];
    String(q || '').replace(/"([^"]+)"|(\S+)/g, (_, frase, pal) => { const t = normLen(frase || pal).trim(); if (t.length > 1) out.push(t); return ''; });
    return out;
  }

  // ------------------------------------------------------------ Lector de documentos
  function favPorId(id) { return E.fuentes.favoritos.find(f => f.id === id); }

  function fuenteTexto(d) {
    return [d.titulo, d.instrumento, d.version ? 'última reforma ' + fechaLarga(d.version) : '', d.fuente].filter(Boolean).join(' · ');
  }

  function materiaDoc(id) {
    const f = E.fuentes && E.fuentes.favoritos.find(x => x.id === id);
    const m = f && f.modulo && moduloPorId(f.modulo);
    return m ? m.titulo : 'Contratación Pública';
  }

  function fragmento(d, a) {
    const reforma = (a.reformas || []).filter(r => r.aplicada).map(r => 'Texto reformado por ' + r.acuerdo + '.').join(' ');
    return {
      clave: d.id + '::' + a.id, docId: d.id, sigla: d.sigla || '', docTitulo: d.titulo, num: a.num,
      titulo: a.titulo || '', grupo: a.grupo || '', texto: a.texto, nota: reforma, fuente: fuenteTexto(d), materia: materiaDoc(d.id),
    };
  }

  function botonSercop(fav, texto) {
    if (!fav || fav.modo !== 'importar' || !/compraspublicas/.test(fav.pagina || '')) return '';
    return `<button class="btn peq" data-accion="sercop" data-fav="${esc(fav.id)}">${icono.buscar} ${esc(texto || 'Buscar versión nueva en el SERCOP')}</button>`;
  }

  function vistaDoc(id, ancla, q) {
    const fav = favPorId(id);
    const d = E.docs.get(id);
    if (fav && fav.modo === 'pronunciamientos') return vistaPGE(fav);
    if (!d) return vistaDocPendiente(fav || { id, sigla: '', titulo: 'Documento no encontrado' });
    const st = fav ? estadoFav(fav) : { alertas: [] };
    const terms = terminos(q);
    const arts = d.articulos || [];
    const grupos = [];
    for (const a of arts) { const g = grupos[grupos.length - 1]; if (!g || g.nombre !== (a.grupo || '') || (g.padre || '') !== (a.padre || '')) grupos.push({ nombre: a.grupo || '', padre: a.padre || '', capitulo: a.capitulo || '', arts: [a] }); else g.arts.push(a); }
    const nombreGrupo = g => g.nombre || (g.arts[0].id === 'preambulo' ? 'Encabezado' : 'Articulado');
    // Encabezado de Libro/Título cuando cambia (los capítulos quedan debajo).
    // Capítulo que solo contiene secciones: se muestra como encabezado sobre ellas.
    const capNuevo = (g, i) => g.capitulo && (i === 0 || (grupos[i - 1].capitulo !== g.capitulo && grupos[i - 1].nombre !== g.capitulo));
    // Partes del encabezado (capítulo › sección) que aún no se mostraron.
    const capPartes = (g, i) => {
      const prev = i > 0 ? grupos[i - 1] : null;
      const vistos = prev ? [prev.nombre, ...(prev.capitulo || '').split(' › ')] : [];
      return g.capitulo.split(' › ').filter(x => !vistos.includes(x));
    };
    const conPadre = (g, i, html) => (g.padre && (i === 0 || grupos[i - 1].padre !== g.padre) ? `<div class="indice-padre">${esc(g.padre)}</div>` : '')
      + (capNuevo(g, i) ? capPartes(g, i).map(x => `<div class="indice-cap">${esc(x)}</div>`).join('') : '') + html;
    const guardados = new Set(LS.get('guardados', []).map(g => g.clave));
    vista.innerHTML = `
      <div class="tarjeta doc-cab">
        <div class="sigla">${esc(d.sigla || (fav && fav.sigla) || 'DOCUMENTO')}</div>
        <h1>${esc(d.titulo)}</h1>
        ${d.subtitulo ? `<p>${esc(d.subtitulo)}</p>` : ''}
        <p>${esc([d.instrumento, d.version ? 'Última reforma: ' + fechaLarga(d.version) : '', d.origen === 'importado' ? 'Importado el ' + fechaCorta(d.importado) : d.origen === 'oficial' ? (d.emisorDescarga === 'Carga manual' ? 'Copia oficial compartida en todos tus equipos desde el ' : 'Descargado automáticamente ' + (d.emisorDescarga === 'Contraloría' ? 'de la Contraloría' : 'del ' + (d.emisorDescarga || 'SERCOP')) + ' el ') + fechaCorta(d.importado) : d.origen === 'norma' ? 'Incorporada el ' + fechaCorta((d.publicado || '').slice(0, 10)) + (d.estado === 'derogada' ? ' · DEROGADA' : '') : 'Actualización automática'].filter(Boolean).join(' · '))}</p>
        <div class="acciones">
          ${d.fuente ? `<a class="btn peq" href="${esc(d.fuente)}" target="_blank" rel="noopener">${icono.externo} Fuente oficial</a>` : ''}
          ${fav && fav.pagina ? `<a class="btn peq" href="${esc(fav.pagina)}" target="_blank" rel="noopener">${icono.externo} Página del emisor</a>` : ''}
          ${botonSercop(fav)}
          ${d.origen === 'importado' ? `<a class="btn peq" href="#/importar/${esc(fav ? fav.id : 'otro')}">${icono.subir} Reemplazar con versión nueva</a>` : ''}
          <button class="btn peq oro" data-accion="todo-pdf">${icono.pdf} Exportar documento</button>
        </div>
      </div>
      <div id="sercop-estado"></div>
      ${fav ? cajaPendientes(fav) : ''}
      ${fav ? historialVersiones(fav) : ''}
      ${st.alertas.length ? `<div class="alerta-caja"><b>Atención:</b> se publicaron reformas posteriores a esta versión (${esc(fechaCorta(d.version))}):<ul class="pasos">${st.alertas.slice(0, 5).map(a => `<li>${fechaCorta(a.fecha)} · ${esc(a.texto)} ${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">ver ↗</a>` : ''}</li>`).join('')}</ul>${fav && fav.modo === 'importar' && d.origen === 'oficial' ? `La app cargará sola la nueva versión en cuanto el SERCOP o la Contraloría publiquen el texto actualizado. Si ya tienes el PDF reformado, puedes <a href="#/importar/${fav.id}">importarlo ahora</a>.` : fav && fav.modo === 'importar' ? `Descarga la versión actualizada del SERCOP e impórtala de nuevo. <a href="#/importar/${fav.id}">Importar</a>` : 'La copia se actualizará automáticamente cuando la fuente oficial publique el texto.'}</div>` : ''}
      ${window.NCP.cajaNorma ? window.NCP.cajaNorma(d) : ''}
      ${d.reimportar ? `<div class="info-caja"><b>Mejoramos el índice:</b> ahora se reconocen libros, títulos, capítulos y secciones. Vuelve a importar este PDF una vez para ver el índice completo. <a href="#/importar/${esc(fav ? fav.id : 'otro')}">Importar de nuevo</a></div>` : ''}
      ${d.nota ? `<div class="info-caja">${esc(d.nota)}</div>` : ''}
      ${fav && fav.modulo && moduloPorId(fav.modulo) ? `<div class="chips" style="margin:0 0 12px"><a class="chip" href="#/modulo/${esc(fav.modulo)}">← Módulo ${esc(moduloPorId(fav.modulo).titulo)}</a></div>` : ''}
      ${(d.reformas || []).length ? `<div class="info-caja"><b>Reformas incorporadas:</b> ${d.reformas.map(r => `${esc(r.acuerdo)} (${esc((r.vigencia || []).join('; '))}) — afecta ${esc((r.normas || []).join(', '))}`).join('<br>')}</div>` : ''}
      <div class="lector">
        <button class="boton-indice" data-accion="indice" aria-label="Abrir índice">${icono.menu || '☰'}<span>Índice</span></button>
        <div class="velo-indice" data-accion="indice"></div>
        <nav class="tarjeta indice" aria-label="Índice">
          <div class="indice-cab solo-movil"><b>Índice</b><button class="btn peq" data-accion="indice">Cerrar</button></div>
          <div class="buscador" style="margin:2px 2px 10px">${icono.buscar}<input id="buscar-doc" type="search" placeholder="Buscar en este documento" value="${esc(q)}" style="font-size:15px;padding:10px 10px 10px 40px;box-shadow:none"></div>
          ${grupos.map((g, i) => conPadre(g, i, `<details class="${/^(Secci|Subsecci|Par[áa]grafo)/.test(g.nombre) ? 'sub' : ''}" ${grupos.length < 6 || i === 0 ? 'open' : ''}><summary>${esc(nombreGrupo(g))}</summary>${g.arts.map(a => `<a href="#/doc/${esc(id)}/${esc(a.id)}${q ? '?q=' + encodeURIComponent(q) : ''}"><b>${esc(a.num)}</b>${esc(a.titulo)}</a>`).join('')}</details>`)).join('')}
        </nav>
        <div id="articulos">
          ${q ? `<div class="info-caja" id="resumen-busq"></div>` : ''}
          ${grupos.map((g, i) => `${g.padre && (i === 0 || grupos[i - 1].padre !== g.padre) ? `<div class="grupo-padre">${esc(g.padre)}</div>` : ''}${capNuevo(g, i) ? capPartes(g, i).map(x => `<div class="grupo-titulo">${esc(x)}</div>`).join('') : ''}${g.nombre ? `<div class="grupo-titulo">${esc(g.nombre)}</div>` : ''}${g.arts.map(a => articuloHTML(d, a, terms, guardados)).join('')}`).join('')}
        </div>
      </div>`;
    const inp = document.getElementById('buscar-doc');
    let t;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => filtrarDoc(inp.value), 220); });
    if (q) filtrarDoc(q);
    if (ancla) requestAnimationFrame(() => { const el = document.getElementById('u-' + ancla); if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('sel'); setTimeout(() => { if (!E.seleccion.has(d.id + '::' + ancla)) el.classList.remove('sel'); }, 1600); } });
  }

  function articuloHTML(d, a, terms, guardados) {
    const clave = d.id + '::' + a.id;
    const sel = E.seleccion.has(clave);
    const ref = (a.reformas || []).map(r => `<div class="reforma"><b>${r.aplicada ? 'Texto reformado' : 'Reforma'} por ${esc(r.acuerdo)}</b> · ${esc((r.vigencia || []).join(' · '))}${r.incisoAnterior ? `<br><i>Inciso anterior:</i> ${esc(r.incisoAnterior)}` : ''}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">PDF ↗</a>` : ''}</div>`).join('');
    return `<article class="tarjeta art${sel ? ' sel' : ''}" id="u-${esc(a.id)}" data-clave="${esc(clave)}" data-n="${esc(norm(a.num + ' ' + a.titulo + ' ' + a.texto))}">
      <div class="art-cab">
        <input type="checkbox" class="check" data-accion="sel" ${sel ? 'checked' : ''} aria-label="Seleccionar ${esc(a.num)}">
        <h3><span class="num">${esc(a.num)}</span>${resaltar(a.titulo, terms)}</h3>
        <div class="art-acc">
          <button class="icono-btn ${guardados.has(clave) ? 'on' : ''}" data-accion="guardar" title="Guardar en Mis fragmentos">${icono.estrella}</button>
          <button class="icono-btn" data-accion="copiar" title="Copiar texto">${icono.copiar}</button>
          <button class="icono-btn" data-accion="pdf" title="Exportar PDF">${icono.pdf}</button>
          <button class="icono-btn" data-accion="img" title="Exportar imagen">${icono.img}</button>
        </div>
      </div>
      <div class="art-texto">${resaltar(a.texto, terms).split('\n').map(x => /^Nota:/.test(x) ? `<p class="nota-reforma">${x}</p>` : `<p>${x}</p>`).join('')}</div>
      ${ref}${(n => n ? `<div class="reforma"><b>${esc(n.titulo)}</b> · ${esc(n.texto)}${n.url ? ` <a href="${esc(n.url)}" target="_blank" rel="noopener">PDF ↗</a>` : ''}</div>` : '')(notaDe(d.id, a.id))}
    </article>`;
  }

  function filtrarDoc(q) {
    const terms = terminos(q);
    const id = ruta().partes[1];
    const d = E.docs.get(id);
    if (!d) return;
    let visibles = 0;
    const guardados = new Set(LS.get('guardados', []).map(g => g.clave));
    document.querySelectorAll('#articulos .art').forEach(el => {
      const ok = !terms.length || terms.every(t => el.dataset.n.includes(t));
      el.hidden = !ok;
      if (ok) {
        visibles++;
        const a = d.articulos.find(x => d.id + '::' + x.id === el.dataset.clave);
        if (a) el.outerHTML = articuloHTML(d, a, terms, guardados);
      }
    });
    document.querySelectorAll('#articulos .grupo-titulo').forEach(g => {
      let s = g.nextElementSibling, alguno = false;
      while (s && !s.classList.contains('grupo-titulo')) { if (!s.hidden && s.classList.contains('art')) alguno = true; s = s.nextElementSibling; }
      g.hidden = !alguno;
    });
    let res = document.getElementById('resumen-busq');
    if (terms.length) {
      if (!res) { res = document.createElement('div'); res.className = 'info-caja'; res.id = 'resumen-busq'; document.getElementById('articulos').prepend(res); }
      res.innerHTML = visibles ? `<b>${visibles}</b> ${d.tipoUnidad === 'norma' ? 'normas' : 'artículos'} contienen “${esc(q)}”.` : `Ningún artículo contiene “${esc(q)}”.`;
    } else if (res) res.remove();
  }

  function vistaDocPendiente(fav) {
    if (fav.modulo) {
      const cargando = !!(E.oficial || {})[fav.id];
      vista.innerHTML = `<div class="tarjeta doc-cab"><div class="sigla">${esc(fav.sigla)}</div><h1>${esc(fav.titulo)}</h1><p>${esc(fav.emisor || '')}</p></div>
        <div class="info-caja"><b>${cargando ? 'Cargando el texto oficial…' : 'El texto oficial llegará en la próxima actualización automática.'}</b> ${cargando ? 'La app descarga el PDF vigente y lo divide en artículos. Tarda unos segundos la primera vez; no necesitas hacer nada.' : 'La app revisa las fuentes oficiales 4 veces al día y descargará este documento sola.'}</div>
        <div class="chips"><a class="chip" href="#/modulo/${esc(fav.modulo)}">← Volver al módulo</a>${fav.pagina ? `<a class="chip" href="${esc(fav.pagina)}" target="_blank" rel="noopener">Ver la fuente oficial ↗</a>` : ''}</div>`;
      return;
    }
    vista.innerHTML = `
      <div class="tarjeta doc-cab"><div class="sigla">${esc(fav.sigla)}</div><h1>${esc(fav.titulo)}</h1>
        <p>${esc(fav.emisor || '')}</p>
        ${fav.ultimaReformaTexto ? `<p>Versión oficial más reciente conocida: ${esc(fav.ultimaReformaTexto)}</p>` : ''}
      </div>
      ${(E.oficial || {})[fav.id] ? `<div class="info-caja"><b>Cargando el texto oficial automáticamente…</b> La app descarga el PDF vigente del SERCOP y lo divide en artículos. Tarda unos segundos la primera vez; no necesitas hacer nada.</div>` : ''}
      <div class="tarjeta" style="padding:22px">
        <h2 style="margin:0 0 6px;font:600 20px var(--serif)">${(E.oficial || {})[fav.id] ? 'Si no carga, impórtalo a mano' : 'Importa el texto oficial una sola vez'}</h2>
        <p style="color:var(--texto-2);margin:0 0 12px">El portal del SERCOP solo permite descargas desde Ecuador, así que el PDF se obtiene desde tu iPad y la app lo divide en artículos para buscarlos y exportarlos. Si hay una reforma nueva, la app te avisará.</p>
        <ol class="pasos">
          <li>Toca <b>Obtener del SERCOP</b>. Si se abre el PDF, toca <b>Compartir → Guardar en Archivos</b>.</li>
          <li>Vuelve aquí y toca <b>Importar PDF</b> para elegir el archivo.</li>
        </ol>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
          ${fav.pdf ? `<button class="btn oro" data-accion="obtener" data-fav="${esc(fav.id)}">${icono.externo} Obtener del SERCOP</button>` : ''}
          ${botonSercop(fav)}
          <a class="btn primario" href="#/importar/${esc(fav.id)}">${icono.subir} Importar PDF</a>
          ${fav.pagina ? `<a class="btn" href="${esc(fav.pagina)}" target="_blank" rel="noopener">Ver página oficial</a>` : ''}
        </div>
        <div id="sercop-estado" style="margin-top:12px"></div>
      </div>
      ${cajaPendientes(fav)}${historialVersiones(fav)}`;
  }

  function resumenExtracto(n) {
    const d = E.docs.get('pge-ro-' + n.id);
    if (!d || d.tipoUnidad !== 'pronunciamiento') return '';
    const arts = d.articulos;
    return `<details class="resumen-extracto" open><summary>Ver los ${arts.length} temas consultados</summary><ul>${arts.map(a => `<li><a href="#/doc/${esc(d.id)}/${esc(a.id)}"><b>${esc(a.titulo || a.num)}</b><span>${esc([a.consultante, a.num, a.fechaOficio].filter(Boolean).join(' · '))}</span></a></li>`).join('')}</ul></details>`;
  }

  function vistaPGE(fav) {
    const pge = E.novedades.filter(n => n.categoria === 'pge');
    const extractos = pge.filter(n => /extracto/i.test(n.tipo) || /pronunciamientos/i.test(n.texto));
    const otros = pge.filter(n => !extractos.includes(n));
    const importados = [...E.docs.values()].filter(d => d.tipo === 'pge' && d.origen === 'importado');
    vista.innerHTML = `
      <div class="tarjeta doc-cab"><div class="sigla">PGE</div><h1>${esc(fav.titulo)}</h1>
        <p>La Procuraduría publica cada mes en el Registro Oficial los extractos de sus pronunciamientos (absolución de consultas).</p>
        <div class="acciones"><a class="btn peq" href="${esc(fav.pagina)}" target="_blank" rel="noopener">${icono.externo} Portal de la Procuraduría</a>
        <a class="btn peq oro" href="#/importar/pge">${icono.subir} Importar extracto en PDF</a></div>
      </div>
      <div class="info-caja">Los extractos se descargan solos del Registro Oficial y se dividen en pronunciamientos: toca <b>Leer pronunciamientos</b> para ver el tema, la entidad consultante, la consulta y el pronunciamiento completo (también aparecen en el Buscador). <b>Abrir documento (PDF)</b> abre la edición oficial completa.</div>
      ${importados.length ? `<h2 class="seccion">Extractos importados</h2><div class="tarjeta lista">${importados.map(d => `<a class="fila" href="#/doc/${esc(d.id)}" style="text-decoration:none"><div class="grow"><div class="t">${esc(d.titulo)}</div><div class="s">${(d.articulos || []).length} secciones · importado el ${fechaCorta(d.importado)}</div></div>${icono.doc}</a>`).join('')}</div>` : ''}
      <h2 class="seccion">Extractos publicados en el Registro Oficial</h2>
      <div class="tarjeta novedades">${extractos.length ? extractos.map(n => itemNovedad(n, esc) + resumenExtracto(n)).join('') : '<div class="vacio">Sin extractos registrados todavía.</div>'}</div>
      ${otros.length ? `<h2 class="seccion">Otras resoluciones de la Procuraduría</h2><div class="tarjeta novedades">${otros.slice(0, 30).map(n => itemNovedad(n, esc)).join('')}</div>` : ''}`;
  }

  // ------------------------------------------------------------ Buscador global
  function vistaBuscar(q) {
    const rapidas = E.fuentes.consultasRapidas || [];
    vista.innerHTML = `
      <div class="encabezado"><div><h1>Buscador</h1><p>Busca en la LOSNCP, el Reglamento, las NCI, los módulos de discapacidad y vivienda, los documentos importados y las novedades. Usa comillas para frases exactas.</p></div></div>
      <div class="buscador">${icono.buscar}<input id="q" type="search" placeholder="Ej.: administrador del contrato, “términos de referencia”, multas…" value="${esc(q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="chips" style="margin:14px 0 6px">${rapidas.map(r => `<button class="chip" data-q="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <div id="resultados" style="margin-top:18px"></div>`;
    const inp = document.getElementById('q');
    let t;
    const ir = v => { history.replaceState(null, '', '#/buscar?q=' + encodeURIComponent(v)); buscar(v); };
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => ir(inp.value), 250); });
    vista.querySelector('.chips').onclick = e => { const b = e.target.closest('[data-q]'); if (b) { inp.value = b.dataset.q; ir(b.dataset.q); } };
    if (q) buscar(q); else inp.focus({ preventScroll: true });
  }

  function indiceDe(d) {
    if (!d._idx) d._idx = (d.articulos || []).map(a => ({ a, t: normLen(a.titulo || ''), x: normLen(a.texto || ''), n: normLen(a.num || '') }));
    return d._idx;
  }

  function fragmentoTexto(texto, base, terms, largo = 260) {
    let pos = -1;
    for (const t of terms) { const i = base.indexOf(t); if (i !== -1 && (pos === -1 || i < pos)) pos = i; }
    const chars = Array.from(texto);
    const ini = Math.max(0, pos - 80);
    let s = chars.slice(ini, ini + largo).join('');
    return (ini > 0 ? '…' : '') + s + (ini + largo < chars.length ? '…' : '');
  }

  function buscar(q) {
    const cont = document.getElementById('resultados');
    const terms = terminos(q);
    if (!terms.length) { cont.innerHTML = ''; return; }
    const orden = ['losncp', 'rglosncp', 'nci'];
    const docs = [...E.docs.values()].sort((a, b) => (orden.indexOf(a.id) + 1 || 9) - (orden.indexOf(b.id) + 1 || 9));
    let html = '', total = 0;
    for (const d of docs) {
      const hits = [];
      for (const it of indiceDe(d)) {
        const todo = it.n + ' ' + it.t + ' ' + it.x;
        if (!terms.every(t => todo.includes(t))) continue;
        let puntos = 0;
        for (const t of terms) { if (it.t.includes(t)) puntos += 10; puntos += Math.min(8, it.x.split(t).length - 1); }
        hits.push({ it, puntos });
      }
      if (!hits.length) continue;
      hits.sort((a, b) => b.puntos - a.puntos);
      total += hits.length;
      html += `<section class="tarjeta res-grupo"><header><b>${esc(d.sigla ? d.sigla + ' · ' : '')}${esc(d.titulo)}</b><span class="cat">${hits.length} resultado${hits.length > 1 ? 's' : ''}</span></header>
        ${hits.slice(0, 25).map(({ it }) => `<a class="res" href="#/doc/${esc(d.id)}/${esc(it.a.id)}?q=${encodeURIComponent(q)}">
          <div class="t"><span class="num">${esc(it.a.num)}</span> ${resaltar(it.a.titulo, terms)}</div>
          <div class="s">${resaltar(fragmentoTexto(it.a.texto, it.x, terms), terms)}</div></a>`).join('')}
        ${hits.length > 25 ? `<a class="res" href="#/doc/${esc(d.id)}?q=${encodeURIComponent(q)}"><div class="t">Ver los ${hits.length} resultados en el documento →</div></a>` : ''}
      </section>`;
    }
    const nov = E.novedades.filter(n => { const t = normLen(`${n.codigo} ${n.texto} ${n.institucion}`); return terms.every(w => t.includes(w)); });
    if (nov.length) {
      total += nov.length;
      html += `<section class="tarjeta res-grupo"><header><b>Novedades del Registro Oficial</b><span class="cat">${nov.length}</span></header>
        <div class="novedades">${nov.slice(0, 20).map(n => itemNovedad(n, s => resaltar(s, terms))).join('')}</div></section>`;
    }
    const faltan = E.fuentes.favoritos.filter(f => f.modo === 'importar' && !E.docs.has(f.id));
    const aviso = faltan.length ? `<div class="info-caja">Aún no se incluyen ${faltan.map(f => `<a href="#/doc/${f.id}">${esc(f.sigla)}</a>`).join(' y ')} en la búsqueda: impórtalos una vez para buscarlos aquí.</div>` : '';
    cont.innerHTML = aviso + (total ? `<p style="color:var(--texto-2);margin:0 0 12px">${total} coincidencias</p>` + html
      : `<div class="vacio">${icono.buscar}<div>No hay resultados para “${esc(q)}”.</div></div>`);
  }

  // ------------------------------------------------------------ Mis fragmentos
  function vistaGuardados() {
    const lista = LS.get('guardados', []);
    const frags = lista.map(g => { const d = E.docs.get(g.docId); const a = d && d.articulos.find(x => x.id === g.id); return d && a ? { g, d, a } : null; }).filter(Boolean);
    const guardados = new Set(lista.map(g => g.clave));
    vista.innerHTML = `
      <div class="encabezado"><div><h1>Mis fragmentos</h1><p>Artículos que guardaste con la estrella para tenerlos a mano.</p>${estadoSyncHTML()}</div>
      ${frags.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-accion="guard-pdf">${icono.pdf} Todo en PDF</button><button class="btn" data-accion="guard-img">${icono.img} Todo en imagen</button></div>` : ''}</div>
      ${frags.length ? frags.map(({ d, a }) => `<div class="grupo-titulo">${esc(d.sigla || d.titulo)}</div>` + articuloHTML(d, a, [], guardados)).join('')
        : `<div class="tarjeta vacio">${icono.estrella}<div>Todavía no guardaste fragmentos.<br>Toca la estrella de cualquier artículo para guardarlo aquí.</div></div>`}`;
  }

  // ------------------------------------------------------------ Biblioteca e importación
  function vistaBiblioteca(tipoImport) {
    const importados = [...E.docs.values()].filter(d => d.origen === 'importado');
    const cge = E.contraloria.filter(c => c.contratacion);
    vista.innerHTML = `
      <div class="encabezado"><div><h1>Biblioteca</h1><p>Importa PDF oficiales, consulta la normativa vigente de la Contraloría y accede a las fuentes.</p></div></div>
      <section class="tarjeta" style="padding:22px" id="importar">
        <h2 style="margin:0 0 4px;font:600 20px var(--serif)">Importar un PDF oficial</h2>
        <p style="margin:0 0 14px;color:var(--texto-2)">El archivo se procesa en tu equipo y se divide en artículos para buscarlo y exportarlo. Si activas <a href="#compartir" onclick="document.getElementById('compartir').scrollIntoView();return false">Compartir en todos tus equipos</a>, la LOSNCP y el Reglamento que importes aparecerán también en tus otros equipos.</p>
        <div class="rejilla-2">
          <label class="campo">Documento
            <select id="imp-tipo">
              <option value="losncp">LOSNCP · Ley Orgánica del SNCP</option>
              <option value="rglosncp">RGLOSNCP · Reglamento General</option>
              <option value="pge">Pronunciamiento o extracto de la PGE</option>
              <option value="otro">Otro (resolución SERCOP, modelo de pliego, etc.)</option>
            </select></label>
          <label class="campo" id="imp-nombre-campo">Nombre para mostrar
            <input id="imp-nombre" type="text" placeholder="Ej.: Resolución R.E-SERCOP-2026-0006"></label>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
          <button class="btn primario" data-accion="elegir-pdf">${icono.subir} Elegir PDF</button>
          <button class="btn oro" data-accion="obtener" id="imp-obtener">${icono.externo} Obtener del SERCOP</button>
        </div>
        <div id="imp-estado" style="margin-top:14px"></div>
      </section>
      <a class="tarjeta fila" href="#/normas" style="text-decoration:none;margin-bottom:16px;padding:16px 18px"><div class="grow"><div class="t"><b>Normas nuevas</b></div><div class="s">Incorpora una ley, reglamento, resolución o norma técnica (PDF, escaneado, Word o texto) para todos tus equipos y para Claude.</div></div><span>→</span></a>
      ${E.acceso && E.acceso.admin ? `<a class="tarjeta fila" href="#/accesos" style="text-decoration:none;margin-bottom:16px;padding:16px 18px"><div class="grow"><div class="t"><b>Accesos de tu familia</b></div><div class="s">Autoriza o quita el acceso a cada equipo.</div></div><span class="cuenta" id="cuenta-accesos-bib"></span></a>` : ''}
      ${tarjetaCompartir()}
      <div class="tarjeta fila" style="margin-bottom:16px;padding:14px 18px"><div class="grow"><div class="t"><b>Versión de la app</b></div><div class="s" id="version-app">${VERSION_APP} · si algo nuevo no aparece, toca «Actualizar ahora».</div></div><button class="btn peq" data-accion="actualizar-app">Actualizar ahora</button></div>
      ${importados.length ? `<h2 class="seccion">Documentos importados</h2><div class="tarjeta lista">${importados.map(d => `
        <div class="fila"><div class="grow"><a class="t" href="#/doc/${esc(d.id)}" style="text-decoration:none">${esc(d.sigla ? d.sigla + ' · ' : '')}${esc(d.titulo)}</a>
        <div class="s">${(d.articulos || []).length} ${d.modo === 'paginas' ? 'páginas' : 'unidades'} · ${d.version ? 'última reforma ' + fechaCorta(d.version) + ' · ' : ''}importado el ${fechaCorta(d.importado)} · ${esc(d.archivo || '')}</div></div>
        <button class="icono-btn" data-accion="borrar-doc" data-id="${esc(d.id)}" title="Eliminar">${icono.borrar}</button></div>`).join('')}</div>` : ''}
      <h2 class="seccion">Fuentes oficiales</h2>
      <div class="tarjeta lista">${(E.fuentes.enlaces || []).map(l => `<a class="fila" href="${esc(l.url)}" target="_blank" rel="noopener" style="text-decoration:none"><div class="grow"><div class="t">${esc(l.titulo)}</div><div class="s">${esc(new URL(l.url).hostname)}</div></div>${icono.externo}</a>`).join('')}</div>
      <h2 class="seccion">Contraloría · normativa vigente relacionada <span class="cuenta">${cge.length}</span></h2>
      <div class="buscador" style="margin-bottom:12px">${icono.buscar}<input id="txt-cge" type="search" placeholder="Filtrar acuerdos, reglamentos, instructivos…" autocomplete="off"></div>
      <div class="tarjeta lista" id="lista-cge"></div>`;
    const sel = document.getElementById('imp-tipo');
    if (tipoImport && [...sel.options].some(o => o.value === tipoImport)) sel.value = tipoImport;
    const ajustar = () => {
      const f = favPorId(sel.value);
      document.getElementById('imp-nombre-campo').style.display = ['otro', 'pge'].includes(sel.value) ? '' : 'none';
      const ob = document.getElementById('imp-obtener');
      ob.style.display = f && f.pdf ? '' : 'none'; ob.dataset.fav = sel.value;
    };
    sel.onchange = ajustar; ajustar();
    const pintarCGE = (q) => {
      const terms = terminos(q);
      const l = cge.filter(c => !terms.length || terms.every(t => normLen(c.partes.map(p => p.acuerdo + ' ' + p.descripcion).join(' ')).includes(t)));
      document.getElementById('lista-cge').innerHTML = l.map(c => `<div class="fila"><div class="grow">${c.partes.map((p, i) => `<div style="${i ? 'margin-top:8px;padding-top:8px;border-top:1px dashed var(--borde)' : ''}"><div class="t">${resaltar(p.acuerdo, terms)} <span class="cat" style="--c:var(--cat-cge)">${esc(p.tipo)} ${esc(p.anio)}</span></div><div class="s" style="color:var(--texto)">${resaltar(p.descripcion, terms)}</div><div class="s">${esc((p.vigencia || []).join(' · '))}</div></div>`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:6px">${c.enlaces.slice(0, 3).map((u, i) => `<a class="btn peq" href="${esc(u)}" target="_blank" rel="noopener">${icono.pdf} PDF${c.enlaces.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}</div></div>`).join('') || '<div class="vacio">Sin resultados</div>';
    };
    pintarCGE('');
    document.getElementById('txt-cge').addEventListener('input', e => pintarCGE(e.target.value));
    if (tipoImport) document.getElementById('importar').scrollIntoView({ block: 'start' });
  }

  async function procesarPDF(datos, nombreArchivo) {
    E.pdfPendiente = datos.slice(); // pdf.js puede transferir el búfer original al worker
    const tipo = (document.getElementById('imp-tipo') || {}).value || E.importPendiente || 'otro';
    const nombre = ((document.getElementById('imp-nombre') || {}).value || '').trim();
    const est = document.getElementById('imp-estado');
    const pintar = h => { if (est) est.innerHTML = h; };
    pintar(`<div>Leyendo <b>${esc(nombreArchivo)}</b>…</div><div class="progreso"><div id="imp-barra"></div></div>`);
    try {
      const paginas = await Importador.leerPDF(datos, p => { const b = document.getElementById('imp-barra'); if (b) b.style.width = Math.round(p * 100) + '%'; });
      const { unidades, modo } = Importador.dividir(paginas);
      const ref = Importador.detectarReforma(paginas);
      const fav = favPorId(tipo);
      const id = fav && fav.modo === 'importar' ? fav.id : (tipo === 'pge' ? 'pge-' : 'imp-') + Date.now().toString(36);
      const doc = {
        id, tipo, origen: 'importado', modo,
        sigla: fav && fav.modo === 'importar' ? fav.sigla : tipo === 'pge' ? 'PGE' : '',
        titulo: fav && fav.modo === 'importar' ? fav.titulo : (nombre || nombreArchivo.replace(/\.pdf$/i, '')),
        instrumento: fav && fav.modo === 'importar' ? fav.emisor : '',
        version: ref.fecha || '', versionTexto: ref.fragmento,
        fuente: fav && fav.pdf ? fav.pdf : '', archivo: nombreArchivo,
        importado: hoyISO(), formato: Importador.FORMATO, paginas, articulos: unidades, tipoUnidad: modo === 'paginas' ? 'pagina' : 'articulo',
      };
      E.docPendiente = doc;
      const advert = fav && fav.ultimaReforma && doc.version && doc.version < fav.ultimaReforma
        ? `<div class="alerta-caja">Este PDF tiene última reforma ${fechaCorta(doc.version)}, pero existe una más reciente (${esc(fav.ultimaReformaTexto)}). Te recomendamos descargar la versión actualizada.</div>` : '';
      pintar(`${advert}<div class="info-caja"><b>${esc(doc.titulo)}</b><br>
        Se reconocieron <b>${unidades.length}</b> ${modo === 'paginas' ? 'páginas (no se detectaron artículos)' : 'artículos y disposiciones'} en ${paginas.length} páginas.<br>
        <label class="campo" style="margin-top:10px;max-width:280px">Fecha de última reforma ${ref.fecha ? '(detectada)' : '(no detectada, indícala)'}
        <input type="date" id="imp-fecha" value="${esc(doc.version)}"></label>
        ${unidades.slice(0, 3).map(u => `<div style="margin-top:8px;font-size:14px"><b>${esc(u.num)}</b> ${esc(u.titulo)} — ${esc(u.texto.slice(0, 120))}…</div>`).join('')}
        <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button class="btn primario" data-accion="confirmar-import">Guardar en la app</button><button class="btn" data-accion="cancelar-import">Cancelar</button></div></div>`);
    } catch (e) {
      console.error(e);
      pintar(`<div class="alerta-caja">No se pudo leer el PDF: ${esc(e.message || e)}. Verifica que sea un PDF con texto (no escaneado).</div>`);
    }
  }

  async function confirmarImport() {
    const doc = E.docPendiente; if (!doc) return;
    const f = document.getElementById('imp-fecha');
    if (f) doc.version = f.value || '';
    try { await BD.guardar(doc); } catch (e) { aviso('No se pudo guardar en el dispositivo: ' + e.message); return; }
    delete doc._idx;
    E.docs.set(doc.id, doc);
    E.docPendiente = null;
    pintarMenu();
    aviso('Documento guardado: ' + doc.titulo);
    location.hash = '#/doc/' + doc.id;
    const bytes = E.pdfPendiente; E.pdfPendiente = null;
    const fav = favPorId(doc.id);
    if (fav && fav.modo === 'importar' && bytes) {
      if (!LS.get('tokenGitHub', '')) {
        setTimeout(() => aviso('Guardado solo en este equipo. Para tenerlo en todos tus equipos, activa “Compartir en todos tus equipos” en Biblioteca.', 7000), 2500);
        return;
      }
      try {
        const sha = await sha256(bytes);
        const conocida = versionesDe(doc.id).find(v => v.sha256 === sha) || ((E.oficial || {})[doc.id] || {}).sha256 === sha;
        if (conocida) { setTimeout(() => aviso('Este PDF ya está registrado en todos tus equipos.', 5000), 2500); return; }
        aviso('Enviando a todos tus equipos…', 4000);
        const desdeSercop = E.pdfSercop && E.pdfSercop.sha === sha;
        await subirAlRepositorio(bytes, doc.id, desdeSercop
          ? { origen: 'SERCOP (consulta desde el equipo)', url: E.pdfSercop.elegido.url, nombre: E.pdfSercop.elegido.nombre, sha256: sha }
          : { origen: 'Carga manual', nombre: doc.archivo, url: '', sha256: sha });
        aviso(versionesDe(doc.id).length ? 'Enviado a revisión: aparecerá como versión pendiente para que la verifiques.' : 'Listo: en unos minutos estará en todos tus equipos.', 7000);
      } catch (e) { aviso('No se pudo compartir: ' + e.message, 8000); }
    }
  }

  // ------------------------------------------------------------ compartir PDF entre equipos (GitHub)
  // El PDF se guarda en data/subir/ del repositorio; la actualización automática lo reconoce,
  // lo compara con las fuentes oficiales y publica la versión más reciente para todos los equipos.
  function repositorio() {
    if (E.fuentes.repositorio) return E.fuentes.repositorio;
    const usuario = location.hostname.split('.')[0], repo = location.pathname.split('/').filter(Boolean)[0];
    return usuario && repo ? usuario + '/' + repo : '';
  }

  async function llamarGitHub(ruta, opciones = {}) {
    const token = LS.get('tokenGitHub', '');
    const { permitir404, conflicto, ...resto } = opciones;
    const r = await fetch('https://api.github.com/' + ruta, {
      ...resto, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', ...(opciones.headers || {}) },
    });
    if (r.status === 401) throw new Error('el permiso de GitHub no es válido o venció. Revísalo en Biblioteca.');
    if (r.status === 404 && permitir404) return null;
    if (conflicto && (r.status === 409 || r.status === 422)) throw Object.assign(new Error('conflicto de versiones'), { conflicto: true });
    if (r.status === 403 || r.status === 404) throw new Error('el permiso de GitHub no tiene acceso de escritura a este repositorio.');
    if (!r.ok) throw new Error('GitHub respondió ' + r.status);
    return r.json();
  }

  // Junto al PDF va un .json con los datos de la consulta (origen, URL, nombre, fecha),
  // que la actualización automática guarda en el historial de versiones.
  async function subirAlRepositorio(bytes, id, meta = {}) {
    const base = `data/subir/${id}-${new Date().toISOString().replace(/[^\d]/g, '').slice(0, 14)}`;
    const datos = { documento: id, origen: 'Carga manual', consultado: new Date().toISOString(), ...meta };
    await llamarGitHub(`repos/${repositorio()}/contents/${base}.json`, {
      method: 'PUT',
      body: JSON.stringify({ message: `Datos de consulta de ${id.toUpperCase()}`, content: await textoA64(JSON.stringify(datos, null, 1)) }),
    });
    return llamarGitHub(`repos/${repositorio()}/contents/${base}.pdf`, {
      method: 'PUT',
      body: JSON.stringify({ message: `Subir ${id.toUpperCase()} desde la app (${datos.origen})`, content: await aBase64(bytes) }),
    });
  }

  async function probarGitHub() {
    const info = await llamarGitHub('repos/' + repositorio());
    if (!info.permissions || !info.permissions.push) throw new Error('el permiso no permite subir archivos (Contents: Read and write).');
    return info;
  }

  function tarjetaCompartir() {
    const activo = !!LS.get('tokenGitHub', '');
    return `<section class="tarjeta" style="padding:22px" id="compartir">
      <h2 style="margin:0 0 4px;font:600 20px var(--serif)">Compartir en todos tus equipos</h2>
      ${activo
        ? `<p style="margin:0 0 12px;color:var(--texto-2)"><span class="etiqueta ok">Activado en este equipo</span> Cuando importes la LOSNCP o el Reglamento, el PDF se publica solo y aparece en tu iPad, iPhone y computador en unos minutos. Mis fragmentos también se sincronizan.</p>
           ${estadoSyncHTML()}
           <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-accion="gh-probar">Probar conexión</button><button class="btn" data-accion="gh-quitar">Desactivar en este equipo</button></div>`
        : `<p style="margin:0 0 10px;color:var(--texto-2)">Para que la app pueda publicar los PDF que importes, dale un permiso de GitHub limitado a este repositorio. Se hace una sola vez por equipo:</p>
           <ol class="pasos">
             <li>Abre <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Nuevo token</a> (inicia sesión si te lo pide).</li>
             <li><b>Token name:</b> Normativa CP. <b>Expiration:</b> la más larga que permita (puedes renovarlo cuando venza).</li>
             <li><b>Repository access:</b> <i>Only select repositories</i> → elige <b>${esc(repositorio().split('/')[1] || 'IPAD')}</b>${E.fuentes.repositorioDatos ? ` y <b>${esc(E.fuentes.repositorioDatos.split('/')[1])}</b> (privado, para Mis fragmentos)` : ''}.</li>
             <li><b>Permissions → Repository permissions → Contents:</b> <i>Read and write</i>.</li>
             <li>Toca <b>Generate token</b>, cópialo y pégalo aquí.</li>
           </ol>
           <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px"><input id="gh-token" type="password" autocomplete="off" placeholder="github_pat_…" style="flex:1;min-width:220px;padding:10px 12px;border-radius:10px;border:1px solid var(--borde);background:var(--papel);font-size:16px"><button class="btn primario" data-accion="gh-guardar">Activar</button></div>
           <p style="margin:10px 0 0;font-size:13px;color:var(--texto-2)">El permiso se guarda solo en este equipo y únicamente puede modificar archivos de este repositorio.</p>`}
      <div id="gh-estado" style="margin-top:10px"></div>
    </section>`;
  }

  async function obtenerOficial(favId) {
    const fav = favPorId(favId);
    if (!fav || !fav.pdf) return;
    aviso('Descargando del SERCOP…', 4000);
    try {
      const r = await fetch(fav.pdf, { mode: 'cors' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const datos = new Uint8Array(await r.arrayBuffer());
      if (!location.hash.startsWith('#/importar')) { location.hash = '#/importar/' + favId; await new Promise(r2 => setTimeout(r2, 50)); }
      await procesarPDF(datos, fav.pdf.split('/').pop());
    } catch {
      // El portal no permite la descarga directa desde otra página: se abre el PDF para guardarlo.
      window.open(fav.pdf, '_blank', 'noopener');
      aviso('Se abrió el PDF oficial. Guárdalo en Archivos y luego toca “Importar PDF”.', 6000);
    }
  }

  // ------------------------------------------------------------ versión nueva desde el SERCOP (consulta desde el equipo)
  // El portal del SERCOP solo responde a conexiones desde Ecuador: el servidor de actualización
  // no llega, pero tu iPhone sí. Este botón consulta la página oficial desde el propio equipo,
  // descarga el PDF marcado como vigente, calcula su SHA-256 y, si es nuevo, lo envía al
  // repositorio como versión PENDIENTE de verificación (no reemplaza a la vigente).
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  async function sha256(bytes) { return hex(await crypto.subtle.digest('SHA-256', bytes)); }

  function versionesDe(id) { return ((E.versiones || {})[id] || []).slice(); }

  function elegirPdfVigente(html, base, patron) {
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const re = patron ? new RegExp(patron, 'i') : /\.pdf$/i;
    const cands = [];
    for (const a of dom.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(a.getAttribute('href'), base).href; } catch { continue; }
      if (!/\.pdf(\?|$)/i.test(url)) continue;
      const nombre = decodeURIComponent(url.split('?')[0].split('/').pop());
      if (!re.test(nombre)) continue;
      const bloque = a.closest('tr, li, article, .elementor-widget-container, div') || a;
      const ctx = norm(bloque.textContent || '');
      const fecha = (url.match(/\/uploads\/(\d{4})\/(\d{2})\//) || []).slice(1).join('-');
      cands.push({ url, nombre, vigente: /vigente/.test(ctx) && !/derogad/.test(ctx), derogado: /derogad/.test(ctx), fecha });
    }
    if (!cands.length) return null;
    cands.sort((x, y) => (y.vigente - x.vigente) || (x.derogado - y.derogado) || (y.fecha || '').localeCompare(x.fecha || ''));
    return cands[0];
  }

  async function aBase64(bytes) {
    return new Promise((ok, mal) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(',')[1]);
      fr.onerror = () => mal(fr.error);
      fr.readAsDataURL(new Blob([bytes]));
    });
  }
  const textoA64 = s => aBase64(new TextEncoder().encode(s));
  const b64ATexto = b => new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, '')), c => c.charCodeAt(0)));

  async function buscarEnSercop(favId) {
    const fav = favPorId(favId);
    const est = document.getElementById('sercop-estado');
    const pintar = h => { if (est) est.innerHTML = h; };
    if (!fav) return;
    pintar(`<div class="info-caja">Consultando la página oficial del SERCOP desde este equipo…</div>`);
    let elegido = null, bytes = null, paso = 'página';
    try {
      try {
        const r = await fetch(fav.pagina, { mode: 'cors', cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        elegido = elegirPdfVigente(await r.text(), fav.pagina, fav.patronPdf);
      } catch (e) { console.warn('SERCOP página', e); }
      if (!elegido && fav.pdf) elegido = { url: fav.pdf, nombre: fav.pdf.split('/').pop(), vigente: false, conocido: true };
      if (!elegido) throw new Error('no se encontró el enlace al PDF');
      paso = 'PDF';
      pintar(`<div class="info-caja">Descargando <b>${esc(elegido.nombre)}</b>…</div>`);
      const r2 = await fetch(elegido.url, { mode: 'cors', cache: 'no-store' });
      if (!r2.ok) throw new Error('HTTP ' + r2.status);
      bytes = new Uint8Array(await r2.arrayBuffer());
      if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw new Error('la respuesta no es un PDF');
    } catch (e) {
      console.warn('SERCOP', e);
      pintar(`<div class="alerta-caja"><b>El navegador no permitió descargar el ${paso} automáticamente</b> (${esc(e.message || e)}). El portal del SERCOP bloquea las descargas hechas desde otra página.
        <ol class="pasos"><li>Toca <b>Abrir el PDF del SERCOP</b> y guárdalo con <b>Compartir → Guardar en Archivos</b>.</li><li>Vuelve y toca <b>Importar PDF</b>: la app lo compara con la versión vigente y, si es distinto, lo envía a revisión.</li></ol>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn peq oro" href="${esc((elegido && elegido.url) || fav.pdf || fav.pagina)}" target="_blank" rel="noopener">${icono.externo} Abrir el PDF del SERCOP</a><a class="btn peq" href="${esc(fav.pagina)}" target="_blank" rel="noopener">Página oficial</a><a class="btn peq primario" href="#/importar/${esc(fav.id)}">${icono.subir} Importar PDF</a></div></div>`);
      return;
    }
    const sha = await sha256(bytes);
    const conocida = versionesDe(fav.id).find(v => v.sha256 === sha) || ((E.oficial || {})[fav.id] && E.oficial[fav.id].sha256 === sha ? { estado: 'vigente' } : null);
    const cuando = new Date().toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
    const det = `<div class="s" style="font-size:13px;color:var(--texto-2);margin-top:6px;word-break:break-all">${esc(elegido.nombre)} · ${(bytes.length / 1024).toFixed(0)} KB · SHA-256 ${sha.slice(0, 16)}… · consultado ${esc(cuando)}${elegido.vigente ? ' · marcado como vigente en el portal' : ''}</div>`;
    if (conocida) {
      const txt = { vigente: 'Es la misma versión que ya tienes como vigente. No hay cambios.', pendiente: 'Esta versión ya está registrada y pendiente de tu verificación (mira el aviso de arriba).', anterior: 'Es una versión anterior que ya fue reemplazada.', descartada: 'Esta versión fue descartada anteriormente.' }[conocida.estado] || 'Esta versión ya está registrada.';
      pintar(`<div class="info-caja"><b>${esc(txt)}</b>${det}</div>`);
      return;
    }
    E.pdfSercop = { bytes, fav: fav.id, sha, elegido };
    if (!LS.get('tokenGitHub', '')) {
      pintar(`<div class="alerta-caja"><b>El SERCOP publica un PDF distinto al vigente.</b>${det}
        <p style="margin:8px 0 0">Para registrarlo en todos tus equipos activa <a href="#/biblioteca">Compartir en todos tus equipos</a>. También puedes verlo solo en este equipo.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn peq" data-accion="sercop-local">Ver en este equipo</button></div></div>`);
      return;
    }
    try {
      pintar(`<div class="info-caja">Versión nueva detectada. Enviándola a revisión…${det}</div>`);
      await subirAlRepositorio(bytes, fav.id, { origen: 'SERCOP (consulta desde el equipo)', url: elegido.url, nombre: elegido.nombre, consultado: new Date().toISOString(), sha256: sha });
      pintar(`<div class="alerta-caja"><b>Versión nueva enviada a revisión.</b> En unos minutos aparecerá aquí como <i>pendiente</i>, con su fecha de reforma, los datos de vigencia y las publicaciones del Registro Oficial relacionadas, para que la marques como verificada. Mientras tanto se sigue usando la versión vigente.${det}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><a class="btn peq" href="${esc(elegido.url)}" target="_blank" rel="noopener">${icono.externo} Ver PDF oficial</a><button class="btn peq" data-accion="sercop-local">Ver ya en este equipo (sin verificar)</button></div></div>`);
    } catch (e) {
      pintar(`<div class="alerta-caja">Se descargó la versión nueva, pero no se pudo enviar: ${esc(e.message)}${det}<div style="margin-top:10px"><button class="btn peq" data-accion="sercop-local">Ver en este equipo</button></div></div>`);
    }
  }

  // ------------------------------------------------------------ revisión de versiones (administrador)
  async function leerJSONRepo(repo, ruta) {
    const r = await llamarGitHub(`repos/${repo}/contents/${ruta}`, { permitir404: true });
    if (!r) return { datos: null, sha: null };
    return { datos: JSON.parse(b64ATexto(r.content || '') || 'null'), sha: r.sha };
  }

  async function escribirJSONRepo(repo, ruta, mezclar, mensaje) {
    for (let intento = 0; intento < 3; intento++) {
      const { datos, sha } = await leerJSONRepo(repo, ruta);
      const nuevo = mezclar(datos);
      if (nuevo === null) return datos;
      try {
        await llamarGitHub(`repos/${repo}/contents/${ruta}`, {
          method: 'PUT', conflicto: true,
          body: JSON.stringify({ message: mensaje, content: await textoA64(JSON.stringify(nuevo, null, 1) + '\n'), ...(sha ? { sha } : {}) }),
        });
        return nuevo;
      } catch (e) { if (e.conflicto && intento < 2) continue; throw e; }
    }
  }

  async function decidirVersion(favId, sha, accion) {
    if (!LS.get('tokenGitHub', '')) { aviso('Activa “Compartir en todos tus equipos” en Biblioteca para poder verificar versiones.', 7000); location.hash = '#/biblioteca'; return; }
    const v = versionesDe(favId).find(x => x.sha256 === sha);
    const pregunta = accion === 'verificar'
      ? '¿Confirmas que revisaste el documento oficial y que esta versión es la vigente? Pasará a usarse en todos tus equipos y la actual quedará como versión anterior.'
      : '¿Descartar esta versión? La vigente se mantiene sin cambios.';
    if (!confirm(pregunta)) return;
    try {
      await escribirJSONRepo(repositorio(), 'data/aprobaciones.json', d => ({ ...(d || {}), [sha]: { accion, fecha: new Date().toISOString(), documento: favId, archivo: v ? v.archivo : '' } }),
        `${accion === 'verificar' ? 'Verificar' : 'Descartar'} versión ${sha.slice(0, 10)} de ${favId.toUpperCase()}`);
      E.decisiones = { ...(E.decisiones || {}), [sha]: accion };
      aviso(accion === 'verificar' ? 'Versión verificada. En unos minutos se aplicará en todos tus equipos.' : 'Versión descartada.', 6000);
      render();
    } catch (e) { aviso('No se pudo registrar: ' + e.message, 8000); }
  }

  function cajaPendientes(fav) {
    const vs = versionesDe(fav.id);
    const vig = vs.find(v => v.estado === 'vigente');
    const pend = vs.filter(v => v.estado === 'pendiente');
    if (!pend.length) return '';
    return pend.map(p => {
      const dec = (E.decisiones || {})[p.sha256];
      const ro = (p.ro || []).slice(0, 5);
      return `<div class="alerta-caja revision"><b>Versión nueva pendiente de verificación</b> · detectada el ${fechaCorta(p.detectado)} (${esc(p.origen || 'origen no indicado')})
        <ul class="pasos">
          <li><b>Archivo:</b> ${esc(p.nombre || p.archivo.split('/').pop())} · ${(p.bytes / 1024).toFixed(0)} KB</li>
          <li><b>Última reforma que declara:</b> ${p.reforma ? fechaLarga(p.reforma) : 'no detectada'}${vig ? ` (vigente actual: ${vig.reforma ? fechaLarga(vig.reforma) : 'sin fecha'})` : ''}</li>
          ${p.vigencia ? `<li><b>Datos de vigencia:</b> ${esc(p.vigencia)}</li>` : ''}
          <li><b>SHA-256:</b> <code>${esc(p.sha256.slice(0, 20))}…</code>${vig ? ` · vigente <code>${esc(vig.sha256.slice(0, 20))}…</code>` : ''}</li>
          ${p.url ? `<li><b>Fuente:</b> <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(new URL(p.url).hostname)} ↗</a> · consultado ${fechaCorta(p.consultado)}</li>` : ''}
          <li><b>Registro Oficial:</b> ${ro.length ? ro.map(n => `${n.coincide ? '<span class="etiqueta ok">coincide</span> ' : ''}${fechaCorta(n.fecha)} · ${esc(n.edicion)} — ${esc(n.texto.slice(0, 120))} <a href="${esc(n.url)}" target="_blank" rel="noopener">ver ↗</a>`).join('<br>') : 'sin publicaciones relacionadas en las novedades recientes'}</li>
        </ul>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn peq" href="${esc(p.archivo)}" target="_blank" rel="noopener">${icono.pdf} PDF nuevo</a>
          ${vig ? `<a class="btn peq" href="${esc(vig.archivo)}" target="_blank" rel="noopener">${icono.pdf} PDF vigente</a>` : ''}
          ${dec ? `<span class="etiqueta ok">${dec === 'verificar' ? 'Verificada: se aplicará en unos minutos' : 'Descartada'}</span>`
            : `<button class="btn peq primario" data-accion="ver-verificar" data-fav="${esc(fav.id)}" data-sha="${esc(p.sha256)}">Marcar como verificada</button><button class="btn peq" data-accion="ver-descartar" data-fav="${esc(fav.id)}" data-sha="${esc(p.sha256)}">Descartar</button>`}
        </div></div>`;
    }).join('');
  }

  function historialVersiones(fav) {
    const vs = versionesDe(fav.id).sort((a, b) => (b.detectado || '').localeCompare(a.detectado || ''));
    if (!vs.length) return '';
    const etq = { vigente: 'ok', pendiente: 'alerta', anterior: 'pend', descartada: 'pend' };
    return `<details class="tarjeta historial"><summary>Historial de versiones (${vs.length})</summary>
      <div class="lista">${vs.map(v => `<div class="fila"><div class="grow">
        <div class="t"><span class="etiqueta ${etq[v.estado] || 'pend'}">${esc(v.estado)}</span> ${v.reforma ? 'Reforma ' + fechaCorta(v.reforma) : 'Sin fecha de reforma'}</div>
        <div class="s">${esc(v.origen || '')} · consultado ${fechaCorta(v.consultado)} · detectado ${fechaCorta(v.detectado)}${v.ultima_consulta ? ' · última comprobación ' + fechaCorta(v.ultima_consulta) : ''}</div>
        <div class="s" style="word-break:break-all">${esc(v.nombre || '')} · SHA-256 ${esc(v.sha256.slice(0, 16))}…${v.vigencia ? ' · ' + esc(v.vigencia) : ''}</div>
      </div><div style="display:flex;flex-direction:column;gap:6px"><a class="btn peq" href="${esc(v.archivo)}" target="_blank" rel="noopener">${icono.pdf} PDF</a>${v.url ? `<a class="btn peq" href="${esc(v.url)}" target="_blank" rel="noopener">Fuente</a>` : ''}</div></div>`).join('')}</div></details>`;
  }

  // ------------------------------------------------------------ Mis fragmentos en todos los equipos
  // Se guardan en un repositorio PRIVADO aparte (fuentes.repositorioDatos), con el mismo permiso
  // de GitHub. Fusión sin pérdidas: cada fragmento lleva su fecha de cambio y los borrados dejan
  // una marca, así gana el cambio más reciente aunque hayas usado dos equipos sin conexión.
  const RUTA_FRAGS = 'fragmentos.json';
  E.sync = { estado: 'apagado', mensaje: '' };

  function marcarCambioFragmentos(clave, borrado) {
    const t = new Date().toISOString();
    const borr = LS.get('guardadosBorrados', {});
    if (borrado) borr[clave] = t; else delete borr[clave];
    LS.set('guardadosBorrados', borr);
    clearTimeout(E._tSync);
    E._tSync = setTimeout(sincronizarFragmentos, 1500);
    return t;
  }

  function fusionarFragmentos(a, b) {
    const items = new Map(), borr = { ...(a.borrados || {}) };
    for (const [k, t] of Object.entries(b.borrados || {})) if (!borr[k] || t > borr[k]) borr[k] = t;
    for (const g of [...(a.guardados || []), ...(b.guardados || [])]) {
      const t = g.t || g.fecha || '';
      const prev = items.get(g.clave);
      if (!prev || t > (prev.t || prev.fecha || '')) items.set(g.clave, { ...g, t });
    }
    const guardados = [...items.values()].filter(g => !(borr[g.clave] && borr[g.clave] >= g.t))
      .sort((x, y) => (y.t || '').localeCompare(x.t || ''));
    for (const k of Object.keys(borr)) if (items.has(k) && items.get(k).t > borr[k]) delete borr[k];
    return { guardados, borrados: borr };
  }

  async function sincronizarFragmentos() {
    const repo = E.fuentes.repositorioDatos;
    if (!repo || !LS.get('tokenGitHub', '') || !navigator.onLine) { E.sync = { estado: 'apagado', mensaje: '' }; return; }
    if (E._sincronizando) { E._otraVez = true; return; }
    E._sincronizando = true;
    try {
      const local = { guardados: LS.get('guardados', []), borrados: LS.get('guardadosBorrados', {}) };
      let resultado = null;
      await escribirJSONRepo(repo, RUTA_FRAGS, remoto => {
        resultado = fusionarFragmentos(local, remoto || {});
        const igual = remoto && JSON.stringify(fusionarFragmentos(remoto, {})) === JSON.stringify(resultado);
        return igual ? null : { ...resultado, actualizado: new Date().toISOString() };
      }, 'Sincronizar Mis fragmentos');
      // Solo se aplica lo remoto si no hubo cambios locales mientras tanto.
      if (resultado && JSON.stringify(LS.get('guardados', [])) === JSON.stringify(local.guardados)) {
        const antes = JSON.stringify(local.guardados);
        LS.set('guardados', resultado.guardados); LS.set('guardadosBorrados', resultado.borrados);
        if (antes !== JSON.stringify(resultado.guardados) && ['guardados', 'doc'].includes(ruta().partes[0])) render();
      }
      E.sync = { estado: 'ok', mensaje: 'Sincronizado ' + new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) };
    } catch (e) {
      console.warn('Sincronizar fragmentos', e);
      E.sync = { estado: 'error', mensaje: /acceso|permiso/.test(e.message) ? `El permiso de GitHub no incluye el repositorio privado ${repo.split('/')[1]}. Edítalo en GitHub y agrégalo (Contents: Read and write).` : 'No se pudo sincronizar: ' + e.message };
    } finally {
      E._sincronizando = false;
      const est = document.getElementById('sync-estado'); if (est) est.outerHTML = estadoSyncHTML();
      if (E._otraVez) { E._otraVez = false; setTimeout(sincronizarFragmentos, 300); }
    }
  }

  function estadoSyncHTML() {
    const repo = E.fuentes.repositorioDatos;
    if (!repo) return '<span id="sync-estado"></span>';
    if (!LS.get('tokenGitHub', '')) return `<p id="sync-estado" class="sync-estado">Solo en este equipo. <a href="#/biblioteca">Activa “Compartir en todos tus equipos”</a> para verlos también en tu iPhone, iPad y computador.</p>`;
    if (E.sync.estado === 'error') return `<p id="sync-estado" class="sync-estado error">${esc(E.sync.mensaje)}</p>`;
    return `<p id="sync-estado" class="sync-estado">${E.sync.estado === 'ok' ? '✓ ' + esc(E.sync.mensaje) + ' · en todos tus equipos' : 'Sincronizando con tus equipos…'}</p>`;
  }

  // ------------------------------------------------------------ Portero: acceso solo a equipos autorizados
  // Cuando la app se sirve desde el portero (Cloudflare), cada equipo debe estar autorizado por el
  // administrador. Aquí se comprueba al abrir y, para el administrador, se ofrece el panel «Accesos».
  E.acceso = null;
  const conPortero = () => !/github\.io$/.test(location.hostname) && location.protocol !== 'file:';

  async function borrarCopiaLocal() {
    try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* */ }
    try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* */ }
    try { indexedDB.deleteDatabase('normativa-cp'); } catch { /* */ }
    try { Object.keys(localStorage).filter(k => k.startsWith('ncp.')).forEach(k => localStorage.removeItem(k)); } catch { /* */ }
  }

  async function verificarAcceso() {
    if (!conPortero()) return true;
    let est;
    try {
      const r = await fetch('/_acceso/estado', { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) return true;
      est = await r.json();
    } catch { return true; } // sin conexión: se usa la copia guardada
    if (est.estado === 'autorizado') {
      E.acceso = est;
      if (est.admin) {
        document.getElementById('menu-accesos').hidden = false;
        document.getElementById('tab-accesos').hidden = false;
        const token = LS.get('tokenGitHub', '');
        if (!est.repositorioConectado && token) llamarPortero('admin/github', { token }).catch(() => {});
        contarSolicitudes();
      }
      return true;
    }
    if (est.estado === 'revocado' || est.estado === 'rechazado') await borrarCopiaLocal();
    location.replace('/_acceso/?volver=' + encodeURIComponent(location.pathname + location.search + location.hash));
    return false;
  }

  // Dirección anterior (github.io): se trasladan los datos de este navegador a la nueva dirección.
  async function mudarseSiCorresponde() {
    const nueva = (E.fuentes.direccion || '').replace(/\/$/, '');
    if (!nueva || !/github\.io$/.test(location.hostname)) return false;
    vista.innerHTML = `<div class="tarjeta" style="padding:24px;max-width:520px;margin:40px auto;text-align:center"><h2 style="font:600 22px var(--serif);margin:0 0 8px">La app cambió de dirección</h2><p style="color:var(--texto-2)">Te llevamos a la nueva dirección con tus fragmentos, consultas y ajustes de este equipo…</p></div>`;
    let destino = nueva + '/_acceso/?volver=' + encodeURIComponent('/' + location.hash);
    try {
      const datos = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); datos[k] = localStorage.getItem(k); }
      const r = await fetch(nueva + '/_acceso/migrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ datos }) });
      if (r.ok) destino += '#migrar=' + (await r.json()).id;
    } catch (e) { console.warn('Traslado', e); }
    location.replace(destino);
    return true;
  }

  async function llamarPortero(ruta, datos) {
    const r = await fetch('/_acceso/' + ruta, datos ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos), credentials: 'same-origin' } : { cache: 'no-store', credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'el portero respondió ' + r.status);
    return j;
  }

  const VERSION_APP = 'Versión 40 (28-dic-2026)';

  function cajaSolicitudes() {
    const n = E.solicitudes || 0;
    return n ? `<a class="alerta-caja" href="#/accesos" style="display:block;text-decoration:none;color:inherit"><b>${n === 1 ? '1 equipo pide' : n + ' equipos piden'} acceso a la app.</b> Toca aquí para autorizarlo o rechazarlo.</a>` : '';
  }

  async function contarSolicitudes() {
    try {
      const { equipos } = await llamarPortero('admin/lista');
      const n = equipos.filter(e => e.estado === 'pendiente').length;
      E.solicitudes = n;
      for (const idc of ['cuenta-accesos', 'cuenta-accesos-tab', 'cuenta-accesos-bib']) { const c = document.getElementById(idc); if (c) { c.hidden = !n; c.textContent = n; } }
      const caja = document.getElementById('aviso-solicitudes'); if (caja) caja.innerHTML = cajaSolicitudes();
      if (n && !E._avisoAccesos) { E._avisoAccesos = true; setTimeout(() => aviso(n === 1 ? 'Tienes 1 solicitud de acceso por revisar (botón Accesos).' : `Tienes ${n} solicitudes de acceso por revisar (botón Accesos).`, 6000), 1500); }
      return equipos;
    } catch { return null; }
  }

  const fechaHora = s => s ? new Date(s * 1000).toLocaleString('es-EC', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  function navegadorDe(ua) {
    ua = ua || '';
    const d = /iPad/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua)) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Otro';
    const n = /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Edg/.test(ua) ? 'Edge' : /Safari/.test(ua) ? 'Safari' : '';
    return d + (n ? ' · ' + n : '');
  }

  async function vistaAccesos() {
    if (!E.acceso || !E.acceso.admin) {
      vista.innerHTML = `<div class="encabezado"><div><h1>Accesos</h1><p>${conPortero() ? 'Solo el administrador puede ver esta sección.' : 'El control de accesos funciona en la dirección protegida de la app.'}</p></div></div>`;
      return;
    }
    vista.innerHTML = '<div class="vacio">Cargando accesos…</div>';
    let info = null;
    try { info = await llamarPortero('admin/lista'); } catch { /* */ }
    const equipos = info && info.equipos;
    contarSolicitudes();
    if (!equipos) { vista.innerHTML = '<div class="alerta-caja">No se pudo leer la lista de accesos. Revisa tu conexión.</div>'; return; }
    const grupo = (titulo, lista, vacio) => `<h2 class="seccion">${titulo} <span class="cuenta">${lista.length}</span></h2>
      <div class="tarjeta lista accesos">${lista.length ? lista.map(filaAcceso).join('') : `<div class="vacio" style="padding:18px">${vacio}</div>`}</div>`;
    const enlace = location.origin + '/';
    vista.innerHTML = `
      <div class="encabezado"><div><h1>Accesos</h1><p>Solo los equipos que autorices pueden abrir la app. Si alguien abre el enlace en otro equipo o navegador, tendrá que pedirte acceso de nuevo.</p></div></div>
      <div class="tarjeta" style="padding:16px 18px;margin-bottom:16px"><b>Enlace para compartir</b>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px"><code style="font-size:15px;word-break:break-all">${esc(enlace)}</code><button class="btn peq" data-accion="acc-copiar" data-enlace="${esc(enlace)}">${icono.copiar} Copiar</button></div>
        <p style="margin:8px 0 0;color:var(--texto-2);font-size:14px">Quien lo abra verá un formulario. Su solicitud aparecerá aquí y en el menú «Accesos».</p></div>
      ${grupo('Solicitudes pendientes', equipos.filter(e => e.estado === 'pendiente'), 'No hay solicitudes pendientes.')}
      <h2 class="seccion">Si pierdes o te roban un equipo</h2>
      <div class="tarjeta" style="padding:16px 18px">
        <p style="margin:0 0 10px"><b>Código de recuperación.</b> Con él puedes volver a ser administrador desde cualquier equipo nuevo, sin GitHub: en la pantalla de acceso toca «¿Eres el administrador?» y escríbelo. Guárdalo fuera de este equipo (en Notas de otro dispositivo, una foto o en papel).</p>
        <p style="margin:0 0 10px;color:var(--texto-2);font-size:14px">${info.recuperacionDesde ? 'Tienes un código creado el ' + fechaHora(info.recuperacionDesde) + '. Crear uno nuevo anula el anterior.' : 'Todavía no tienes código de recuperación.'}</p>
        <div id="codigo-recuperacion"></div>
        <button class="btn ${info.recuperacionDesde ? '' : 'primario'}" data-accion="acc-codigo">${info.recuperacionDesde ? 'Crear código nuevo' : 'Crear código de recuperación'}</button>
        <p style="margin:14px 0 0;color:var(--texto-2);font-size:14px"><b>Varios administradores:</b> en «Equipos autorizados» toca <i>Hacer administrador</i> en tu iPhone o computador; así, si pierdes uno, desde el otro le quitas el acceso al perdido. Si el equipo perdido tenía tu permiso de GitHub, anúlalo también en <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">GitHub → tokens</a> y, si quieres seguir editando, crea uno nuevo y pégalo en Biblioteca → Compartir en todos tus equipos.</p>
      </div>
      <h2 class="seccion">Conector para Claude</h2>
      <div class="tarjeta" style="padding:16px 18px" id="mcp-caja"><div class="vacio" style="padding:8px">Cargando…</div></div>
      ${grupo('Equipos autorizados', equipos.filter(e => e.estado === 'autorizado'), 'Ninguno.')}
      <p style="margin:8px 2px 0;color:var(--texto-2);font-size:14px"><b>IA gratuita:</b> solo la usan los administradores y los equipos a los que toques <i>Permitir IA</i>. Los demás pueden abrir la app, buscar y usar “Solo ver la base legal” o el análisis con Claude con su propia clave, sin consumir tu cupo.</p>
      ${equipos.some(e => ['rechazado', 'revocado'].includes(e.estado)) ? grupo('Rechazados o retirados', equipos.filter(e => ['rechazado', 'revocado'].includes(e.estado)), '') : ''}`;
    pintarMCP();
  }

  // Conector MCP: Claude consulta la normativa vigente de la app y nada más.
  async function pintarMCP(op) {
    const caja = document.getElementById('mcp-caja');
    if (!caja) return;
    let m = null, arch = null, instr = '';
    try {
      [m, arch, instr] = await Promise.all([
        llamarPortero('admin/mcp', { accion: op || 'ver' }),
        json('data/mcp/proyecto/indice.json').catch(() => null),
        fetch('data/mcp/proyecto/instrucciones.txt', { cache: 'no-cache' }).then(r => r.ok ? r.text() : '').catch(() => ''),
      ]);
    } catch (e) { caja.innerHTML = `<div class="alerta-caja">No se pudo leer el estado del conector: ${esc(e.message)}</div>`; return; }
    const pasos = `<ol class="pasos" style="margin:8px 0 0">
        <li>En <b>claude.ai</b> (computador o navegador): <i>Configuración → Conectores → Agregar conector personalizado</i>. Nombre: <b>Normativa CP</b>. URL: la de arriba. Deja vacíos los campos de OAuth y toca <i>Agregar</i>. Queda disponible también en la app de Claude del iPad y del teléfono.</li>
        <li>Crea un <b>Proyecto</b> (<i>Proyectos → Nuevo proyecto</i>, p. ej. «Asesor Normativa CP») y pega las <b>instrucciones</b> de abajo en <i>Instrucciones del proyecto</i>.</li>
        <li>En cada chat del proyecto, en el botón de herramientas (☰ o +): activa <b>Normativa CP</b> y <b>desactiva «Búsqueda web»</b>. Así Claude solo puede leer tu normativa.</li>
        <li>Opcional: sube a <i>Conocimiento del proyecto</i> los archivos de las normas que más usas (LOSNCP, RGLOSNCP, NCI…). No hace falta si usas el conector, que siempre tiene la versión del día.</li>
      </ol>`;
    caja.innerHTML = `
      <p style="margin:0 0 10px">Con esta dirección secreta, Claude (con toda su inteligencia) puede buscar y leer <b>solo los textos vigentes de esta app</b>: no necesita internet ni versiones viejas. Solo lee: no puede cambiar nada.</p>
      ${m.activo ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><code style="font-size:14px;word-break:break-all">${esc(m.url)}</code><button class="btn peq" data-accion="acc-copiar" data-enlace="${esc(m.url)}">${icono.copiar} Copiar URL</button></div>
        <p style="margin:6px 0 0;color:var(--texto-2);font-size:14px">Creada el ${esc(fechaHora(m.creado))} · Trátala como una contraseña: quien la tenga puede consultar tu normativa (no tus equipos ni tu IA).</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn peq" data-accion="acc-mcp" data-op="crear">Cambiar la dirección</button><button class="btn peq" data-accion="acc-mcp" data-op="desactivar">Desactivar el conector</button></div>`
        : `<button class="btn primario" data-accion="acc-mcp" data-op="crear">Crear la dirección del conector</button>`}
      <h3 style="margin:16px 0 4px;font-size:16px">Cómo usarlo</h3>${pasos}
      ${instr ? `<h3 style="margin:16px 0 4px;font-size:16px">Instrucciones del proyecto</h3>
        <textarea readonly rows="8" style="width:100%;font:13px/1.45 ui-monospace,Menlo,monospace;box-sizing:border-box">${esc(instr)}</textarea>
        <button class="btn peq" data-accion="acc-copiar" data-enlace="${esc(instr)}">${icono.copiar} Copiar instrucciones</button>` : ''}
      ${arch && arch.archivos ? `<h3 style="margin:16px 0 4px;font-size:16px">Archivos de conocimiento (opcional)</h3>
        <p style="margin:0 0 6px;color:var(--texto-2);font-size:14px">Texto vigente de cada norma, generado por la app. Se actualizan solos con cada actualización.</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${arch.archivos.map(a => `<a class="btn peq" href="data/mcp/proyecto/${encodeURIComponent(a.archivo)}" download>${esc(a.archivo.replace(/\.txt$/, ''))} <span style="color:var(--texto-2)">${Math.max(1, Math.round(a.bytes / 1024))} KB</span></a>`).join('')}</div>` : ''}`;
  }

  function filaAcceso(e) {
    const yo = E.acceso && e.id === E.acceso.id;
    const etq = { pendiente: 'alerta', autorizado: 'ok', rechazado: 'pend', revocado: 'pend' }[e.estado];
    const lugar = [e.ciudad, e.pais].filter(Boolean).join(', ');
    const b = (accion, texto, clase = '') => `<button class="btn peq ${clase}" data-accion="acc-decidir" data-id="${esc(e.id)}" data-op="${accion}">${texto}</button>`;
    const iaTxt = e.estado === 'autorizado' ? (e.admin ? '<span class="etiqueta ok">IA gratuita</span>' : e.ia ? '<span class="etiqueta ok">IA gratuita</span>' : '<span class="etiqueta pend">sin IA</span>') : '';
    return `<div class="fila"><div class="grow">
        <div class="t">${esc(e.nombre)} ${e.admin ? '<span class="etiqueta ok">administrador</span>' : ''} ${yo ? '<span class="etiqueta pend">este equipo</span>' : ''} <span class="etiqueta ${etq}">${esc(e.estado)}</span> ${iaTxt}</div>
        ${e.nota ? `<div class="s" style="color:var(--texto)">${esc(e.nota)}</div>` : ''}
        <div class="s">${esc(e.equipo || navegadorDe(e.ua))}${lugar ? ' · ' + esc(lugar) : ''} · solicitó ${fechaHora(e.creado)}${e.ultimoUso ? ' · último uso ' + fechaHora(e.ultimoUso) : ''}${e.ia ? ' · ' + (e.iaConsultas || 0) + (e.iaConsultas === 1 ? ' consulta' : ' consultas') + ' de IA este período' : ''}</div>
      </div>
      <div class="acc-botones">${yo ? '' : e.estado === 'pendiente' ? b('autorizar', 'Autorizar', 'primario') + b('rechazar', 'Rechazar')
        : e.estado === 'autorizado' ? (e.admin ? '' : e.ia ? b('quitar-ia', 'Quitar IA') : b('dar-ia', 'Permitir IA', 'primario')) + (e.admin ? b('quitar-admin', 'Quitar administrador') : b('hacer-admin', 'Hacer administrador')) + b('revocar', 'Quitar acceso') : b('autorizar', 'Autorizar') + b('eliminar', 'Borrar')}</div></div>`;
  }

  async function decidirAcceso(id, op) {
    if (op === 'dar-ia' || op === 'quitar-ia') {
      try { await llamarPortero('admin/decidir', { id, accion: 'ia', valor: op === 'dar-ia' }); aviso(op === 'dar-ia' ? 'Ese equipo ya puede usar la IA gratuita.' : 'Ese equipo ya no puede usar la IA gratuita.'); }
      catch (err) { aviso('No se pudo: ' + err.message, 6000); }
      return vistaAccesos();
    }
    if (op === 'hacer-admin' || op === 'quitar-admin') {
      if (op === 'hacer-admin' && !confirm('¿Hacer administrador a este equipo? Podrá autorizar y quitar accesos, igual que tú. Hazlo solo con equipos tuyos.')) return;
      try { await llamarPortero('admin/decidir', { id, accion: 'admin', valor: op === 'hacer-admin' }); aviso(op === 'hacer-admin' ? 'Ahora ese equipo también es administrador.' : 'Ese equipo ya no es administrador.'); }
      catch (err) { aviso('No se pudo: ' + err.message, 6000); }
      return vistaAccesos();
    }
    const textos = { revocar: '¿Quitar el acceso a este equipo? Dejará de abrir la app de inmediato y se borrará la copia guardada en él cuando se conecte.', rechazar: '¿Rechazar esta solicitud?', eliminar: '¿Borrar este registro? Si vuelve a abrir el enlace, deberá pedir acceso otra vez.' };
    if (textos[op] && !confirm(textos[op])) return;
    try { await llamarPortero('admin/decidir', { id, accion: op }); aviso({ autorizar: 'Equipo autorizado: ya puede abrir la app.', rechazar: 'Solicitud rechazada.', revocar: 'Acceso retirado.', eliminar: 'Registro borrado.' }[op]); }
    catch (err) { aviso('No se pudo: ' + err.message, 6000); }
    vistaAccesos();
  }

  // ------------------------------------------------------------ selección y exportación
  function fragDeClave(clave) {
    const [docId, id] = clave.split('::');
    const d = E.docs.get(docId); const a = d && d.articulos.find(x => x.id === id);
    return d && a ? fragmento(d, a) : null;
  }

  function actualizarBarraSel() {
    const barra = document.getElementById('barra-seleccion');
    const n = E.seleccion.size;
    barra.hidden = n === 0;
    document.body.classList.toggle('con-seleccion', n > 0);
    document.getElementById('sel-cuenta').textContent = n === 1 ? '1 seleccionado' : n + ' seleccionados';
  }

  async function exportar(frags, formato) {
    if (!frags.length) return;
    try {
      aviso(formato === 'pdf' ? 'Generando PDF…' : 'Generando imagen…', 1500);
      const salida = formato === 'pdf' ? Exportar.pdf(frags) : await Exportar.imagen(frags);
      const r = await Exportar.compartir(salida);
      if (r === 'descargado') aviso('Archivo generado: ' + salida.nombre);
    } catch (e) { aviso(e.message || String(e), 5000); }
  }

  // ------------------------------------------------------------ eventos globales
  document.addEventListener('click', async e => {
    // Índice en iPhone: hoja que se cierra al elegir un artículo.
    if (e.target.closest('.indice a')) document.body.classList.remove('indice-abierto');
    const b = e.target.closest('[data-accion]');
    if (!b) return;
    const acc = b.dataset.accion;
    const art = b.closest('.art, .ref-art');
    const clave = art && art.dataset.clave;
    if (acc === 'gh-guardar') {
      const v = (document.getElementById('gh-token').value || '').trim();
      if (!v) { aviso('Pega el token de GitHub'); return; }
      LS.set('tokenGitHub', v);
      try { await probarGitHub(); aviso('Listo: compartir en todos tus equipos está activado'); sincronizarFragmentos(); if (E.acceso && E.acceso.admin) llamarPortero('admin/github', { token: v }).catch(() => {}); }
      catch (err) { LS.set('tokenGitHub', ''); aviso('No se activó: ' + err.message, 8000); }
      render(); return;
    }
    if (acc === 'gh-probar') {
      try { await probarGitHub(); aviso('Conexión correcta con GitHub'); } catch (err) { aviso('Falló: ' + err.message, 8000); }
      return;
    }
    if (acc === 'gh-quitar') { LS.set('tokenGitHub', ''); aviso('Desactivado en este equipo'); render(); return; }
    if (acc === 'acc-decidir') return decidirAcceso(b.dataset.id, b.dataset.op);
    if (acc === 'acc-codigo') {
      if (b.textContent.includes('nuevo') && !confirm('¿Crear un código nuevo? El anterior dejará de servir.')) return;
      try {
        const { codigo } = await llamarPortero('admin/recuperacion', {});
        document.getElementById('codigo-recuperacion').innerHTML = `<div class="info-caja"><b>Tu código de recuperación:</b><div style="font:600 22px ui-monospace,Menlo,monospace;letter-spacing:.06em;margin:8px 0;word-break:break-all">${esc(codigo)}</div>Cópialo y guárdalo ahora: no se vuelve a mostrar.<div style="margin-top:8px"><button class="btn peq" data-accion="acc-copiar" data-enlace="${esc(codigo)}">${icono.copiar} Copiar código</button></div></div>`;
        b.remove();
      } catch (err) { aviso('No se pudo crear: ' + err.message, 6000); }
      return;
    }
    if (acc === 'acc-mcp') {
      const op = b.dataset.op;
      if (op === 'crear' && b.textContent.includes('Cambiar') && !confirm('¿Cambiar la dirección? La anterior dejará de funcionar y tendrás que actualizarla en Claude.')) return;
      if (op === 'desactivar' && !confirm('¿Desactivar el conector? Claude dejará de poder consultar tu normativa.')) return;
      return pintarMCP(op);
    }
    if (acc === 'acc-copiar') { try { await navigator.clipboard.writeText(b.dataset.enlace); aviso('Copiado'); } catch { aviso('No se pudo copiar'); } return; }
    if (acc === 'indice') { document.body.classList.toggle('indice-abierto'); return; }
    if (acc === 'sel' && clave) {
      if (b.checked) { const f = fragDeClave(clave); if (f) E.seleccion.set(clave, f); } else E.seleccion.delete(clave);
      art.classList.toggle('sel', b.checked); actualizarBarraSel(); return;
    }
    if (acc === 'guardar' && clave) {
      const lista = LS.get('guardados', []);
      const i = lista.findIndex(g => g.clave === clave);
      if (i >= 0) { lista.splice(i, 1); b.classList.remove('on'); aviso('Quitado de Mis fragmentos'); }
      else { const [docId, id] = clave.split('::'); lista.unshift({ clave, docId, id, fecha: hoyISO(), t: new Date().toISOString() }); b.classList.add('on'); aviso('Guardado en Mis fragmentos'); }
      LS.set('guardados', lista); marcarCambioFragmentos(clave, i >= 0); return;
    }
    if (acc === 'copiar' && clave) {
      const f = fragDeClave(clave);
      const txt = `${f.docTitulo}\n${f.num}${f.titulo ? ' - ' + f.titulo : ''}\n\n${f.texto}\n\nFuente: ${f.fuente}`;
      try { await navigator.clipboard.writeText(txt); aviso('Texto copiado'); } catch { aviso('No se pudo copiar'); }
      return;
    }
    if ((acc === 'pdf' || acc === 'img') && clave) return exportar([fragDeClave(clave)], acc);
    if (['tema-revisado', 'tema-ia', 'ia-aplicar', 'ia-publicar', 'ia-descartar'].includes(acc)) return accionReforma(acc, b);
    if (acc === 'guia-copiar') {
      const g = b.closest('.guia');
      const txt = [g.querySelector('.guia-cab b').textContent.toUpperCase(), '',
        ...[...g.querySelectorAll('li')].map((li, i) => `${i + 1}. ${li.querySelector('b').textContent}\n${[...li.querySelectorAll('span,em')].map(x => '   ' + x.textContent).join('\n')}`),
        '', 'Fuente: Normativa CP · verificar con el texto oficial vigente.'].join('\n');
      try { await navigator.clipboard.writeText(txt); aviso('Borrador copiado: pégalo en tu documento'); } catch { aviso('No se pudo copiar'); }
      return;
    }
    if (acc === 'tema-pdf' || acc === 'tema-img') {
      const frags = [...b.closest('.tema').querySelectorAll('.ref-art[data-clave]')].map(x => fragDeClave(x.dataset.clave)).filter(Boolean);
      return exportar(frags, acc === 'tema-pdf' ? 'pdf' : 'img');
    }
    if (acc === 'sel-pdf') return exportar([...E.seleccion.values()], 'pdf');
    if (acc === 'sel-img') return exportar([...E.seleccion.values()], 'img');
    if (acc === 'sel-limpiar') {
      E.seleccion.clear();
      document.querySelectorAll('.art.sel').forEach(el => { el.classList.remove('sel'); const c = el.querySelector('.check'); if (c) c.checked = false; });
      actualizarBarraSel(); return;
    }
    if (acc === 'todo-pdf') {
      const d = E.docs.get(ruta().partes[1]); if (!d) return;
      const visibles = [...document.querySelectorAll('#articulos .art')].filter(el => !el.hidden).map(el => fragDeClave(el.dataset.clave)).filter(Boolean);
      return exportar(visibles, 'pdf');
    }
    if (acc === 'guard-pdf' || acc === 'guard-img') {
      const frags = LS.get('guardados', []).map(g => fragDeClave(g.clave)).filter(Boolean);
      return exportar(frags, acc === 'guard-pdf' ? 'pdf' : 'img');
    }
    if (acc === 'actualizar-app') {
      aviso('Actualizando la app…');
      try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* */ }
      try { for (const r2 of await navigator.serviceWorker.getRegistrations()) await r2.unregister(); } catch { /* */ }
      location.reload(); return;
    }
    if (acc === 'elegir-pdf') { document.getElementById('archivo-pdf').click(); return; }
    if (acc === 'obtener') return obtenerOficial(b.dataset.fav);
    if (acc === 'sercop') return buscarEnSercop(b.dataset.fav);
    if (acc === 'sercop-local' && E.pdfSercop) {
      const { bytes, fav, elegido } = E.pdfSercop;
      location.hash = '#/importar/' + fav; await new Promise(r2 => setTimeout(r2, 60));
      return procesarPDF(bytes.slice(), elegido.nombre);
    }
    if (acc === 'ver-verificar' || acc === 'ver-descartar') return decidirVersion(b.dataset.fav, b.dataset.sha, acc === 'ver-verificar' ? 'verificar' : 'descartar');
    if (acc === 'confirmar-import') return confirmarImport();
    if (acc === 'cancelar-import') { E.docPendiente = null; document.getElementById('imp-estado').innerHTML = ''; return; }
    if (acc === 'borrar-doc') {
      const id = b.dataset.id; const d = E.docs.get(id);
      if (!confirm(`¿Eliminar “${d ? d.titulo : id}” de este iPad?`)) return;
      await BD.borrar(id); E.docs.delete(id); pintarMenu(); render(); aviso('Documento eliminado');
    }
  });

  document.getElementById('archivo-pdf').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    await procesarPDF(new Uint8Array(await f.arrayBuffer()), f.name);
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('online', pintarMenu);
  window.addEventListener('offline', pintarMenu);

  // Interfaz compartida con el asistente de consultas (js/asistente.js).
  window.NCP = { E, esc, norm, normLen, LS, aviso, icono, fechaCorta, resaltar, exportar, resolverRef, etiquetaRef, htmlRef, BD, vistas: {}, extrasModulo: {} };

  // ------------------------------------------------------------ arranque
  // Si la app queda abierta (o vuelve del fondo) se entera sola de la última
  // actualización automática: compara meta.json y recarga los datos sin perder la vista.
  let revisando = false;
  async function revisarDatosNuevos() {
    if (revisando || document.visibilityState !== 'visible' || !E.meta) return;
    revisando = true;
    try {
      const m = await json('data/meta.json');
      if (m && m.actualizado && m.actualizado !== E.meta.actualizado) {
        await cargar();
        pintarMenu();
        render();
        sincronizarOficiales();
        aviso('Normativa actualizada con la última revisión automática', 4000);
      }
    } catch (e) { console.warn('revisarDatosNuevos', e); }
    finally { revisando = false; }
  }

  (async function iniciar() {
    vista.innerHTML = '<div class="vacio">Cargando normativa…</div>';
    registrarVisita();
    if (!(await verificarAcceso())) return;
    try { await cargar(); }
    catch (e) { vista.innerHTML = `<div class="alerta-caja">No se pudieron cargar los datos: ${esc(e.message)}</div>`; return; }
    if (await mudarseSiCorresponde()) return;
    pintarMenu();
    render();
    sincronizarOficiales();
    sincronizarFragmentos();
    cargarExtractosPGE();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sincronizarFragmentos(); revisarDatosNuevos(); } });
    setInterval(revisarDatosNuevos, 30 * 60 * 1000);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW', err));
    }
  })();
})();
