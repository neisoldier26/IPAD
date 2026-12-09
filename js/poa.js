/* Módulo POA y PAC: consultor de reformas y calendario según la fecha.
   Responde, para el tipo de entidad y la fecha elegidos, si una acción sobre el POA,
   el PAC o el presupuesto es posible, quién la aprueba, qué le toca al área requirente
   y qué alertas de calendario aplican (cierre, año de posesión, campaña electoral).
   Todo se calcula en el dispositivo con la normativa cargada en la app. */
(function () {
  'use strict';
  const N = window.NCP;
  if (!N) return;
  const { esc, LS } = N;

  const ENT = {
    gadm: 'Municipio o prefectura (GAD)',
    gadp: 'Junta parroquial rural (GAD)',
    epgad: 'Empresa pública de un GAD',
    epnac: 'Empresa pública nacional',
    pge: 'Entidad del Presupuesto General del Estado',
  };
  const ACC = {
    traspaso: 'Mover saldo entre partidas del mismo programa',
    entreprog: 'Mover saldo a otro programa o área',
    incremento: 'Aumentar el presupuesto (suplemento o incremento)',
    invcorr: 'Pasar recursos de inversión a gasto corriente',
    pac: 'Reformar el PAC (incluir, cambiar o quitar un proceso)',
    poa: 'Reformar el POA (metas, actividades, cronograma)',
    contratar: 'Iniciar una contratación o comprometer recursos',
    proyecto: 'Incluir un proyecto de inversión nuevo',
    reduccion: 'Reducir el presupuesto por menores ingresos',
    anterior: 'Pagar algo recibido o contratado el año anterior',
  };
  const PRESIDENCIAL = ['2025-05-24', '2029-05-24']; // posesión presidencial (COPFP 107; RCOPFP 82)
  const esGAD = e => e === 'gadm' || e === 'gadp';
  const esEP = e => e === 'epgad' || e === 'epnac';

  // ------------------------------------------------------------ utilidades
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const leerFecha = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, (m || 1) - 1, d || 1); };
  const larga = s => { const d = leerFecha(s); return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
  const dias = (a, b) => Math.round((leerFecha(b) - leerFecha(a)) / 864e5);

  function ref(r) {
    const x = N.resolverRef(r);
    const et = N.etiquetaRef ? N.etiquetaRef(x) : r;
    return `<a class="chip ref" href="#/doc/${esc(x.docId)}${x.a ? '/' + esc(x.a.id) : ''}">${esc(et)}</a>`;
  }
  const refs = lista => (lista || []).map(ref).join('');

  // Años de posesión de autoridades seccionales: los del calendario electoral del módulo y cada 4 años.
  function posesionGAD(m, anio) {
    const base = (m.calendarioElectoral || []).filter(c => c.tipo === 'seccionales' && c.posesion).map(c => c.posesion);
    for (const p of base) {
      const a0 = +p.slice(0, 4);
      if (anio >= a0 && (anio - a0) % 4 === 0) return `${anio}${p.slice(4)}`;
    }
    return null;
  }
  function posesionPres(anio) { return PRESIDENCIAL.find(p => +p.slice(0, 4) === anio) || null; }

  // ------------------------------------------------------------ reglas
  function evaluar(m, ent, acc, f) {
    const d = leerFecha(f), mes = d.getMonth() + 1, anio = d.getFullYear();
    const r = { v: 'cond', aprueba: '', tuyo: [], req: [], no: [], base: [] };
    const tuyoInforme = 'Informe técnico de tu dirección: qué cambia, por qué no se previó, que el saldo que se mueve no está comprometido y cómo cambian las metas del POA.';
    switch (acc) {
      case 'traspaso':
        if (esGAD(ent)) {
          r.aprueba = 'El ejecutivo del GAD (alcalde, prefecto o presidente de la junta), de oficio o previo informe del responsable financiero. Luego debe informar al legislativo en la sesión más próxima.';
          r.req = ['Crédito disponible y no comprometido en la partida de origen.', 'Causa: el gasto no se hará por causas imprevistas, o se demuestra un excedente de disponibilidades.', 'Dentro de la misma área, programa o subprograma.'];
          r.no = ['No para egresos que el legislativo negó, ni para crear cargos o subir sueldos (salvo excepciones), ni desde programas de planes generales o regionales de desarrollo, ni desde el servicio de la deuda (COOTAD 257).'];
          r.base = ['cootad:256', 'cootad:257', 'cootad:258'];
        } else if (ent === 'epgad') {
          r.aprueba = 'El gerente general de la empresa (o quien tenga la delegación según el reglamento interno de presupuesto).';
          r.req = ['Entre partidas de un mismo programa.', 'Saldo no comprometido y gasto conforme al presupuesto aprobado por el directorio.'];
          r.base = ['cootad:271', 'loep:11'];
        } else if (ent === 'epnac') {
          r.aprueba = 'Según la normativa interna de presupuesto aprobada por el directorio (normalmente el gerente general dentro de un mismo programa).';
          r.req = ['Saldo no comprometido; sin alterar el presupuesto aprobado por el directorio ni los techos plurianuales.'];
          r.base = ['loep:9', 'loep:11', 'rcopfp:105'];
        } else {
          r.aprueba = 'La propia institución (máxima autoridad o delegado, a través de la unidad financiera en el e-SIGEF) si se trata de grupos de gasto no controlados y no cambian el monto total ni la composición grupo-fuente. Si toca grupos controlados (por ejemplo, personal) o la fuente de financiamiento, la aprueba el MEF.';
          r.req = ['Saldo disponible no comprometido.', 'Resolución presupuestaria con informe técnico que la justifique.'];
          r.base = ['rcopfp:105', 'copfp:114'];
        }
        r.tuyo = [tuyoInforme, 'Si cambia lo que se va a contratar, pide también la reforma del PAC.'];
        break;
      case 'entreprog':
        if (esGAD(ent)) {
          r.aprueba = 'El legislativo del GAD (concejo, consejo o junta), a petición del ejecutivo y previo informe del responsable financiero. Si es entre partidas de un mismo programa o subprograma, basta el ejecutivo.';
          r.req = ['Saldo disponible no comprometido.', 'Mismas prohibiciones del art. 257 del COOTAD.'];
          r.base = ['cootad:256', 'cootad:257'];
        } else if (ent === 'epgad') {
          r.aprueba = 'El gerente general, con informe favorable del directorio (traspasos entre partidas de programas diferentes).';
          r.req = ['Informe favorable del directorio antes de autorizar.', 'Saldo no comprometido.'];
          r.base = ['cootad:271', 'loep:9'];
        } else if (ent === 'epnac') {
          r.aprueba = 'Directorio o gerente según la normativa interna; si altera el plan de inversiones, el directorio.';
          r.base = ['loep:9', 'loep:11', 'copfp:60'];
        } else {
          r.aprueba = 'La institución, si son programas propios o entre sus entidades operativas desconcentradas, en grupos no controlados y sin alterar el total. Si es entre instituciones o con grupos controlados, el MEF. Si afecta proyectos de inversión del PAI, con lineamientos o dictamen de la Secretaría Nacional de Planificación.';
          r.base = ['rcopfp:105', 'rcopfp:106.1', 'copfp:118'];
        }
        r.tuyo = [tuyoInforme, 'Si tu programa cede recursos: deja por escrito qué metas se reducen o por qué el saldo no se necesita.'];
        break;
      case 'incremento':
        if (esGAD(ent)) {
          r.aprueba = 'El legislativo del GAD aprueba el suplemento de crédito, a pedido del ejecutivo y con informe financiero.';
          r.req = ['Necesidad urgente que no se pudo prever.', 'No se puede cubrir con la partida de imprevistos ni con traspasos.', 'Nueva fuente de ingreso o mayor rendimiento demostrado de las existentes.', 'No puede disminuir otras partidas del presupuesto.'];
          if (mes <= 6) { r.v = 'no'; r.etiqueta = 'No ahora (salvo emergencia)'; r.no.push(`Estamos en el primer semestre (${MESES[mes - 1]}): los suplementos solo se solicitan en el segundo semestre, salvo situación de emergencia (COOTAD 260).`); }
          r.base = ['cootad:259', 'cootad:260'];
        } else if (ent === 'epgad') {
          r.aprueba = 'El gerente, si el suplemento es dentro de un mismo programa; entre programas, con informe favorable del directorio.';
          r.req = ['Fuente de financiamiento identificada (ingresos propios, transferencias o endeudamiento autorizado).'];
          r.base = ['cootad:271', 'copfp:DG Segunda'];
        } else if (ent === 'epnac') {
          r.aprueba = 'El directorio (aprueba el presupuesto y su ejecución), con fuente de financiamiento identificada.';
          r.base = ['loep:9', 'copfp:DG Segunda', 'copfp:118'];
        } else {
          r.aprueba = 'El MEF: los aumentos que alteran el techo del PGE los hace el ente rector de las finanzas públicas (hasta el 5 % del PGE; lo demás, la Asamblea). La entidad solo lo solicita en el e-SIGEF con su justificación.';
          r.req = ['Todo incremento debe contar con financiamiento.', 'Si es inversión: dictamen favorable de Planificación por programa o proyecto.'];
          r.base = ['copfp:118', 'rcopfp:107', 'rcopfp:106.1'];
        }
        r.tuyo = ['Informe técnico de la necesidad, su urgencia y por qué no se pudo prever ni cubrir con traspasos.', 'Metas nuevas o ampliadas del POA y el ajuste del PAC.'];
        break;
      case 'invcorr':
        r.v = 'no';
        r.aprueba = 'Nadie: no está permitido financiar gasto corriente (permanente) con recursos de inversión o capital.';
        r.no = ['Los egresos permanentes se financian solo con ingresos permanentes (Constitución 286). Las normas técnicas de presupuesto del MEF prohíben las reformas que traspasen recursos de inversión o capital para cubrir gasto corriente.', 'La única excepción constitucional son los egresos permanentes de salud, educación y justicia, en situaciones excepcionales calificadas por la autoridad competente.'];
        if (ent === 'gadm') r.no.push('En provincias y municipios, además, se reduce el porcentaje de la regla de asignación mínima a inversión (68 % en 2027 y 70 % desde 2028).');
        r.base = ['constitucion:286', 'copfp:178', 'cootad:198.1'];
        r.tuyo = ['Si te lo piden, responde por escrito citando esta prohibición y propone alternativas: traspaso entre partidas corrientes o reducción de otro gasto corriente.'];
        break;
      case 'pac':
        r.aprueba = esEP(ent) ? 'El gerente general (aprueba el PAC y sus reformas) mediante resolución motivada.' : 'La máxima autoridad o su delegado, mediante resolución administrativa motivada.';
        r.req = ['Justificación técnica y económica, o caso fortuito o fuerza mayor debidamente sustentados.', 'Partida con saldo y, antes del proceso, certificación presupuestaria.', 'Código CPC de 9 dígitos, presupuesto estimativo y cronograma.', 'Publicar el PAC reformado en el Portal de Compras Públicas.'];
        r.no = ['La reforma del PAC no crea presupuesto: si no hay saldo, primero va la reforma presupuestaria.', 'No sirve para dividir una contratación en cuantías menores y eludir el procedimiento (LOSNCP DG Tercera).'];
        r.base = ['rglosncp:64', 'losncp:22', 'rglosncp:66', 'nci:406-02'].concat(esEP(ent) ? ['loep:11'] : []);
        r.tuyo = ['Informe de la dirección requirente con la justificación técnica y económica y el efecto en el POA.', 'Informe de necesidad y estudio de mercado si cambia el valor.'];
        break;
      case 'poa':
        r.aprueba = 'La propone tu dirección; la revisa la unidad de planificación; la aprueba la máxima autoridad (y, si mueve recursos, quien apruebe la reforma presupuestaria correspondiente).';
        r.req = ['Metas e indicadores actualizados y coherentes con el PDOT o el plan estratégico.', 'Si cambian montos, la reforma presupuestaria asociada.', 'Si cambian contrataciones, la reforma del PAC.'];
        if (ent === 'pge') r.req.push('En proyectos con dictamen de prioridad: solo se actualizan monto, plazo, componentes o metas; nunca los objetivos (RCOPFP 106).');
        r.base = ['nci:402-01', 'nci:200-02', 'rcopfp:106', 'cootad:234'];
        r.tuyo = [tuyoInforme];
        break;
      case 'contratar':
        r.aprueba = 'La máxima autoridad o su delegado aprueba el inicio del proceso; la unidad financiera emite la certificación presupuestaria.';
        r.req = ['La contratación consta en el PAC (salvo ínfima cuantía, emergencia o inmuebles).', 'Certificación presupuestaria previa (sin ella no hay compromiso ni contrato).', 'Informe de necesidad con análisis de mejor valor por dinero, especificaciones o términos de referencia.', 'El gasto corresponde a la finalidad de la partida.'];
        r.no = ['Comprometer o contratar sin certificación es infracción (COPFP 179).', 'No subdividir el objeto para eludir procedimientos.'];
        r.base = ['copfp:115', 'copfp:116', 'losncp:24', 'rglosncp:65', 'copfp:179', 'nci:402-02'];
        r.tuyo = ['Informe de necesidad, especificaciones o TDR, presupuesto referencial y cronograma.'];
        break;
      case 'proyecto':
        if (esGAD(ent)) {
          r.aprueba = 'La prioridad la otorga la máxima autoridad ejecutiva del GAD; para incluirlo en el presupuesto vigente se requiere un suplemento para nuevos servicios o un traspaso entre áreas, que aprueba el legislativo.';
          r.req = ['Alineado al PDOT.', 'Estudios y viabilidad.', 'Fuente de financiamiento.'];
          if (mes <= 6) r.no.push('Si se financia con suplemento de crédito: solo en el segundo semestre, salvo emergencia (COOTAD 260).');
          r.base = ['copfp:60', 'cootad:259', 'cootad:256', 'copfp:56'];
        } else if (esEP(ent)) {
          r.aprueba = 'El directorio: aprueba los programas anuales y plurianuales de inversión y otorga la prioridad.';
          r.req = ['Estudios y viabilidad.', 'Fuente de financiamiento identificada.'];
          r.base = ['loep:9', 'copfp:60', 'copfp:56'];
        } else {
          r.aprueba = 'La Secretaría Nacional de Planificación (prioridad e inclusión en el PAI) y el MEF (espacio presupuestario). Solo los proyectos del PAI reciben recursos del PGE.';
          r.req = ['Dictamen de prioridad.', 'Informe justificativo de su necesidad y del impacto presupuestario anual y plurianual.'];
          r.base = ['copfp:60', 'rcopfp:52.1', 'rcopfp:106.1', 'copfp:118'];
        }
        r.tuyo = ['Perfil o estudio del proyecto, viabilidad, presupuesto, cronograma y metas; inclusión en el POA y, si se contrata, en el PAC.'];
        break;
      case 'reduccion':
        if (esGAD(ent)) {
          r.aprueba = 'El legislativo del GAD, a petición del ejecutivo y previo informe financiero.';
          r.req = ['El ejecutivo debe consultar a los responsables de los programas afectados sobre qué partidas afectan menos y el orden de importancia de los programas.'];
          r.base = ['cootad:261', 'cootad:262'];
          r.tuyo = ['Tienes derecho a ser consultado: responde por escrito qué partidas afectan menos tus metas y cuáles son críticas.'];
        } else if (ent === 'epgad') {
          r.aprueba = 'El gerente, si la reducción es dentro de un mismo programa; entre programas, con informe favorable del directorio.';
          r.base = ['cootad:271'];
          r.tuyo = ['Informe de los compromisos vigentes de tu programa y del efecto en las metas.'];
        } else {
          r.aprueba = ent === 'pge' ? 'El MEF (las rebajas del PGE las hace el ente rector).' : 'El directorio; si son situaciones extraordinarias, el Presidente de la República puede ordenar disminuciones a propuesta del MEF.';
          r.base = ['copfp:118'];
          r.tuyo = ['Informe de compromisos vigentes y del efecto en las metas.'];
        }
        r.no = ['No se pueden reducir saldos ya comprometidos sin anular o liquidar el compromiso.'];
        break;
      case 'anterior':
        r.aprueba = 'La unidad financiera registra la obligación con la autorización de la autoridad competente.';
        r.req = ['Bienes, obras o servicios efectivamente recibidos por autoridad competente mediante acto válido (genera la obligación aunque no haya habido compromiso).', esGAD(ent) ? 'En el GAD, se imputa a la partida «deudas pendientes de ejercicios anteriores» del nuevo presupuesto.' : 'Las obligaciones devengadas y pendientes de pago al 31 de diciembre se registran como cuentas por pagar y se pagan con el presupuesto vigente.', 'Si eran compromisos que no llegaron a devengarse, se reasigna espacio en el grupo de gasto del año vigente.'];
        r.no = ['Si se recibió sin certificación presupuestaria, la obligación se paga, pero se cometió una infracción (COPFP 179): informa y regulariza.'];
        r.base = ['copfp:117', esGAD(ent) ? 'cootad:264' : 'rcopfp:126', 'rcopfp:124', 'copfp:179'];
        r.tuyo = ['Actas de recepción, informes técnicos y facturas que respalden la obligación.'];
        break;
    }
    if (acc !== 'invcorr' && acc !== 'contratar' && acc !== 'anterior') r.no.push('Nunca hacia gasto corriente desde inversión o capital, ni sobre saldos ya comprometidos.');
    if (ent === 'gadm' && ['traspaso', 'entreprog', 'incremento', 'reduccion', 'proyecto'].includes(acc)) {
      const pct = anio <= 2026 ? '65 %' : anio === 2027 ? '68 %' : '70 %';
      r.req.push(`Anexo de Cumplimiento de la regla de asignación mínima prioritaria a inversión (meta ${pct} en ${anio}), si la reforma incide en ese porcentaje.`);
      r.base.push('cootad:198.3');
    }
    return r;
  }

  // ------------------------------------------------------------ alertas por fecha
  function alertas(m, ent, acc, f) {
    const d = leerFecha(f), mes = d.getMonth() + 1, dia = d.getDate(), anio = d.getFullYear();
    const out = [];
    const add = (nivel, texto, base) => out.push({ nivel, texto, base });
    // Campaña, votación y transición (calendario del módulo).
    for (const c of m.calendarioElectoral || []) {
      if (c.campana && f >= c.campana[0] && f <= c.campana[1]) add('alerta', `Estás en periodo de campaña electoral (${larga(c.campana[0])} al ${larga(c.campana[1])}). Está prohibido usar recursos e infraestructura estatales y la publicidad gubernamental para la campaña; el POA y el PAC se siguen ejecutando, pero sin inauguraciones ni difusión con fines electorales.`, ['constitucion:115']);
      if (c.votacion && c.posesion && f > c.votacion && f < c.posesion && (esGAD(ent) || ent === 'epgad') && c.tipo === 'seccionales') add('info', `Periodo de transición: las autoridades electas el ${larga(c.votacion)} se posesionan el ${larga(c.posesion)}. Las autoridades salientes conservan sus competencias; no hay una prohibición legal general de reformar el POA o el PAC, pero conviene no comprometer recursos plurianuales sin la aprobación que corresponde.`, ['rcopfp:99']);
    }
    // Año de posesión de autoridades seccionales: presupuesto prorrogado.
    const pg = posesionGAD(m, anio);
    if (pg && (esGAD(ent) || ent === 'epgad')) {
      if (ent === 'gadm' && anio === 2027) add('alerta', `${anio} es año de posesión de autoridades seccionales (${larga(pg)}). Por la reforma del COOTAD de 2026, los municipios y prefecturas inician ${anio} con el presupuesto codificado al 31 de diciembre de ${anio - 1} y pueden hacer los ajustes y reprogramaciones necesarios para ejercer sus competencias, hasta que se apruebe el nuevo presupuesto.`, ['cootad:DT Tercera (reforma 2026)', 'copfp:106', 'copfp:107']);
      else add('alerta', `${anio} es año de posesión de autoridades seccionales (${larga(pg)}). Hasta que se apruebe el presupuesto de ese año rige el codificado al 31 de diciembre del año anterior (presupuesto prorrogado); aprobado el nuevo, la dirección financiera actualiza el codificado en 30 días. La nueva autoridad tiene 90 días de gestión para presentar su proforma.`, ['copfp:107', 'rcopfp:83', 'copfp:106', 'constitucion:295']);
      if (f >= pg && dias(pg, f) <= 120) add('info', 'La nueva autoridad debe actualizar el PDOT al inicio de su gestión; los programas y el POA se reajustan a ese plan.', ['copfp:48']);
    }
    // Año de posesión presidencial: PGE prorrogado.
    const pp = posesionPres(anio);
    if (pp && (ent === 'pge' || ent === 'epnac')) add('alerta', `${anio} es año de posesión presidencial (${larga(pp)}). Hasta que se apruebe el PGE de ese año rige el codificado al 31 de diciembre del año anterior; el MEF puede aumentar o rebajar ítems sin incrementar el total.`, ['copfp:107', 'rcopfp:82']);
    // Enero.
    if (mes === 1 && dia <= 10) add('alerta', 'Primeros 10 días de enero: deben comprometerse los recursos de los contratos no finalizados del año anterior, y el responsable financiero debe verificar que lo comprometido plurianualmente esté en el presupuesto vigente antes de certificar recursos nuevos.', ['rcopfp:125', 'rcopfp:99']);
    if (mes === 1 && dia <= 15) add('alerta', `El PAC de ${anio} se publica en el Portal de Contratación Pública hasta el 15 de enero.`, ['losncp:22', 'nci:406-02']);
    if (mes === 1 && esGAD(ent)) add('info', 'La unidad financiera del GAD liquida el presupuesto del año anterior hasta el 31 de enero.', ['cootad:265']);
    if (mes <= 2 && !esGAD(ent)) add('info', 'La liquidación del presupuesto del año anterior se expide hasta el 1 de marzo.', ['copfp:122']);
    // Suplementos en el primer semestre (GAD).
    if (esGAD(ent) && mes <= 6 && (acc === 'incremento' || acc === 'proyecto')) add('alerta', 'Primer semestre: en un GAD los suplementos de crédito solo se solicitan en el segundo semestre, salvo emergencia.', ['cootad:260']);
    // Formulación del presupuesto siguiente (GAD y su EP).
    if ((esGAD(ent) || ent === 'epgad') && mes >= 7 && mes <= 10) add('info', `Época de formulación del POA y del presupuesto de ${anio + 1}: límites de gasto hasta el 15 de agosto; tu POA y tu presupuesto antes del 10 de septiembre; programas justificados a financiero hasta el 30 de septiembre.${ent === 'epgad' ? ' El presupuesto de la empresa, aprobado por su directorio, se anexa al del GAD.' : ''}`, ['cootad:237', 'cootad:233', 'cootad:239', 'cootad:267']);
    // Cierre del ejercicio.
    if (mes >= 11) add(mes === 12 ? 'alerta' : 'info', `Se acerca la clausura del presupuesto (31 de diciembre de ${anio}): lo que no se devengue hasta esa fecha se anula en sus valores no devengados (salvo compromisos plurianuales), y después no se pueden contraer compromisos ni obligaciones con cargo a ${anio}.${dias(f, `${anio}-12-31`) >= 0 ? ` Faltan ${dias(f, `${anio}-12-31`)} días.` : ''}`, ['copfp:121', 'rcopfp:123']);
    if (mes === 12 && dia <= 10 && esGAD(ent)) add('info', 'El legislativo del GAD aprueba el presupuesto del año siguiente hasta el 10 de diciembre; si no lo hace, entra en vigencia el proyecto presentado.', ['cootad:245']);
    if (mes === 12 && !esGAD(ent) && ent !== 'pge') add('info', 'Las entidades fuera del PGE deben aprobar su presupuesto hasta el último día del año previo.', ['copfp:106']);
    // Publicación trimestral de la regla (municipios y prefecturas).
    if (ent === 'gadm' && [1, 4, 7, 10].includes(mes) && dia <= 15 && anio >= 2026) add('info', 'Hasta el día 15 de este mes, el GAD publica en su portal el indicador trimestral de la regla de asignación mínima prioritaria.', ['cootad:198.4']);
    if (ent === 'epgad' || ent === 'epnac') if ([1, 4, 7, 10].includes(mes)) add('info', 'El gerente informa al directorio, al menos trimestralmente, sobre la ejecución de planes, proyectos y presupuestos.', ['loep:11']);
    return out;
  }

  // ------------------------------------------------------------ calendario del año
  function calendario(m, ent, anio) {
    const ev = [];
    const add = (md, texto, base) => ev.push({ f: `${anio}-${md}`, texto, base });
    add('01-10', 'Comprometer contratos no finalizados y verificar compromisos plurianuales.', ['rcopfp:125', 'rcopfp:99']);
    add('01-15', 'Publicación del PAC en el Portal de Contratación Pública.', ['losncp:22']);
    if (esGAD(ent)) add('01-31', 'Liquidación del presupuesto del año anterior.', ['cootad:265']);
    else add('03-01', 'Liquidación del presupuesto del año anterior.', ['copfp:122']);
    if (ent === 'gadm') for (const md of ['01-15', '04-15', '07-15', '10-15']) add(md, 'Publicar el indicador trimestral de la regla de asignación mínima.', ['cootad:198.4']);
    const pg = posesionGAD(m, anio);
    if (pg && (esGAD(ent) || ent === 'epgad')) {
      add(pg.slice(5), 'Posesión de las autoridades seccionales: hasta aprobar el nuevo presupuesto rige el prorrogado.', ['copfp:107', 'rcopfp:83']);
      const lim = new Date(leerFecha(pg).getTime() + 90 * 864e5);
      ev.push({ f: iso(lim), texto: 'Aprox. 90 días de gestión: plazo para presentar la proforma del año de posesión.', base: ['copfp:106', 'constitucion:295'] });
    }
    const pp = posesionPres(anio);
    if (pp && (ent === 'pge' || ent === 'epnac')) add(pp.slice(5), 'Posesión presidencial: rige el PGE prorrogado hasta aprobar el nuevo.', ['copfp:107', 'rcopfp:82']);
    if (ent === 'pge') add('05-31', 'Directrices presupuestarias del MEF para la proforma del año siguiente (año normal).', ['rcopfp:81']);
    if (esGAD(ent)) {
      add('07-01', 'Desde hoy pueden solicitarse suplementos de crédito (segundo semestre).', ['cootad:260']);
      add('07-30', 'Estimación provisional de ingresos (dirección financiera).', ['cootad:235']);
      add('08-15', 'Cálculo definitivo de ingresos y límites de gasto para cada dependencia.', ['cootad:237']);
      add('09-10', 'POA y presupuesto de cada dependencia para el año siguiente.', ['cootad:233']);
      add('09-30', 'Programas y proyectos justificados a la unidad financiera.', ['cootad:239']);
      add('10-20', 'Anteproyecto de presupuesto al ejecutivo.', ['cootad:240']);
      add('10-31', 'Proyecto definitivo al legislativo.', ['cootad:242']);
      add('11-20', 'Informe de la comisión de presupuesto.', ['cootad:244']);
      add('12-10', 'Aprobación del presupuesto (dos sesiones).', ['cootad:245']);
      add('12-15', 'Plazo de veto del ejecutivo.', ['cootad:247']);
      add('12-20', 'Pronunciamiento del legislativo sobre el veto.', ['cootad:247']);
    }
    if (ent === 'epgad') {
      add('09-10', 'POA de las áreas para el año siguiente (alineado al calendario del GAD).', ['cootad:233']);
      add('10-31', 'Presupuesto aprobado por el directorio, para anexarlo al proyecto del GAD.', ['cootad:267', 'loep:9']);
    }
    if (esEP(ent)) add('12-31', 'Último día para aprobar el presupuesto del año siguiente (directorio).', ['copfp:106', 'loep:9']);
    for (const c of m.calendarioElectoral || []) {
      if (c.campana && +c.campana[0].slice(0, 4) === anio) ev.push({ f: c.campana[0], texto: `Inicio de la campaña electoral (${c.tipo}): prohibido usar recursos públicos y publicidad gubernamental para la campaña.`, base: ['constitucion:115'] });
      if (c.votacion && +c.votacion.slice(0, 4) === anio) ev.push({ f: c.votacion, texto: `Elecciones ${c.tipo}.`, base: [] });
    }
    add('12-31', 'Clausura del presupuesto: lo no devengado se anula (salvo plurianuales).', ['copfp:121']);
    return ev.sort((a, b) => a.f.localeCompare(b.f));
  }

  // ------------------------------------------------------------ vista
  function pintar(el, m) {
    const g = LS.get('poa', {});
    const hoy = iso(new Date());
    const st = { ent: ENT[g.ent] ? g.ent : 'epgad', acc: ACC[g.acc] ? g.acc : 'traspaso', f: hoy };
    el.innerHTML = `
      <section class="tarjeta poa-asist">
        <div class="poa-cab"><h2>¿Puedo hacerlo? Consultor de reformas por fecha</h2>
        <p>Elige tu tipo de entidad, lo que necesitas hacer y la fecha. La respuesta indica quién aprueba, qué te toca como área requirente y qué reglas aplican en esa fecha.</p></div>
        <div class="poa-form">
          <label>Tu entidad<select id="poa-ent">${Object.entries(ENT).map(([k, v]) => `<option value="${k}"${k === st.ent ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
          <label>Lo que necesitas<select id="poa-acc">${Object.entries(ACC).map(([k, v]) => `<option value="${k}"${k === st.acc ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
          <label>Fecha<input id="poa-f" type="date" value="${st.f}"></label>
        </div>
        <div id="poa-res" aria-live="polite"></div>
        <details class="poa-cal"><summary>Calendario del año para tu entidad</summary><div id="poa-cal"></div></details>
      </section>`;
    const $ = id => el.querySelector('#' + id);
    const actualizar = () => {
      st.ent = $('poa-ent').value; st.acc = $('poa-acc').value; st.f = $('poa-f').value || hoy;
      LS.set('poa', { ent: st.ent, acc: st.acc });
      const r = evaluar(m, st.ent, st.acc, st.f);
      const al = alertas(m, st.ent, st.acc, st.f);
      const ver = { si: ['ok', 'Sí, se puede'], cond: ['cond', 'Sí, con condiciones'], no: ['no', 'No se puede'] }[r.v];
      const lista = (t, xs, cls) => xs.length ? `<div class="poa-bloque ${cls || ''}"><h3>${t}</h3><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
      $('poa-res').innerHTML = `
        <div class="poa-veredicto ${ver[0]}"><b>${esc(r.etiqueta || ver[1])}</b><span>${esc(ACC[st.acc])} · ${esc(ENT[st.ent])} · ${esc(larga(st.f))}</span></div>
        ${al.map(a => `<div class="${a.nivel === 'alerta' ? 'alerta-caja' : 'info-caja'} poa-alerta">${esc(a.texto)} <span class="poa-refs">${refs(a.base)}</span></div>`).join('')}
        <div class="poa-bloque"><h3>Quién aprueba</h3><p>${esc(r.aprueba)}</p></div>
        ${lista('Requisitos', r.req)}
        ${lista('Lo que te toca a ti (área requirente)', r.tuyo, 'tuyo')}
        ${lista('Prohibiciones y riesgos', r.no, 'riesgo')}
        <div class="poa-bloque"><h3>Base legal</h3><div class="chips">${refs([...new Set(r.base)])}</div></div>
        <p class="poa-nota">Orientación general basada en la normativa cargada en la app. Revisa también el reglamento interno de presupuesto y las delegaciones vigentes en tu entidad.</p>`;
      const anio = leerFecha(st.f).getFullYear();
      const ev = calendario(m, st.ent, anio);
      const prox = ev.find(e => e.f >= st.f);
      $('poa-cal').innerHTML = `<ol class="poa-linea">${ev.map(e => `<li class="${e.f < st.f ? 'pasado' : ''}${e === prox ? ' proximo' : ''}"><span class="poa-fecha">${esc(larga(e.f).replace(/ de \d{4}$/, ''))}</span><span class="poa-txt">${esc(e.texto)}${e === prox ? ' <b>← próximo</b>' : ''}</span><span class="poa-refs">${refs(e.base)}</span></li>`).join('')}</ol>`;
    };
    el.addEventListener('change', e => { if (e.target.closest('select,input')) actualizar(); });
    el.addEventListener('input', e => { if (e.target.id === 'poa-f') actualizar(); });
    actualizar();
  }

  N.extrasModulo.poa = pintar;
  N.poa = { evaluar, alertas, calendario };
})();
