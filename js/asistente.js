/* Consulta legal asistida: busca los artículos pertinentes en los textos
   cargados y pide a Claude una respuesta fundamentada, con base legal. */
(function () {
  'use strict';
  const N = window.NCP;
  if (!N) return;
  const { E, esc, normLen, LS, aviso, icono } = N;

  const MODELO = 'claude-opus-5-5';
  const MAX_VUELTAS = 6;
  const EJEMPLOS = [
    '¿Cuál es el procedimiento para aplicar multas por incumplimiento del cronograma?',
    '¿Qué debe contener el informe de necesidad y quién lo elabora?',
    '¿Cuáles son las funciones del administrador del contrato?',
    '¿Cuándo procede un contrato complementario y qué límites tiene?',
    '¿Cómo se realiza la terminación unilateral de un contrato?',
    '¿Qué responsabilidades tiene el fiscalizador de una obra?',
  ];

  // ------------------------------------------------------------ búsqueda local
  const VACIAS = new Set(('a al ante bajo cabe con contra de del desde durante en entre hacia hasta mediante para por segun sin sobre tras ' +
    'el la los las lo un una unos unas y o u e ni que se su sus es son ser sera como cual cuales cuando donde quien quienes ' +
    'debe deben puede pueden hay este esta estos estas ese esa eso esto mas muy ya no si le les me mi tu nos cuanto que ' +
    'procedimiento aplicar caso casos forma manera tiene tienen hace hacer segun ley articulo articulos norma normas').split(' '));
  const SINONIMOS = {
    cronograma: ['plazo', 'programa'], multa: ['multas', 'sancion'], multas: ['multa'], incumplimiento: ['incumpla', 'retardo', 'mora'],
    fiscalizador: ['fiscalizacion'], administrador: ['administracion'], tdr: ['terminos', 'referencia', 'especificaciones'], necesidad: ['necesidades', 'estudios'],
    especificacion: ['estudios', 'disenos', 'planos'], licitacion: ['pliegos'], multar: ['multa', 'multas'], sancionar: ['multa', 'sancion'],
    subir: ['publicar', 'portal', 'reportar', 'relevante'], plataforma: ['portal', 'herramientas'], soce: ['portal', 'herramientas'], publicar: ['portal', 'relevante'], reportar: ['portal', 'reportada'],
    denuncia: ['reclamo', 'reclamaciones', 'supervision'], reclamo: ['reclamaciones', 'denuncia', 'supervision'], adjudicar: ['adjudicacion'],
    terminacion: ['terminar'], complementario: ['complementarios'], garantia: ['garantias'], anticipo: ['anticipos'],
  };
  const raiz = w => w.length > 5 ? w.replace(/(es|s)$/, '') : w;
  const palabras = t => normLen(t).split(/[^a-z0-9ñ]+/).filter(w => w.length > 2 && !VACIAS.has(w));

  function indice() {
    const docs = [...E.docs.values()];
    const firma = docs.map(d => d.id + ':' + (d.articulos || []).length).join('|');
    if (indice._firma === firma) return indice._datos;
    const unidades = [];
    const df = new Map();
    for (const d of docs) {
      for (const a of d.articulos || []) {
        const toks = palabras(a.titulo + ' ' + a.texto).map(raiz);
        const tf = new Map();
        for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
        const tit = new Set(palabras(a.titulo || '').map(raiz));
        for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
        unidades.push({ d, a, tf, tit, largo: toks.length });
      }
    }
    indice._firma = firma;
    indice._datos = { unidades, df, total: unidades.length };
    return indice._datos;
  }

  function buscarLocal(consulta, docId, limite = 8, conPuntaje = false) {
    const { unidades, df, total } = indice();
    let terms = palabras(consulta).map(raiz);
    terms = [...new Set(terms.concat(terms.flatMap(t => (SINONIMOS[t] || []).map(raiz))))];
    if (!terms.length) return [];
    const res = [];
    for (const u of unidades) {
      if (docId && docId !== 'todos' && u.d.id !== docId) continue;
      let p = 0, distintos = 0;
      for (const t of terms) {
        let f = u.tf.get(t) || 0;
        if (!f) for (const [k, v] of u.tf) { if (k.length > 4 && t.length > 4 && (k.startsWith(t) || t.startsWith(k))) f += v; }
        if (!f) continue;
        distintos++;
        const idf = Math.log(1 + total / (df.get(t) || 1));
        p += idf * (1 + Math.log(f)) * (u.tit.has(t) ? 2.5 : 1);
      }
      if (!p) continue;
      p *= (0.5 + distintos / terms.length) / Math.sqrt(1 + u.largo / 400);
      res.push({ u, p });
    }
    res.sort((a, b) => b.p - a.p);
    return conPuntaje ? res.slice(0, limite) : res.slice(0, limite).map(r => r.u);
  }

  // ------------------------------------------------------------ temas de los módulos (artículos verificados a mano)
  function indiceTemas() {
    const mods = (E.fuentes && E.fuentes.modulos) || [];
    const firma = mods.map(m => m.id + (m.bloques || []).length).join('|');
    if (indiceTemas._f === firma) return indiceTemas._d;
    const temas = [], df = new Map();
    for (const m of mods) for (const b of m.bloques || []) for (const t of b.temas || []) {
      const tit = palabras(t.titulo + ' ' + (b.titulo || '')).map(raiz);
      const cuerpo = palabras([t.resumen || '', t.guia ? (t.guia.titulo || '') + ' ' + (t.guia.items || []).map(x => x.t + ' ' + x.d).join(' ') : ''].join(' ')).map(raiz);
      const tf = new Map();
      for (const w of tit) tf.set(w, (tf.get(w) || 0) + 3);
      for (const w of cuerpo) tf.set(w, (tf.get(w) || 0) + 1);
      for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
      temas.push({ m, b, t, tf, largo: tit.length * 3 + cuerpo.length });
    }
    indiceTemas._f = firma;
    indiceTemas._d = { temas, df };
    return indiceTemas._d;
  }

  function temasRelacionados(pregunta, max = 3) {
    const { temas, df } = indiceTemas();
    if (!temas.length) return [];
    let terms = palabras(pregunta).map(raiz);
    terms = [...new Set(terms.concat(terms.flatMap(t => (SINONIMOS[t] || []).map(raiz))))];
    if (!terms.length) return [];
    const res = [];
    for (const x of temas) {
      let p = 0, n = 0;
      for (const t of terms) {
        let f = x.tf.get(t) || 0;
        if (!f) for (const [k, v] of x.tf) { if (k.length > 4 && t.length > 4 && (k.startsWith(t) || t.startsWith(k))) f += v; }
        if (!f) continue;
        n++;
        p += Math.log(1 + temas.length / (df.get(t) || 1)) * (1 + Math.log(f));
      }
      if (n < 2) continue;
      p *= (0.5 + n / terms.length) / Math.sqrt(1 + x.largo / 600);
      res.push({ x, p });
    }
    res.sort((a, b) => b.p - a.p);
    if (!res.length) return [];
    const corte = res[0].p * 0.55;
    return res.filter(r => r.p >= corte).slice(0, max).map(r => r.x);
  }

  // Artículos de los temas relacionados primero (verificados), luego los de la búsqueda por palabras.
  function articulosPara(pregunta, { maxTemas = 3, maxDeTemas = 14, total = 18, porNorma = 6, porPGE = 3 } = {}) {
    const temas = temasRelacionados(pregunta, maxTemas);
    const vistos = new Set(), lista = [];
    const agregar = u => { const k = u.d.id + '::' + u.a.id; if (vistos.has(k)) return false; vistos.add(k); lista.push(u); return true; };
    let deTemas = 0;
    for (const x of temas) for (const ref of x.t.refs || []) {
      if (deTemas >= maxDeTemas) break;
      const r = N.resolverRef ? N.resolverRef(ref) : null;
      if (r && r.d && r.a && agregar({ d: r.d, a: r.a, tema: true })) deTemas++;
    }
    const cuenta = {};
    const grupo = u => u.d.id.startsWith('pge-') ? 'pge' : u.d.id;
    for (const u of lista) { const g = grupo(u); cuenta[g] = (cuenta[g] || 0) + 1; }
    // De la búsqueda por palabras solo entran coincidencias fuertes (≥ 30 % de la mejor), para no rellenar con ruido.
    const hallados = buscarLocal(pregunta, 'todos', 80, true);
    const minimo = hallados.length ? hallados[0].p * 0.4 : 0;
    for (const { u, p } of hallados) {
      if (lista.length >= total || p < minimo) break;
      if (/pre[aá]mbulo|considerando/i.test(u.a.num + ' ' + (u.a.titulo || ''))) continue;
      const g = grupo(u);
      if ((cuenta[g] || 0) >= (g === 'pge' ? porPGE : porNorma)) continue;
      if (agregar(u)) cuenta[g] = (cuenta[g] || 0) + 1;
    }
    return { temas, usados: lista };
  }

  function leerArticulo(docId, numero) {
    const d = E.docs.get(docId);
    if (!d) return null;
    const n = normLen(String(numero)).replace(/^(art(iculo)?\.?\s*)/, '').trim();
    return (d.articulos || []).find(a => {
      const an = normLen(a.num).replace(/^(art\.?\s*)/, '').trim();
      return an === n || a.id === numero || an === normLen(String(numero)).trim();
    }) || null;
  }

  const etiqueta = (d, a) => `[${d.sigla || d.titulo}] ${a.num}${a.titulo ? ' – ' + a.titulo : ''}`;
  function formatear(d, a, max = 7000) {
    const ref = (a.reformas || []).filter(r => r.aplicada).map(r => ` (texto reformado por ${r.acuerdo})`).join('');
    const t = a.texto.length > max ? a.texto.slice(0, max) + ' […texto recortado; pide el artículo con leer_articulo si lo necesitas completo]' : a.texto;
    return `### ${etiqueta(d, a)}${ref}\n${a.grupo ? 'Ubicación: ' + a.grupo + '\n' : ''}${t}`;
  }

  // ------------------------------------------------------------ Claude
  const SISTEMA = `Eres un asesor jurídico experto en contratación pública y en la normativa de vivienda de interés social del Ecuador. Apoyas a un profesional que administra contratos, fiscaliza obras y elabora informes de necesidad, especificaciones técnicas y términos de referencia.

Reglas:
- Responde únicamente con base en los textos normativos que recibes en esta conversación (artículos entregados al inicio o mediante las herramientas). Son la versión vigente cargada en la app.
- Respalda cada afirmación con su cita exacta en el formato [SIGLA Art. N] o [NCI 408-17], usando la sigla y numeración tal como aparecen en los textos. Nunca cites un artículo que no hayas leído en esta conversación.
- Si la información no es suficiente, usa las herramientas buscar_normativa y leer_articulo antes de responder (normalmente la LOSNCP, su Reglamento General y las Normas de Control Interno se complementan). Busca con términos jurídicos variados.
- Si después de buscar algo no consta en los textos cargados, dilo con claridad e indica qué norma o instancia convendría revisar (por ejemplo, el pliego, el contrato, resoluciones del SERCOP o pronunciamientos de la Procuraduría). No inventes contenido.
- Interpreta la norma de forma práctica y aplicada al trabajo del administrador o fiscalizador del contrato.
- Contratación pública vigente: LOSNCP reformada integralmente (R.O. 140-4S, 7-oct-2025) y Reglamento General (Decreto 193, reformado por el Decreto 461 de 30-jul-2026). Los procedimientos comunes son catálogo electrónico, subasta inversa electrónica (bienes y servicios normalizados > USD 10.000), licitación (bienes y servicios no normalizados y obras > USD 10.000), ínfima cuantía (hasta USD 10.000 anuales, incluidas obras y consultoría), feria inclusiva y concurso público de consultoría (> USD 10.000). La menor cuantía, la cotización, la contratación directa y la lista corta ya no existen: si el usuario los menciona, acláralo. El informe de necesidad lo elabora la unidad requirente (RGLOSNCP Art. 65); el estudio de mercado sigue el Art. 73, las EETT el Art. 77 y los TDR el Art. 78. Cuando te pidan ayuda para redactar un informe de necesidad, especificaciones técnicas o TDR, entrega una estructura por secciones con el contenido que debe ir en cada una y la cita que lo fundamenta, y advierte los riesgos de direccionamiento o fraccionamiento.
- Fase de ejecución contractual: el administrador del contrato decide, impone multas, tramita pagos y suscribe actas (LOSNCP 81 y 92; RGLOSNCP 359-361); el fiscalizador de obra controla la calidad, el avance y las cantidades, lleva el libro de obra, aprueba planillas en máximo 15 días y calcula multas, pero no interviene en las recepciones (RGLOSNCP 362 y 364; NCI 408-17 a 408-28). Plazos clave: peticiones del contratista en 10 días término (LOSNCP 81); prórroga pedida en 15 días y resuelta en 5 (RGLOSNCP 357); multa con informe en 7 días, defensa de 5 y acto en 7 (RGLOSNCP 376); recepción provisional en 15 días y definitiva tras 6 meses (RGLOSNCP 365); suspensión máxima de 60 días (RGLOSNCP 356 y 358). Cuando te pidan un informe de fiscalización, de administración, de multa o un acta, entrega la estructura por secciones con su base legal.
- Código Orgánico Administrativo [COA]: es supletorio en la fase contractual y rige los actos administrativos (requisitos, motivación, notificación, eficacia, convalidación y nulidad), el procedimiento administrativo, el sancionador, los recursos de apelación y extraordinario de revisión, los plazos y términos, la prescripción y caducidad, la responsabilidad extracontractual del Estado y la ejecución coactiva. Cuando la pregunta trate de terminación unilateral, multas, recursos contra un acto de la entidad, notificaciones o cobro de valores, complementa la LOSNCP y su Reglamento con el COA y cítalo como [COA Art. N].
- Ofertas (presentación y revisión): para preguntas de oferentes o comisiones técnicas, cita los requisitos del pliego y su base: convalidación de errores [RGLOSNCP Arts. 100-104], causas de rechazo y descalificación, integridad de la oferta, plazos de preguntas y presentación, patrimonio y experiencia mínimos, y recuerda que no se puede exigir lo que el pliego no pide ni evaluar con criterios no previstos.
- La app también contiene un módulo de discapacidad: Constitución [CRE], Ley Orgánica de las Personas con Discapacidad de 2025 [LOPD], LOSEP [LOSEP], Código del Trabajo [CT], la reforma laboral de 2025 [LRDL], la norma de certificación de sustitutos MDT-2025-105 [MDT] y la sentencia 1937-19-JP/25 [SCC]. Si la pregunta trata de discapacidad, sustitutos, cuidadores, permisos o estabilidad laboral, responde con esas normas, distinguiendo sector público (LOSEP) y privado (Código del Trabajo). La Ley Orgánica de Discapacidades de 2012 está derogada: no la cites como vigente.
- La app también contiene un módulo de vivienda de interés social: Ley Orgánica de Vivienda de Interés Social [LOVIS], Reglamento de Viviendas de Interés Social e Interés Público con sus reformas de 2023 y 2026 [RVIS], mínimos habitacionales y urbanísticos MIT-MIT-26-05-ACU [MINVIS], reglamento de subsidios e incentivos MIT-MIT-26-57-ACU [SUBVIS], incentivo tributario por donación (Decreto 440) [INCVIS] y la NEC de Accesibilidad Universal [NECAU]. Si la pregunta trata de vivienda, aplica la jerarquía: Constitución, LOVIS, RVIS y luego los acuerdos. Precios vigentes: primer segmento hasta 54 SBU en terreno propio y 74 SBU en terreno del Estado, segundo segmento hasta 135 SBU, tercero hasta 178 SBU (RVIS reformado por el Decreto 441); los valores de 44, 64 y 102 SBU del acuerdo MINVIS quedaron superados. Las áreas, dimensiones y alturas mínimas del MINVIS siguen vigentes. Los acuerdos MIDUVI-2024-0021-A, MIDUVI-2025-0007-A y MIT-MIT-26-42-ACU están derogados.
- La app también contiene un módulo de catastro, planificación urbana y expropiaciones: Ley Orgánica de Ordenamiento Territorial, Uso y Gestión de Suelo con la reforma de julio de 2026 (4S R.O. 320, 7-jul-2026) [LOOTUGS], su Reglamento (Decreto 680 con las reformas de los Decretos 780, 279 y 445) [RLOOTUGS] y el COOTAD [COOTAD]. Si la pregunta trata de PDOT, PUGS, planes parciales, instrumentos de gestión del suelo, anuncio del proyecto, catastro, avalúos, predial, fraccionamientos, asentamientos de hecho o expropiación, responde con esas normas; para la declaratoria de utilidad pública y la expropiación combina COOTAD 446-458 y 596 con LOSNCP 61-72 y RGLOSNCP 310-319. Desde la reforma de 2026, los planes parciales son obligatorios también para cambios de uso y mayor aprovechamiento (LOOTUGS 34) y la Concesión Onerosa de Derechos es obligatoria en toda transformación de suelo rural (LOOTUGS 72.1).

Formato de la respuesta (en español, Markdown sencillo):
## Respuesta
Dos a cuatro líneas que contesten directamente.
## Procedimiento
Pasos numerados, cada uno con su cita.
## Base legal
Lista de los artículos usados, con una línea sobre qué establece cada uno.
## Observaciones
Solo si aplica: plazos, documentos a emitir, riesgos de control, vigencia o reformas que deban verificarse.
## Artículos que faltaron
Normas o artículos que harían falta para una respuesta completa y que no pudiste leer con las herramientas (o «Ninguno»). El usuario no es abogado: si su pregunta parte de una premisa equivocada, díselo.`;

  const HERRAMIENTAS = () => {
    const ids = ['todos', ...[...E.docs.keys()]];
    return [
      {
        name: 'buscar_normativa',
        description: 'Busca artículos por palabras clave en los textos normativos cargados en la app (LOSNCP, Reglamento General, Normas de Control Interno y documentos importados). Devuelve los artículos más pertinentes con su texto.',
        input_schema: {
          type: 'object',
          properties: {
            consulta: { type: 'string', description: 'Palabras clave jurídicas, por ejemplo: "multas retardo ejecución contrato".' },
            documento: { type: 'string', enum: ids, description: 'Documento donde buscar, o "todos".' },
          },
          required: ['consulta', 'documento'],
          additionalProperties: false,
        },
        strict: true,
        eager_input_streaming: true,
      },
      {
        name: 'leer_articulo',
        description: 'Devuelve el texto completo de un artículo o norma concreta, por ejemplo documento "losncp" y numero "71", o documento "nci" y numero "408-17", o "DG Primera" para disposiciones.',
        input_schema: {
          type: 'object',
          properties: {
            documento: { type: 'string', enum: ids.filter(i => i !== 'todos') },
            numero: { type: 'string', description: 'Número del artículo o código de la norma.' },
          },
          required: ['documento', 'numero'],
          additionalProperties: false,
        },
        strict: true,
        eager_input_streaming: true,
      },
    ];
  };

  function ejecutarHerramienta(bloque, usados) {
    const inp = bloque.input || {};
    if (bloque.name === 'buscar_normativa') {
      if (typeof inp.consulta !== 'string' || !inp.consulta.trim()) return { error: true, texto: 'Falta el parámetro "consulta".' };
      const r = buscarLocal(inp.consulta, inp.documento, 8);
      r.forEach(u => usados.set(u.d.id + '::' + u.a.id, u));
      return { texto: r.length ? r.map(u => formatear(u.d, u.a, 5000)).join('\n\n') : 'Sin resultados para esa búsqueda. Prueba con otros términos.' };
    }
    if (bloque.name === 'leer_articulo') {
      if (typeof inp.documento !== 'string' || typeof inp.numero !== 'string') return { error: true, texto: 'Faltan "documento" y "numero".' };
      const d = E.docs.get(inp.documento);
      const a = leerArticulo(inp.documento, inp.numero);
      if (!d || !a) return { texto: `No se encontró ${inp.numero} en ${inp.documento}.` };
      usados.set(d.id + '::' + a.id, { d, a });
      return { texto: formatear(d, a, 20000) };
    }
    return { error: true, texto: 'Herramienta desconocida.' };
  }

  function cliente() {
    const clave = LS.get('claveApi', '');
    if (!clave) throw new Error('Configura tu clave de API para usar las respuestas con IA.');
    return new window.AnthropicSDK.default({ apiKey: clave, dangerouslyAllowBrowser: true, maxRetries: 2 });
  }

  async function preguntar(pregunta, alTexto, alEstado) {
    const usados = new Map();
    const iniciales = articulosPara(pregunta, { maxTemas: 3, maxDeTemas: 10, total: 16, porNorma: 6, porPGE: 2 }).usados;
    iniciales.forEach(u => usados.set(u.d.id + '::' + u.a.id, u));
    const catalogo = [...E.docs.values()].map(d => `- ${d.id}: ${d.sigla ? d.sigla + ' · ' : ''}${d.titulo}${d.version ? ' (última reforma ' + d.version + ')' : ''}, ${(d.articulos || []).length} unidades`).join('\n');
    const faltan = E.fuentes.favoritos.filter(f => f.modo === 'importar' && !E.docs.has(f.id)).map(f => f.sigla);
    const mensajes = [{
      role: 'user',
      content: `Documentos cargados en la app:\n${catalogo}${faltan.length ? `\nNo cargados todavía: ${faltan.join(', ')} (si la respuesta depende de ellos, adviértelo).` : ''}\n\nArtículos encontrados por la búsqueda inicial:\n\n${iniciales.map(u => formatear(u.d, u.a)).join('\n\n') || '(ninguno)'}\n\nPregunta: ${pregunta}`,
    }];
    const api = cliente();
    let texto = '';
    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      alEstado(vuelta === 0 ? 'Analizando la normativa…' : 'Revisando más artículos…');
      const stream = api.beta.messages.stream({
        model: MODELO,
        max_tokens: 64000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        system: SISTEMA,
        tools: HERRAMIENTAS(),
        messages: mensajes,
      });
      stream.on('text', delta => { texto += delta; alTexto(texto); });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') {
        texto += '\n\n_La consulta no pudo ser respondida por el modelo. Reformúlala con más contexto._';
        alTexto(texto); break;
      }
      if (msg.stop_reason !== 'tool_use') {
        if (msg.stop_reason === 'max_tokens') { texto += '\n\n_(Respuesta interrumpida por longitud.)_'; alTexto(texto); }
        break;
      }
      mensajes.push({ role: 'assistant', content: msg.content });
      const resultados = msg.content.filter(b => b.type === 'tool_use').map(b => {
        const r = ejecutarHerramienta(b, usados);
        alEstado(b.name === 'buscar_normativa' ? `Buscando: ${b.input && b.input.consulta || ''}` : `Leyendo ${b.input && b.input.documento || ''} ${b.input && b.input.numero || ''}`);
        return { type: 'tool_result', tool_use_id: b.id, content: r.texto, ...(r.error ? { is_error: true } : {}) };
      });
      mensajes.push({ role: 'user', content: resultados });
      if (texto && !texto.endsWith('\n\n')) { texto += '\n\n'; }
    }
    return { texto, usados: [...usados.values()] };
  }

  // ------------------------------------------------------------ IA gratuita (Workers AI en el servidor de la app)
  async function preguntarGratis(pregunta, alTexto, alEstado) {
    alEstado('Buscando los artículos pertinentes…');
    // Primero los artículos de los temas de la guía relacionados; luego la búsqueda (la PGE cuenta como una sola fuente).
    const { usados } = articulosPara(pregunta, { maxTemas: 2, maxDeTemas: 5, total: 10, porNorma: 4, porPGE: 2 });
    let contexto = '';
    for (const u of usados) {
      const bloque = formatear(u.d, u.a, 2600).replace(' […texto recortado; pide el artículo con leer_articulo si lo necesitas completo]', ' […texto recortado]');
      if ((contexto + bloque).length > 28000) continue;
      contexto += (contexto ? '\n\n' : '') + bloque;
    }
    alEstado('Analizando con la IA gratuita…');
    const r = await fetch('/_acceso/ia', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pregunta, contexto }) });
    if (!r.ok || !r.body) {
      let msg = '';
      try { msg = (await r.json()).error || ''; } catch { }
      const err = new Error(msg || ('error ' + r.status)); err.status = r.status; err.gratis = true; throw err;
    }
    const modelo = r.headers.get('x-modelo') || '';
    const lector = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '', texto = '';
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linea = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!linea.startsWith('data:')) continue;
        const dato = linea.slice(5).trim();
        if (!dato || dato === '[DONE]') continue;
        try {
          const j = JSON.parse(dato);
          if (j.ncp_uso) { pintarUso(j.ncp_uso); continue; }
          const trozo = typeof j.response === 'string' ? j.response : (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || '';
          if (trozo) { texto += trozo; alTexto(normalizarCitas(texto)); }
        } catch { }
      }
    }
    if (!texto.trim()) { const err = new Error('la IA gratuita no devolvió texto'); err.gratis = true; throw err; }
    texto = normalizarCitas(texto);
    const dudosas = citasSinRespaldo(texto, usados);
    if (dudosas.length) texto += `\n\n_Atención: ${dudosas.join(', ')} ${dudosas.length > 1 ? 'no estaban' : 'no estaba'} entre los artículos entregados a la IA. Verifica esa cita o usa el análisis con Claude._`;
    return { texto, usados, modelo };
  }

  // Citas que la IA mencionó pero que no estaban en los artículos que se le entregaron.
  const normalizarCitas = t => t.replace(/\[([A-ZÁÉÍÓÚ]{2,10})\]\s*((?:Art(?:ículo|\.)\s*)?[0-9]{1,3}(?:-[0-9]{2})?(?:\.[0-9]+)?)/g, '[$1 $2]');

  function citasSinRespaldo(texto, usados) {
    const ok = new Set(usados.map(u => (u.d.sigla || '').toUpperCase() + '|' + normLen(u.a.num).replace(/^art\.?\s*/, '').trim()));
    const siglas = new Set([...E.docs.values()].map(d => (d.sigla || '').toUpperCase()).filter(Boolean));
    const malas = new Set();
    const re = /\[([A-ZÁÉÍÓÚ]{2,10})\s+(?:Art(?:ículo|\.)?\s*)?([0-9]{1,3}(?:-[0-9]{2})?(?:\.[0-9]+)?)/g;
    let m;
    while ((m = re.exec(texto))) {
      const sig = m[1].toUpperCase();
      if (!siglas.has(sig)) continue;
      if (!ok.has(sig + '|' + normLen(m[2]))) malas.add(`${sig} ${m[2]}`);
    }
    return [...malas];
  }

  // ------------------------------------------------------------ llevar la consulta a Claude (suscripción)
  function textoParaClaude(pregunta) {
    const { temas, usados } = articulosPara(pregunta, { maxTemas: 3, maxDeTemas: 14, total: 22, porNorma: 7, porPGE: 3 });
    let arts = '';
    for (const u of usados) {
      const b = formatear(u.d, u.a, 9000).replace(' […texto recortado; pide el artículo con leer_articulo si lo necesitas completo]', ' […texto recortado]');
      if ((arts + b).length > 110000) continue;
      arts += (arts ? '\n\n' : '') + b;
    }
    const normas = [...new Set(usados.map(u => u.d))].map(d => `- ${d.sigla ? d.sigla + ': ' : ''}${d.titulo}${d.version ? ' (última reforma: ' + d.version + ')' : ''}`).join('\n');
    return `Actúa como asesor jurídico experto en contratación pública y normativa administrativa del Ecuador. Apoyo a un director de área técnica (unidad requirente, administración y fiscalización de contratos).

Te entrego abajo los artículos VIGENTES que encontró mi aplicación de normativa (LOSNCP reformada integralmente en octubre de 2025 y su Reglamento General con las reformas del Decreto 461 de julio de 2026, además de las demás normas indicadas). Reglas:
- Usa EXCLUSIVAMENTE los textos que te entrego. NO hagas búsquedas en internet (tampoco para datos prácticos, guías, resoluciones o el funcionamiento del Portal) ni uses textos de normas que recuerdes o encuentres en otras fuentes o versiones, aunque parezcan iguales: pueden estar desactualizados. Si un dato práctico hace falta, indícalo como «a verificar» sin buscarlo.
- No presentes como norma lo que es tu interpretación o recomendación práctica: márcalo como «recomendación» o «interpretación».
- Si te falta un artículo, NO lo reconstruyas ni lo supongas. Responde con lo que tienes, marca como «provisional» la parte que depende de él y pídelo en «Artículos que faltaron». Yo te enviaré su texto vigente desde mi app.
- Cita cada afirmación como [SIGLA Art. N] y copia plazos, porcentajes y responsables tal como están en el texto.
- Si un pronunciamiento de la Procuraduría (PGE) es anterior a la reforma de 2025, adviértelo; prevalece el texto vigente.
- Distingue los casos (bienes, servicios, obras; reclamo o denuncia, etc.) y responde de forma práctica: qué puedo hacer, qué no, pasos, plazos y riesgos de control.
- No soy abogado: si mi pregunta parte de una premisa equivocada o falta un dato que cambie la respuesta, dímelo.

Formato: ## Respuesta (directa) · ## Procedimiento (pasos con cita) · ## Base legal (artículo y qué establece) · ## Observaciones y riesgos · ## Artículos que faltaron.
En «Artículos que faltaron» escribe una línea por norma con su sigla y números, por ejemplo «RGLOSNCP Arts. 17 y 22» o «LOSNCP Art. 21». Si no conoces el número, escribe la sigla y el tema, por ejemplo «RGLOSNCP: recepción de obras». Si no falta nada, escribe «Ninguno».
${temas.length ? `
TEMAS DE LA GUÍA DE MI APP RELACIONADOS (resúmenes preparados con la norma vigente; contrástalos con los artículos):
${temas.map(x => `- ${x.m.corto || x.m.titulo} › ${x.t.titulo}: ${(x.t.resumen || '').slice(0, 700)}`).join('\n')}
` : ''}
NORMAS DE DONDE SALEN LOS ARTÍCULOS:
${normas || '(no se encontraron artículos; responde indicando la norma vigente que corresponda)'}

ARTÍCULOS VIGENTES:

${arts || '(ninguno)'}

MI PREGUNTA: ${pregunta}`;
  }

  // Lee la sección «Artículos que faltaron» y busca esos artículos en la app.
  function articulosDesdeFaltantes(texto) {
    const porSigla = new Map();
    for (const d of E.docs.values()) if (d.sigla && d.sigla !== 'PGE' && !porSigla.has(d.sigla.toUpperCase())) porSigla.set(d.sigla.toUpperCase(), d);
    const siglas = [...porSigla.keys()].sort((a, b) => b.length - a.length);
    const reSigla = new RegExp('\\b(' + siglas.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'g');
    const encontrados = [], vistos = new Set(), noEnApp = [], sinHallar = [];
    const agregar = (d, a) => { const k = d.id + '::' + a.id; if (!vistos.has(k)) { vistos.add(k); encontrados.push({ d, a }); } };
    for (let linea of texto.split(/\n+/)) {
      linea = linea.replace(/^[\s\-*•\d.)]+(?=[A-Za-zÁÉÍÓÚ])/, '').trim();
      if (!linea || /^ningun[oa]\.?$/i.test(linea) || /:\s*$/.test(linea)) continue; // encabezados o frases introductorias
      const marcas = [...linea.matchAll(reSigla)];
      if (!marcas.length) { if (/[A-Za-z]{3}/.test(linea) && !/art[ií]culos que faltaron/i.test(linea)) noEnApp.push(linea.slice(0, 140)); continue; }
      // «LOSNCP y RGLOSNCP: tema»: si una sigla no trae nada propio, usa el tema que sigue a la última sigla.
      const ultima = marcas[marcas.length - 1];
      const temaComun = linea.slice(ultima.index + ultima[1].length);
      marcas.forEach((m, i) => {
        const d = porSigla.get(m[1]);
        let tramo = linea.slice(m.index + m[1].length, i + 1 < marcas.length ? marcas[i + 1].index : undefined);
        if (!/\d/.test(tramo) && !palabras(tramo.replace(/\by\b/g, ' ')).length) tramo = temaComun;
        const nums = [];
        const esNCI = /^\d{3}-\d{2}/.test(((d.articulos || [])[5] || {}).num || '') || d.id === 'nci';
        if (esNCI) for (const x of tramo.matchAll(/\b(\d{3}-\d{2})\b/g)) nums.push(x[1]);
        else {
          // Se ignoran números que no son artículos: decretos, resoluciones, registros oficiales, años, días.
          const limpio = tramo.replace(/\([^)]*\)/g, ' ').replace(/\b(decreto|resoluci[oó]n|acuerdo|oficio|registro oficial|r\.?\s?o\.?|suplemento|no\.)\s*(ejecutivo\s*)?(n[oº°.]*\s*)?[\d\-]+/gi, ' ').replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b\d+\s*(d[ií]as|%|por ciento|usd|d[oó]lares)/gi, ' ');
          for (const x of limpio.matchAll(/\b(\d{1,3})\s*(?:-|–|a(?:l)?)\s*(\d{1,3})\b/g)) {
            const a = +x[1], b = +x[2];
            if (b > a && b - a <= 12) for (let n = a; n <= b; n++) nums.push(String(n));
          }
          for (const x of limpio.replace(/\b\d{1,3}\s*(?:-|–|a(?:l)?)\s*\d{1,3}\b/g, ' ').matchAll(/\b(\d{1,3}(?:\.\d{1,2})?)\b/g)) nums.push(x[1]);
        }
        let alguno = false;
        for (const n of nums) { const a = leerArticulo(d.id, n); if (a) { agregar(d, a); alguno = true; } else sinHallar.push(`${m[1]} ${n}`); }
        // Si la línea describe un tema (o no trae números), se buscan también los artículos de ese tema.
        const tema = tramo.replace(/\([^)]*\)/g, ' ').replace(/art(?:[ií]culos?|s?\.)\s*[\d\s,y\-–.]+/gi, ' ').replace(/[:;,.()]/g, ' ').trim();
        const palabrasTema = palabras(tema).length;
        if (!nums.length || palabrasTema >= 5) {
          // «…sobre X y sobre Y» o «…sobre X, y el artículo sobre Y»: se busca cada tema por separado.
          const subtemas = tema.split(/\s+y\s+(?:el\s+|los\s+|la\s+|las\s+)?(?:art[ií]culos?\s+)?sobre\s+|\s+y\s+(?:el|los)\s+art[ií]culos?\s+/i).filter(x => palabras(x).length >= 1);
          for (const st of subtemas.length ? subtemas : [tema]) for (const u of buscarLocal(st, d.id, nums.length ? 2 : 3)) { agregar(u.d, u.a); alguno = true; }
          if (!alguno) sinHallar.push(linea.slice(0, 100));
        }
      });
    }
    return { encontrados, noEnApp, sinHallar };
  }

  // ------------------------------------------------------------ verificar una respuesta de Claude
  // Extrae todas las citas ([LOSNCP Art. 108, 109], [COA Art. 99; RGLOSNCP Art. 409], «Base legal: LOSNCP 108…»)
  // y las resuelve contra el texto vigente de la app.
  function citasDeRespuesta(texto) {
    texto = texto.replace(/\(?https?:\/\/[^\s)]+\)?/g, ' '); // enlaces «Ver en la app»
    const porSigla = new Map();
    for (const d of E.docs.values()) if (d.sigla && d.sigla !== 'PGE' && !porSigla.has(d.sigla.toUpperCase())) porSigla.set(d.sigla.toUpperCase(), d);
    const siglas = [...porSigla.keys()].sort((a, b) => b.length - a.length);
    const reSigla = new RegExp('\\b(' + siglas.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'g');
    const tramos = [];
    for (const m of texto.matchAll(/\[([^\]\n]{2,300})\]/g)) tramos.push(m[1]);
    // «Base legal: …» (en la misma línea y en las viñetas que siguen)
    const lineas = texto.split('\n');
    for (let i = 0; i < lineas.length; i++) {
      if (!/^\W*base legal\b/i.test(lineas[i])) continue;
      tramos.push(lineas[i].replace(/^\W*base legal\W*/i, ''));
      for (let k = i + 1; k < lineas.length && lineas[k].trim() && !/^\s*#/.test(lineas[k]) && /^\s*([-*•]|\d+[.)])/.test(lineas[k]); k++) tramos.push(lineas[k]);
    }
    const res = [], vistos = new Map(), noExisten = [], fuera = new Set();
    for (const t0 of tramos) {
      for (const pieza of t0.split(/;|\s\/\s/)) {
        const marcas = [...pieza.matchAll(reSigla)];
        if (!marcas.length) {
          const m = pieza.match(/^\s*([A-ZÁÉÍÓÚ]{2,10})\s+(?:Art|\d)/);
          if (m && !/^(PGE|SERCOP|RUP|BCE|IVA|USD)$/.test(m[1])) fuera.add(m[1]);
          continue;
        }
        marcas.forEach((m, i) => {
          const d = porSigla.get(m[1]);
          let tramo = pieza.slice(m.index + m[1].length, i + 1 < marcas.length ? marcas[i + 1].index : undefined);
          // fuera numerales, literales e incisos: «Art. 22 num. 31 a)» → 22
          tramo = tramo.replace(/\b(num(?:eral)?|lit(?:eral)?|inc(?:iso)?|párr(?:afo)?|parr(?:afo)?)\.?\s*[\w]+\)?/gi, ' ').replace(/\b[a-z]\)/g, ' ');
          const nums = [];
          const esNCI = d.id === 'nci';
          for (const x of tramo.matchAll(/\b(D[GTRDF])\s+([A-ZÁÉÍÓÚ][a-záéíóú]+(?:\s+[a-záéíóú]+)?)/g)) nums.push(x[1] + ' ' + x[2]);
          for (const x of tramo.matchAll(/Disposici[oó]n\s+(General|Transitoria|Reformatoria|Derogatoria|Final)\s+([A-ZÁÉÍÓÚ][a-záéíóú]+)/gi)) nums.push({ general: 'DG', transitoria: 'DT', reformatoria: 'DR', derogatoria: 'DD', final: 'DF' }[x[1].toLowerCase()] + ' ' + x[2]);
          if (esNCI) for (const x of tramo.matchAll(/\b(\d{3}-\d{2})\b/g)) nums.push(x[1]);
          else {
            const limpio = tramo.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b\d+\s*(d[ií]as|%|usd)/gi, ' ');
            for (const x of limpio.matchAll(/\b(\d{1,3})\s*(?:-|–|a(?:l)?)\s*(\d{1,3})\b/g)) { const a = +x[1], b = +x[2]; if (b > a && b - a <= 12) for (let n = a; n <= b; n++) nums.push(String(n)); }
            for (const x of limpio.replace(/\b\d{1,3}\s*(?:-|–|a(?:l)?)\s*\d{1,3}\b/g, ' ').matchAll(/\b(\d{1,3}(?:\.\d{1,2})?)\b/g)) nums.push(x[1]);
          }
          for (const n of nums) {
            const a = leerArticulo(d.id, n) || (d.articulos || []).find(x => x.num === n);
            const k = d.id + '::' + (a ? a.id : n);
            if (vistos.has(k)) { vistos.get(k).veces++; continue; }
            const item = { d, a, n, sigla: m[1], veces: 1 };
            vistos.set(k, item);
            if (a) res.push(item); else noExisten.push(item);
          }
        });
      }
    }
    return { encontrados: res, noExisten, fuera: [...fuera] };
  }

  function pintarVerificacion(r) {
    const caja = document.getElementById('verificar-res');
    if (!caja) return;
    const total = r.encontrados.length;
    if (!total && !r.noExisten.length) { caja.innerHTML = '<div class="alerta-caja" style="margin-top:12px">No encontré citas en el texto. Pega la respuesta completa de Claude (con las citas entre corchetes o la «Base legal»).</div>'; return; }
    const chips = r.encontrados.map((x, i) => `<button class="chip ref" data-ia="ir-verif" data-i="${i}">${esc(x.sigla + ' ' + x.a.num)}</button>`).join('');
    caja.innerHTML = `<div class="${r.noExisten.length ? 'alerta-caja' : 'info-caja'}" style="margin-top:12px">
        <b>${total} artículo${total === 1 ? '' : 's'} citado${total === 1 ? '' : 's'} ${r.noExisten.length ? '' : '— todos existen en la versión vigente.'}</b>
        ${r.noExisten.length ? `<div style="margin-top:6px"><b>No existen en la versión vigente de la app:</b> ${r.noExisten.map(x => esc(x.sigla + ' ' + x.n)).join(', ')}. Pídele a Claude que lo revise.</div>` : ''}
        ${r.fuera.length ? `<div style="margin-top:6px">Normas citadas que no están en la app: ${r.fuera.map(esc).join(', ')}.</div>` : ''}
        <div style="margin-top:6px;font-size:14px">Ahora compara lo que dice la respuesta con el texto de cada artículo (cifras, plazos y responsables).</div></div>
      ${total ? `<div class="chips" style="margin:12px 0">${chips}</div>` : ''}
      <div class="refs">${r.encontrados.map((x, i) => `<div id="verif-${i}">${N.htmlRef({ docId: x.d.id, d: x.d, fav: (E.fuentes.favoritos || []).find(f => f.id === x.d.id), a: x.a, num: x.a.num })}</div>`).join('')}</div>`;
  }

  function textoFaltantes(r) {
    const arts = r.encontrados.map(u => formatear(u.d, u.a, 12000).replace(' […texto recortado; pide el artículo con leer_articulo si lo necesitas completo]', ' […texto recortado]')).join('\n\n');
    const ausentes = r.noEnApp.concat(r.sinHallar);
    return `Te envío los artículos que pediste en «Artículos que faltaron», con el texto VIGENTE de mi app (LOSNCP reformada en 2025; Reglamento con el Decreto 461 de 2026).
- Usa solo estos textos y los que te envié antes. Descarta cualquier texto normativo que hayas obtenido de otra fuente o de memoria.
- Actualiza tu respuesta completa con el mismo formato y quita la marca «provisional» de lo que estos artículos resuelvan.${ausentes.length ? `
- Estas normas o artículos NO están en mi app: ${ausentes.join('; ')}. No supongas su contenido; indica qué parte de la respuesta depende de ellos.` : ''}

ARTÍCULOS VIGENTES:

${arts || '(ninguno de los pedidos está en la app)'}`;
  }

  function copiarTexto(t) {
    // Copia síncrona (funciona en Safari/iPad dentro del toque) y, de respaldo, la API del portapapeles.
    let ok = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      ok = document.execCommand('copy'); ta.remove();
    } catch { }
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(t).catch(() => { });
    return ok || !!navigator.clipboard;
  }

  function llevarAClaude(pregunta) {
    pregunta = pregunta.trim();
    if (pregunta.length < 8) { aviso('Escribe tu pregunta con un poco más de detalle.'); return; }
    if (!E.docs.size) { aviso('No hay textos cargados todavía.'); return; }
    const t = textoParaClaude(pregunta);
    const r0 = document.getElementById('respuesta');
    if (r0) r0._temas = temasRelacionados(pregunta, 3);
    const ok = copiarTexto(t);
    window.open('https://claude.ai/new', '_blank', 'noopener');
    const r = r0;
    if (r) r.innerHTML = `<div class="info-caja" style="margin-top:16px">${ok ? '<b>Copiado.</b> Se abrió Claude: toca el cuadro de mensaje, <b>mantén presionado → Pegar</b> y envía.' : 'No se pudo copiar automáticamente. Usa el botón de abajo y luego pega en Claude.'}
      Se copiaron tu pregunta, las instrucciones y ${t.split('\n### ').length - 1} artículos vigentes (${Math.round(t.length / 1000)} mil caracteres)${r && r._temas && r._temas.length ? `, incluidos los ${r._temas.length === 1 ? 'del tema' : 'de los temas'} de la guía: ${r._temas.map(x => '«' + esc(x.t.titulo) + '»').join(', ')}` : ''}. Al final de su respuesta, Claude te dirá si le faltó algún artículo.
      <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn peq" data-ia="recopiar">Copiar otra vez</button><a class="btn peq" href="https://claude.ai/new" target="_blank" rel="noopener">Abrir Claude</a></div></div>
      <section class="tarjeta" style="padding:16px 18px;margin-top:12px">
        <b>¿Claude pidió «Artículos que faltaron»?</b>
        <p style="margin:6px 0 8px;color:var(--texto-2);font-size:14px">Copia esa sección de la respuesta de Claude y pégala aquí. La app buscará esos artículos con su texto vigente y los copiará para que los pegues <b>en la misma conversación</b>.</p>
        <textarea id="faltantes" rows="4" placeholder="Ej.: RGLOSNCP Arts. 17 y 22&#10;LOSNCP Art. 21&#10;RGLOSNCP: recepción de obras"></textarea>
        <div style="margin-top:10px"><button class="btn primario" data-ia="faltantes">Buscar y copiar los artículos</button></div>
        <div id="faltantes-res"></div>
      </section>`;
    if (r) r._paraClaude = t;
  }

  // ------------------------------------------------------------ actualización de temas por reforma
  // Recibe un tema de un módulo y los artículos citados que cambiaron; devuelve una propuesta
  // de resumen y guía ajustados al texto vigente (el usuario la revisa antes de aplicarla).
  const ESQUEMA_PROPUESTA = {
    type: 'object',
    properties: {
      cambios: { type: 'string', description: 'Qué cambió en la norma y cómo afecta al tema, en 1 a 3 frases. Si no afecta, dilo.' },
      resumen: { type: 'string', description: 'Resumen del tema actualizado, un solo párrafo en español.' },
      guia: {
        type: ['object', 'null'],
        description: 'Guía de contenido actualizada, o null si el tema no tenía guía y no la necesita.',
        properties: {
          titulo: { type: 'string' },
          items: { type: 'array', items: { type: 'object', properties: { t: { type: 'string' }, d: { type: 'string' }, base: { type: 'string' } }, required: ['t', 'd', 'base'] } },
          nota: { type: 'string' },
        },
        required: ['titulo', 'items'],
      },
    },
    required: ['cambios', 'resumen', 'guia'],
  };

  N.proponerTema = async function (m, t, cambios, otros) {
    const api = cliente();
    const sistema = `Eres un editor jurídico experto en la normativa del Ecuador. Mantienes al día una guía práctica para servidores públicos (módulo "${m.titulo}"). Uno de sus temas cita artículos que fueron reformados. Tu tarea es actualizar el resumen y, si existe, la guía de contenido del tema para que reflejen fielmente el texto vigente.
Reglas:
- Usa solo los textos que recibes. No inventes requisitos, montos ni plazos.
- Conserva el estilo, el tono práctico y una extensión similar. Cambia solo lo que la reforma obliga a cambiar; si la reforma no afecta al contenido, devuelve el mismo texto y explícalo en "cambios".
- Puedes agregar, quitar o reordenar elementos de la guía si la reforma lo exige. En "base" cita artículos con el formato "LOSNCP 50; RGLOSNCP 269".
- Si un artículo ya no consta (derogado o renumerado), elimina o corrige las afirmaciones que dependían de él e indícalo.
- Responde únicamente llamando a la herramienta guardar_propuesta.`;
    const contenido = `TEMA ACTUAL\nTítulo: ${t.titulo}\nResumen: ${t.resumen}\nGuía: ${t.guia ? JSON.stringify(t.guia) : '(sin guía)'}\n\n` +
      `ARTÍCULOS QUE CAMBIARON\n${cambios.map(c => `### ${c.cita}${c.titulo ? ' · ' + c.titulo : ''}\n[Texto anterior]\n${c.anterior}\n[Texto vigente]\n${c.vigente}`).join('\n\n')}\n\n` +
      `OTROS ARTÍCULOS CITADOS POR EL TEMA (texto vigente, sin cambios)\n${otros.map(o => `### ${o.cita}${o.titulo ? ' · ' + o.titulo : ''}\n${o.texto}`).join('\n\n') || '(ninguno)'}`;
    const msg = await api.messages.create({
      model: MODELO,
      max_tokens: 12000,
      system: sistema,
      tools: [{ name: 'guardar_propuesta', description: 'Guarda la propuesta de tema actualizado.', input_schema: ESQUEMA_PROPUESTA }],
      tool_choice: { type: 'tool', name: 'guardar_propuesta' },
      messages: [{ role: 'user', content: contenido }],
    });
    if (msg.stop_reason === 'refusal') throw new Error('el modelo no generó la propuesta');
    if (msg.stop_reason === 'max_tokens') throw new Error('la propuesta quedó incompleta');
    const uso = msg.content.find(b => b.type === 'tool_use');
    const p = uso && uso.input;
    if (!p || typeof p.resumen !== 'string' || !p.resumen.trim()) throw new Error('respuesta sin resumen');
    if (p.guia && !(Array.isArray(p.guia.items) && p.guia.items.every(x => x && typeof x.t === 'string'))) throw new Error('guía con formato inválido');
    if (p.guia && !p.guia.items.length) p.guia = null;
    return p;
  };

  // ------------------------------------------------------------ Markdown seguro y citas enlazadas
  function enlazarCitas(html) {
    const siglas = {};
    for (const d of E.docs.values()) if (d.sigla) siglas[d.sigla.toUpperCase()] = d.id;
    return html.replace(/\[([A-ZÁÉÍÓÚ]{2,10})\s+((?:Art\.?\s*)?[0-9]{1,3}(?:-[0-9]{2})?(?:\.[0-9]+)?(?:\s*(?:bis|ter))?|(?:D[GTDRF])\s+[A-Za-zÁÉÍÓÚáéíóú ]+?)([^\]]*)\]/g, (m, sig, num, resto) => {
      const docId = siglas[sig.toUpperCase()];
      if (!docId) return `<span class="cita">${m}</span>`;
      const a = leerArticulo(docId, num.replace(/^Art\.?\s*/i, '').trim());
      return a ? `<a class="cita" href="#/doc/${esc(docId)}/${esc(a.id)}">${m.slice(1, -1)}</a>` : `<span class="cita">${m.slice(1, -1)}</span>`;
    });
  }

  function markdown(md) {
    const lineas = esc(md).split('\n');
    let out = '', lista = null;
    const cerrar = () => { if (lista) { out += `</${lista}>`; lista = null; } };
    const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/_(.+?)_/g, '<i>$1</i>');
    for (const l of lineas) {
      let m;
      if ((m = l.match(/^#{1,4}\s+(.*)$/))) { cerrar(); out += `<h3>${inline(m[1])}</h3>`; }
      else if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) { if (lista !== 'ol') { cerrar(); out += '<ol>'; lista = 'ol'; } out += `<li>${inline(m[1])}</li>`; }
      else if ((m = l.match(/^\s*[-*•]\s+(.*)$/))) { if (lista !== 'ul') { cerrar(); out += '<ul>'; lista = 'ul'; } out += `<li>${inline(m[1])}</li>`; }
      else if (!l.trim()) { cerrar(); }
      else { cerrar(); out += `<p>${inline(l)}</p>`; }
    }
    cerrar();
    return enlazarCitas(out);
  }

  const aTextoPlano = md => md.replace(/^#{1,4}\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/_(.+?)_/g, '$1');

  // ------------------------------------------------------------ vista
  function vista(q) {
    const v = document.getElementById('vista');
    const clave = LS.get('claveApi', '');
    const faltan = E.fuentes.favoritos.filter(f => f.modo === 'importar' && !E.docs.has(f.id));
    const historial = LS.get('consultas', []);
    v.innerHTML = `
      <div class="encabezado"><div><h1>Consulta legal</h1>
        <p>Pregunta en tus palabras. La respuesta se fundamenta en la LOSNCP, el Reglamento, las NCI, los módulos de procedimientos de contratación, administración de contratos, discapacidad, vivienda y catastro y planificación urbana y los documentos cargados, citando cada artículo.</p></div>
        <span class="firma">by Hernando Mendoza</span></div>
      <div class="cq-grid"><div class="cq-main">
      ${faltan.length ? `<div class="info-caja">Para respuestas completas importa ${faltan.map(f => `<a href="#/doc/${f.id}">${esc(f.sigla)}</a>`).join(' y ')}. Por ahora solo se consultarán los textos cargados.</div>` : ''}
      <section class="tarjeta" style="padding:18px">
        <textarea id="pregunta" rows="3" placeholder="Ej.: ¿Cuál es el procedimiento para aplicar multas por incumplimiento del cronograma?">${esc(q || '')}</textarea>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center">
          <button class="btn primario" data-ia="preguntar">${icono.buscar} Preguntar</button>
          <button class="btn" data-ia="claude" title="Análisis más profundo con Claude (usa tu clave de API)">Análisis con Claude</button>
          <a class="btn" href="${esc(LS.get('enlaceAsesor', '') || 'https://claude.ai/projects')}" target="_blank" rel="noopener" title="Abre tu proyecto «Asesor Normativa CP» en Claude (usa el conector con tu normativa vigente)">Asesor en Claude ↗</a>
          <button class="btn" data-ia="llevar" title="Copia la pregunta con los artículos vigentes y abre Claude para pegarla">Llevar a Claude</button>
          <button class="btn" data-ia="solo-base">Solo ver la base legal</button>
          <button class="btn peq" data-ia="config" style="margin-left:auto">${clave ? 'Clave de API configurada ✓' : 'Configurar clave de API'}</button>
        </div>
        <p style="margin:10px 0 0;font-size:13px;color:var(--texto-2)">${E.acceso && !E.acceso.ia ? 'La IA gratuita no está habilitada en este equipo: “Preguntar” te muestra los artículos relacionados. ' : ''}<b>Preguntar</b> usa la IA gratuita de la app (consultas sencillas: ubicar la norma, plazos, pasos). Para casos complejos usa <b>Llevar a Claude</b> (con tu suscripción, sin costo por consulta: copia la pregunta con el texto vigente y abre Claude para que la pegues) o <b>Análisis con Claude</b> (dentro de la app, con clave de API).</p>
        <div class="chips" style="margin-top:14px">${EJEMPLOS.map(e => `<button class="chip" data-ejemplo="${esc(e)}">${esc(e)}</button>`).join('')}</div>
      </section>
      <div id="config-ia"></div>
      <div id="respuesta"></div>
      <section class="tarjeta" style="padding:18px;margin-top:16px">
        <h2 style="margin:0 0 4px;font-size:17px">Verificar una respuesta de Claude</h2>
        <p style="margin:0 0 10px;font-size:14px;color:var(--texto-2)">Pega aquí la respuesta del <b>Asesor en Claude</b>: la app muestra el texto vigente de cada artículo citado y te avisa si alguno no existe. <button class="btn peq" data-ia="asesor-enlace" style="margin-left:4px">${LS.get('enlaceAsesor', '') ? 'Cambiar enlace del Asesor' : 'Guardar enlace del Asesor'}</button></p>
        <textarea id="verificar" rows="4" placeholder="Pega la respuesta completa de Claude…"></textarea>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn primario" data-ia="verificar">Verificar citas</button><button class="btn peq" data-ia="pegar-verificar">Pegar del portapapeles</button></div>
        <div id="verificar-res"></div>
      </section>
      ${historial.length ? `<h2 class="seccion">Consultas anteriores</h2><div class="tarjeta lista">${historial.map((h, i) => `<button class="fila" data-hist="${i}" style="border:none;background:none;width:100%;text-align:left;cursor:pointer;border-bottom:1px solid var(--borde)"><div class="grow"><div class="t">${esc(h.pregunta)}</div><div class="s">${esc(N.fechaCorta(h.fecha))}</div></div></button>`).join('')}</div>` : ''}
      </div><aside id="uso-ia" class="tarjeta uso-ia" hidden></aside></div>`;
    cargarUso();
  }

  // ------------------------------------------------------------ consumo de la IA gratuita
  const usd = (n, dec = 2) => '$' + Number(n || 0).toFixed(dec).replace('.', ',');
  const miles = n => Math.round(n || 0).toLocaleString('es-EC');
  const fechaCortaUso = f => { const [y, m, d] = f.split('-'); return `${+d} ${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][+m - 1]}`; };
  async function cargarUso() {
    try {
      const r = await fetch('/_acceso/ia/uso', { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) return;
      const u = await r.json();
      if (u.permitido === false) return;
      pintarUso(u);
    } catch { }
  }
  function pintarUso(u) {
    const a = document.getElementById('uso-ia');
    if (!a || !u || !u.hoy) return;
    const pct = Math.min(100, u.hoy.neuronas / u.gratisDia * 100);
    const pasado = u.hoy.neuronas >= u.gratisDia;
    a.hidden = false;
    a.innerHTML = `<h2>Consumo de la IA gratuita</h2>
      <div class="uso-bloque">
        <div class="uso-fila"><span>Hoy</span><b>${miles(u.hoy.neuronas)} de ${miles(u.gratisDia)}</b></div>
        <div class="uso-barra${pasado ? ' pasado' : pct > 75 ? ' alto' : ''}"><span style="width:${pct.toFixed(1)}%"></span></div>
        <div class="uso-nota">neuronas usadas · ${u.hoy.consultas} ${u.hoy.consultas === 1 ? 'consulta' : 'consultas'}</div>
        ${pasado
          ? `<div class="uso-alerta">Ya usaste el cupo gratis de hoy. Cada consulta adicional cuesta ≈ ${usd(u.porConsulta.usd, 3)}.</div>`
          : `<div class="uso-ok">Te quedan ≈ <b>${u.restantesHoy}</b> consultas gratis hoy.</div>`}
        <div class="uso-nota">El cupo gratis se reinicia todos los días a las 19:00 (hora de Ecuador).</div>
      </div>
      <div class="uso-bloque">
        <div class="uso-fila"><span>Pasado el cupo</span><b>≈ ${usd(u.porConsulta.usd, 3)} / consulta</b></div>
        <div class="uso-nota">${usd(u.usdPor1000, 3)} por cada 1.000 neuronas · una consulta usa ≈ ${miles(u.porConsulta.neuronas)}</div>
      </div>
      <div class="uso-bloque">
        <div class="uso-fila"><span>Período ${fechaCortaUso(u.periodo.desde)} – ${fechaCortaUso(u.periodo.hasta)}</span></div>
        <div class="uso-fila"><span>Consultas</span><b>${miles(u.periodo.consultas)}</b></div>
        <div class="uso-fila"><span>Extra a pagar (IA)</span><b>${usd(u.periodo.usdExtra)}</b></div>
        <div class="uso-fila"><span>Plan Workers (fijo)</span><b>$5,00</b></div>
        <div class="uso-fila total"><span>Total estimado</span><b>${usd(5 + u.periodo.usdExtra)}</b></div>
      </div>
      <p class="uso-pie">Valores estimados por la app, solo de esta página. El dato oficial está en Cloudflare → AI → Workers AI.</p>`;
  }

  function pintarConfig() {
    const c = document.getElementById('config-ia');
    if (!c) return;
    c.innerHTML = `<section class="tarjeta" style="padding:20px;margin-top:16px">
      <h2 style="margin:0 0 6px;font:600 19px var(--serif)">Activar el análisis con Claude</h2>
      <p style="margin:0 0 10px;color:var(--texto-2)">Las respuestas interpretadas las genera Claude (Anthropic) con tu propia clave. <b>No es una suscripción</b>: pagas solo por uso, normalmente unos centavos de dólar por consulta, y puedes recargar el saldo que quieras.</p>
      <ol class="pasos">
        <li>Crea una cuenta en <a href="https://platform.claude.com/" target="_blank" rel="noopener">platform.claude.com</a> y añade saldo en <i>Billing</i>.</li>
        <li>En <i>API Keys</i> crea una clave y pégala aquí. Se guarda solo en este iPad.</li>
      </ol>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
        <input id="clave-api" type="password" autocomplete="off" placeholder="sk-ant-…" style="flex:1;min-width:220px;padding:10px 12px;border-radius:10px;border:1px solid var(--borde);background:var(--papel);font-size:16px">
        <button class="btn primario" data-ia="guardar-clave">Guardar</button>
        ${LS.get('claveApi', '') ? '<button class="btn" data-ia="borrar-clave">Borrar clave</button>' : ''}
      </div>
      <p style="margin:10px 0 0;font-size:13px;color:var(--texto-2)">Sin clave igual puedes usar “Preguntar” (IA gratuita) o “Solo ver la base legal”.</p>
    </section>`;
  }

  function pintarBase(usados, titulo) {
    if (!usados.length) return '';
    const claves = new Set();
    const unicos = usados.filter(u => { const k = u.d.id + '::' + u.a.id; if (claves.has(k)) return false; claves.add(k); return true; });
    return `<h2 class="seccion">${esc(titulo)} <span class="cuenta">${unicos.length}</span></h2>
      <div class="tarjeta lista">${unicos.map(u => `<a class="res" href="#/doc/${esc(u.d.id)}/${esc(u.a.id)}"><div class="t"><span class="num">${esc((u.d.sigla ? u.d.sigla + ' ' : '') + u.a.num)}</span> ${esc(u.a.titulo || '')}</div><div class="s">${esc(u.a.texto.slice(0, 220))}…</div></a>`).join('')}</div>`;
  }

  function guardarHistorial(pregunta, texto, usados) {
    const h = LS.get('consultas', []);
    h.unshift({ pregunta, texto, fecha: new Date().toISOString().slice(0, 10), base: usados.map(u => [u.d.id, u.a.id]) });
    LS.set('consultas', h.slice(0, 25));
  }

  function mostrarRespuesta(pregunta, texto, usados, cargando, motor) {
    const r = document.getElementById('respuesta');
    if (!r) return;
    r.innerHTML = `<article class="tarjeta respuesta-ia" style="margin-top:16px">
      <div class="resp-cab"><div><div class="sigla">CONSULTA</div><b>${esc(pregunta)}</b></div>
        ${cargando ? '' : `<div style="display:flex;gap:4px"><button class="icono-btn" data-ia="copiar" title="Copiar">${icono.copiar}</button><button class="icono-btn" data-ia="pdf" title="Exportar PDF">${icono.pdf}</button><button class="icono-btn" data-ia="img" title="Exportar imagen">${icono.img}</button></div>`}</div>
      <div class="resp-cuerpo" id="resp-cuerpo">${texto ? markdown(texto) : ''}</div>
      <div class="resp-estado" id="resp-estado" ${cargando ? '' : 'hidden'}><span class="girando"></span><span id="resp-estado-txt">Analizando la normativa…</span></div>
      ${cargando ? '' : `<p class="resp-aviso">${motor === 'gratis' ? 'Respuesta de la IA gratuita a partir de los artículos mostrados abajo. Es útil para orientarte; para un análisis fino usa “Análisis con Claude”.' : 'Respuesta generada con IA a partir de los textos cargados.'} Verifica las citas en el texto oficial antes de usarla en un documento. · by Hernando Mendoza</p>`}
    </article>${cargando ? '' : pintarBase(usados, 'Base legal consultada')}`;
    r._datos = { pregunta, texto, usados };
  }

  async function ejecutar(pregunta, modo) {
    pregunta = pregunta.trim();
    if (pregunta.length < 8) { aviso('Escribe tu pregunta con un poco más de detalle.'); return; }
    if (!E.docs.size) { aviso('No hay textos cargados todavía.'); return; }
    const soloBase = modo === 'base';
    if (soloBase || (modo === 'claude' && !LS.get('claveApi', ''))) {
      const usados = buscarLocal(pregunta, 'todos', 15);
      const r = document.getElementById('respuesta');
      r.innerHTML = (soloBase ? '' : `<div class="info-caja" style="margin-top:16px">Configura tu clave de API para usar el análisis con Claude. Mientras tanto puedes usar “Preguntar” (IA gratuita). Estos son los artículos relacionados:</div>`) +
        (pintarBase(usados, 'Artículos relacionados con tu pregunta') || '<div class="vacio">No se encontraron artículos relacionados.</div>');
      if (!soloBase) pintarConfig();
      return;
    }
    const gratis = modo !== 'claude';
    if (gratis && E.acceso && !E.acceso.ia) {
      const usados = buscarLocal(pregunta, 'todos', 15);
      document.getElementById('respuesta').innerHTML = `<div class="info-caja" style="margin-top:16px">La IA gratuita no está habilitada en este equipo (la autoriza el administrador). Puedes usar “Análisis con Claude” con tu propia clave. Estos son los artículos relacionados:</div>` +
        (pintarBase(usados, 'Artículos relacionados con tu pregunta') || '<div class="vacio">No se encontraron artículos relacionados.</div>');
      return;
    }
    const botones = [...document.querySelectorAll('[data-ia="preguntar"],[data-ia="claude"]')];
    botones.forEach(b => { b.disabled = true; });
    mostrarRespuesta(pregunta, '', [], true);
    let ultimo = '';
    try {
      const alTexto = t => { ultimo = t; const c = document.getElementById('resp-cuerpo'); if (c) c.innerHTML = markdown(t); };
      const alEstado = e => { const s = document.getElementById('resp-estado-txt'); if (s) s.textContent = e; };
      const { texto, usados } = await (gratis ? preguntarGratis : preguntar)(pregunta, alTexto, alEstado);
      mostrarRespuesta(pregunta, texto, usados, false, gratis ? 'gratis' : 'claude');
      guardarHistorial(pregunta, texto, usados);
    } catch (e) {
      console.error(e);
      const st = e && e.status;
      const msg = e && e.gratis ? (
          st === 401 ? 'Tu sesión expiró. Recarga la página para volver a entrar.'
          : st === 403 ? 'La IA gratuita no está habilitada en este equipo (la autoriza el administrador). Puedes usar “Análisis con Claude” con tu propia clave.'
          : st === 404 || st === 405 ? 'La IA gratuita solo funciona en la dirección principal de la app.'
          : !navigator.onLine ? 'Sin conexión a internet. Puedes usar “Solo ver la base legal”, que funciona sin conexión.'
          : 'La IA gratuita no pudo responder (' + ((e && e.message) || e) + '). Inténtalo de nuevo o usa “Análisis con Claude”.')
        : st === 401 ? 'La clave de API no es válida. Revísala en “Configurar clave de API”.'
        : st === 402 || /credit|balance|billing/i.test(e && e.message) ? 'Tu cuenta de API no tiene saldo. Recarga en platform.claude.com → Billing.'
        : st === 429 ? 'Demasiadas consultas seguidas. Espera un momento e inténtalo de nuevo.'
        : !navigator.onLine ? 'Sin conexión a internet. Puedes usar “Solo ver la base legal”, que funciona sin conexión.'
        : 'No se pudo completar la consulta: ' + ((e && e.message) || e);
      mostrarRespuesta(pregunta, ultimo, [], false, gratis ? 'gratis' : 'claude');
      document.getElementById('respuesta').insertAdjacentHTML('afterbegin', `<div class="alerta-caja" style="margin-top:16px">${esc(msg)}</div>`);
    } finally {
      document.querySelectorAll('[data-ia="preguntar"],[data-ia="claude"]').forEach(b => { b.disabled = false; });
    }
  }

  document.addEventListener('click', async e => {
    const ej = e.target.closest('[data-ejemplo]');
    if (ej) { const t = document.getElementById('pregunta'); t.value = ej.dataset.ejemplo; t.focus(); return; }
    const h = e.target.closest('[data-hist]');
    if (h) {
      const item = LS.get('consultas', [])[+h.dataset.hist];
      if (!item) return;
      const usados = (item.base || []).map(([d, a]) => { const doc = E.docs.get(d); const art = doc && doc.articulos.find(x => x.id === a); return doc && art ? { d: doc, a: art } : null; }).filter(Boolean);
      document.getElementById('pregunta').value = item.pregunta;
      mostrarRespuesta(item.pregunta, item.texto, usados, false);
      document.getElementById('respuesta').scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    const b = e.target.closest('[data-ia]');
    if (!b) return;
    const acc = b.dataset.ia;
    if (acc === 'preguntar' || acc === 'solo-base' || acc === 'claude') return ejecutar(document.getElementById('pregunta').value, acc === 'solo-base' ? 'base' : acc === 'claude' ? 'claude' : 'gratis');
    if (acc === 'llevar') { llevarAClaude(document.getElementById('pregunta').value); return; }
    if (acc === 'faltantes') {
      const txt = (document.getElementById('faltantes') || {}).value || '';
      if (txt.trim().length < 3) { aviso('Pega primero la sección «Artículos que faltaron».'); return; }
      const res = articulosDesdeFaltantes(txt);
      const t = textoFaltantes(res);
      const ok = copiarTexto(t);
      const caja = document.getElementById('faltantes-res');
      const ausentes = res.noEnApp.concat(res.sinHallar);
      if (caja) caja.innerHTML = `<div class="${res.encontrados.length ? 'info-caja' : 'alerta-caja'}" style="margin-top:12px">
        ${res.encontrados.length ? `<b>${ok ? 'Copiado.' : 'Listo.'}</b> Pégalo en la misma conversación de Claude. Artículos encontrados (${res.encontrados.length}): ${res.encontrados.map(u => esc((u.d.sigla || u.d.id) + ' ' + u.a.num)).join(', ')}.` : 'No se encontró en la app ninguno de los artículos pedidos.'}
        ${ausentes.length ? `<div style="margin-top:8px"><b>No están en la app</b> (se le pidió a Claude que no los suponga): ${ausentes.map(esc).join('; ')}.</div>` : ''}
        ${res.encontrados.length ? '<div style="margin-top:10px"><button class="btn peq" data-ia="recopiar-falt">Copiar otra vez</button></div>' : ''}</div>`;
      if (caja) caja._t = t;
      return;
    }
    if (acc === 'verificar') {
      const txt = (document.getElementById('verificar') || {}).value || '';
      if (txt.trim().length < 10) { aviso('Pega primero la respuesta de Claude.'); return; }
      pintarVerificacion(citasDeRespuesta(txt));
      return;
    }
    if (acc === 'ir-verif') { const el = document.getElementById('verif-' + b.dataset.i); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (acc === 'pegar-verificar') {
      try { const t = await navigator.clipboard.readText(); document.getElementById('verificar').value = t; if (t.trim()) pintarVerificacion(citasDeRespuesta(t)); } catch { aviso('Mantén presionado el recuadro y elige «Pegar».'); }
      return;
    }
    if (acc === 'asesor-enlace') {
      const v = prompt('Pega el enlace de tu proyecto «Asesor Normativa CP» (ábrelo en claude.ai y copia la dirección; empieza con https://claude.ai/project/):', LS.get('enlaceAsesor', ''));
      if (v === null) return;
      const u = v.trim();
      if (u && !/^https:\/\/claude\.ai\//.test(u)) { aviso('El enlace debe empezar con https://claude.ai/'); return; }
      LS.set('enlaceAsesor', u); aviso(u ? 'Enlace guardado' : 'Enlace borrado'); vista(document.getElementById('pregunta').value); return;
    }
    if (acc === 'recopiar-falt') { const c = document.getElementById('faltantes-res'); if (c && c._t) aviso(copiarTexto(c._t) ? 'Copiado: pégalo en la misma conversación' : 'No se pudo copiar'); return; }
    if (acc === 'recopiar') { const t = document.getElementById('respuesta')._paraClaude; if (t) aviso(copiarTexto(t) ? 'Copiado: pégalo en Claude' : 'No se pudo copiar'); return; }
    if (acc === 'config') { pintarConfig(); document.getElementById('config-ia').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (acc === 'guardar-clave') {
      const v = document.getElementById('clave-api').value.trim();
      if (!/^sk-ant-/.test(v)) { aviso('La clave debe empezar con “sk-ant-”.'); return; }
      LS.set('claveApi', v); aviso('Clave guardada en este iPad'); vista(document.getElementById('pregunta').value); return;
    }
    if (acc === 'borrar-clave') { LS.set('claveApi', ''); aviso('Clave borrada'); vista(document.getElementById('pregunta').value); return; }
    const datos = document.getElementById('respuesta') && document.getElementById('respuesta')._datos;
    if (!datos) return;
    const frag = {
      sigla: 'Consulta', docTitulo: 'Consulta legal · by Hernando Mendoza', num: 'legal ' + new Date().toISOString().slice(0, 10), titulo: datos.pregunta, grupo: '',
      texto: aTextoPlano(datos.texto), nota: 'Respuesta generada con IA a partir de la normativa cargada; verifique las citas en el texto oficial.',
      fuente: datos.usados.map(u => (u.d.sigla ? u.d.sigla + ' ' : '') + u.a.num).join(', ') || 'Normativa cargada en la app',
    };
    if (acc === 'copiar') { try { await navigator.clipboard.writeText(`${datos.pregunta}\n\n${frag.texto}`); aviso('Respuesta copiada'); } catch { aviso('No se pudo copiar'); } }
    if (acc === 'pdf' || acc === 'img') N.exportar([frag], acc);
  });

  document.addEventListener('keydown', e => {
    if (e.target && e.target.id === 'pregunta' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ejecutar(e.target.value, 'gratis');
  });

  N.vistas.preguntar = vista;
  N.buscarLocal = buscarLocal;
})();
