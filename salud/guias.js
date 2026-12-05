/* Salud Familiar: base de guías clínicas del asesor interno (sin IA, sin conexión).
   Resumen orientativo de guías publicadas; no sustituye la valoración médica.
   - MONITOREO: controles que piden las guías según el medicamento (por clave o grupo de refs.js).
   - PLANES: seguimiento recomendado por condición (TEA, epilepsia, TDAH, obesidad, asma, Down…).
   - TRIAJE: signos de alarma por síntoma, con umbrales por edad. */
window.GUIAS = (function () {
  'use strict';
  // c: {n: nombre, lab: [palabras de la prueba], med: campo de medida, cons: [palabras de especialidad/motivo], cada: meses, primero: meses desde el inicio}
  const MONITOREO = [
    { si: ['g:antipsicotico'], ref: 'Consenso ADA/APA 2004; AACAP 2011 (antipsicóticos en niños)', c: [
      { n: 'Peso e IMC', med: 'peso', cada: 3 },
      { n: 'Presión arterial', med: 'pas', cada: 6 },
      { n: 'Glucosa en ayunas o HbA1c', lab: ['glucosa', 'hba1c'], cada: 12, primero: 3 },
      { n: 'Perfil lipídico (colesterol y triglicéridos)', lab: ['colesterol', 'triglic', 'lipid', 'hdl', 'ldl'], cada: 12, primero: 3 },
      { n: 'Prolactina (si hay síntomas: secreción por el pezón, alteraciones menstruales)', lab: ['prolactina'], cada: 0 },
    ], vigilar: 'Aumento de apetito y peso, somnolencia, movimientos anormales o rigidez (síntomas extrapiramidales), cambios menstruales.' },
    { si: ['k:valproato'], ref: 'Ficha técnica; NICE NG217 (2022); EMA/MHRA (valproato)', c: [
      { n: 'Hemograma con plaquetas', lab: ['hemograma', 'plaquet', 'hemoglobina', 'leucocit'], cada: 6, primero: 1 },
      { n: 'Función hepática (TGO/TGP)', lab: ['tgo', 'tgp', 'alt', 'ast', 'hepat', 'transamin'], cada: 6, primero: 1 },
      { n: 'Nivel de ácido valproico (si hay dudas de adherencia o toxicidad)', lab: ['valproic', 'valproato'], cada: 0 },
      { n: 'Peso', med: 'peso', cada: 3 },
    ], vigilar: 'Vómitos, decaimiento, ictericia o moretones fáciles: consultar de inmediato. En niñas: plan de prevención de embarazo desde la pubertad.' },
    { si: ['k:carbamazepina', 'k:oxcarbazepina'], ref: 'Ficha técnica; NICE NG217', c: [
      { n: 'Sodio en sangre', lab: ['sodio', 'electrol'], cada: 12, primero: 1 },
      { n: 'Hemograma', lab: ['hemograma', 'leucocit', 'plaquet'], cada: 12, primero: 1 },
      { n: 'Función hepática', lab: ['tgo', 'tgp', 'alt', 'ast', 'hepat'], cada: 12, primero: 1 },
    ], vigilar: 'Erupción en la piel (sobre todo las primeras 8 semanas), fiebre con llagas en la boca, somnolencia o mareo.' },
    { si: ['k:fenitoina', 'k:fenobarbital'], ref: 'Ficha técnica; NICE NG217', c: [
      { n: 'Niveles séricos del medicamento', lab: ['fenito', 'fenobarb', 'nivel'], cada: 12 },
      { n: 'Vitamina D y salud ósea', lab: ['vitamina d', '25-oh', 'calcio'], cada: 12 },
      { n: 'Control dental (encías) con fenitoína', cons: ['odont', 'dent'], cada: 6 },
    ], vigilar: 'Somnolencia, marcha inestable, cambios de conducta.' },
    { si: ['k:lamotrigina'], ref: 'Ficha técnica (advertencia de exantema grave)', c: [], vigilar: 'Cualquier erupción en la piel, sobre todo al iniciar o subir la dosis: consultar el mismo día.' },
    { si: ['k:levetiracetam'], ref: 'Ficha técnica; NICE NG217', c: [], vigilar: 'Irritabilidad, agresividad, cambios de ánimo o del sueño (efecto conductual frecuente). Anotarlos en «Terapias y conducta» para el neurólogo.' },
    { si: ['k:topiramato'], ref: 'Ficha técnica', c: [{ n: 'Peso', med: 'peso', cada: 3 }], vigilar: 'Pérdida de apetito y peso, sudoración disminuida (riesgo de golpe de calor), dificultad para encontrar palabras, dolor al orinar (cálculos).' },
    { si: ['g:benzo'], ref: 'Ficha técnica', c: [], vigilar: 'Somnolencia, babeo, cambios de conducta. No suspender de golpe. Con opioides u otros sedantes: riesgo de depresión respiratoria.' },
    { si: ['k:metilfenidato', 'k:lisdexanfetamina'], ref: 'AAP TDAH 2019; NICE NG87', c: [
      { n: 'Presión arterial y frecuencia cardíaca', med: 'pas', cada: 6 },
      { n: 'Peso', med: 'peso', cada: 3 },
      { n: 'Talla (crecimiento)', med: 'talla', cada: 6 },
    ], vigilar: 'Pérdida de apetito, dificultad para dormir, dolor de cabeza o de estómago, tics, palpitaciones.' },
    { si: ['k:atomoxetina', 'k:guanfacina', 'k:clonidina'], ref: 'AAP TDAH 2019; fichas técnicas', c: [
      { n: 'Presión arterial y frecuencia cardíaca', med: 'pas', cada: 6 },
      { n: 'Peso', med: 'peso', cada: 6 },
    ], vigilar: 'Somnolencia, mareo. Guanfacina y clonidina no deben suspenderse de golpe (rebote de presión). Atomoxetina: vigilar ánimo e ideas suicidas.' },
    { si: ['g:isrs'], ref: 'Advertencia FDA (antidepresivos en menores); NICE NG134', c: [
      { n: 'Consulta de seguimiento en las primeras 4 semanas', cons: ['psiq', 'neuro', 'pediat', 'psicol'], cada: 3 },
    ], vigilar: 'Inquietud, irritabilidad, cambios bruscos de conducta o ideas de hacerse daño, sobre todo al inicio o al cambiar la dosis.' },
    { si: ['k:hierro'], ref: 'OMS / AAP (anemia ferropénica)', c: [{ n: 'Hemoglobina o ferritina de control', lab: ['hemoglob', 'ferritin', 'hemograma'], cada: 3, primero: 1 }], vigilar: 'Heces oscuras (normal), estreñimiento. Guardar fuera del alcance: la sobredosis de hierro es peligrosa.' },
    { si: ['k:levotiroxina'], ref: 'Guías de hipotiroidismo pediátrico (ESPE)', c: [{ n: 'TSH y T4 libre', lab: ['tsh', 't4'], cada: 6, primero: 1 }], vigilar: 'Dar en ayunas, separada del calcio, hierro y leche.' },
  ];

  // detecta: palabras en condiciones, el perfil TEA o grupos de medicamentos; alarma: signos para consultar
  const PLANES = [
    { k: 'tea', n: 'Trastorno del espectro autista (TEA)', detecta: { tea: true, palabras: ['autis', 'tea ', 'espectro autista', 'asperger'] }, ref: 'AAP 2020 (Hyman y col.); AAN 2020 (sueño en TEA)', items: [
      { n: 'Evaluación de audición (audiometría o potenciales)', cons: ['audiol', 'audiometr', 'otorrino', 'potenciales'], lab: ['audiometr', 'potenciales'], cada: 0 },
      { n: 'Terapia de lenguaje / comunicación', ter: ['lenguaje'], cons: ['lenguaje', 'fonoaud'], cada: 0 },
      { n: 'Terapia ocupacional (integración sensorial, autonomía)', ter: ['ocupacional'], cons: ['ocupacional'], cada: 0 },
      { n: 'Intervención conductual o psicológica', ter: ['conductual', 'psicolog', 'aba', 'psicopedagogia'], cons: ['psicol', 'conduct'], cada: 0 },
      { n: 'Control con neurólogo, psiquiatra o pediatra del desarrollo', cons: ['neuro', 'psiquiat', 'desarrollo'], cada: 12 },
      { n: 'Odontología', cons: ['odont', 'dent'], cada: 6 },
      { n: 'Oftalmología (agudeza visual)', cons: ['oftal', 'optom', 'visual'], cada: 24 },
      { n: 'Estudio genético (microarreglo cromosómico y X frágil), si no se ha hecho', cons: ['genet'], lab: ['microarr', 'x fragil', 'cariotipo', 'genet'], cada: 0 },
    ], consejos: [
      'Sueño: rutina fija, evitar pantallas una hora antes de dormir. Si persiste el insomnio, la melatonina es una opción respaldada en TEA (AAN 2020), con indicación médica.',
      'Alimentación selectiva y estreñimiento son frecuentes: registre en el Diario y comente con el pediatra (puede requerir nutrición o terapia de alimentación).',
      'Un cambio brusco de conducta puede deberse a dolor (dientes, oído, estreñimiento, menstruación) que la niña no puede expresar: revisar causas físicas primero.',
      'Si no habla o habla poco: comunicación aumentativa y alternativa (pictogramas, tablero, tableta). No frena el lenguaje oral; lo apoya.',
      'Pérdida de habilidades ya adquiridas (regresión) o sospecha de crisis: consultar con el neurólogo (puede indicar electroencefalograma).',
    ], alarma: ['Pérdida de habilidades que ya tenía', 'Autolesiones que causan heridas', 'Episodios de desconexión o movimientos repetidos que podrían ser crisis', 'Deja de comer o beber'] },
    { k: 'epilepsia', n: 'Epilepsia', detecta: { palabras: ['epileps', 'convuls', 'crisis epil', 'sindrome de west', 'lennox', 'dravet'], grupos: ['antiepileptico'] }, ref: 'NICE NG217 (2022); ILAE', items: [
      { n: 'Control con neurología', cons: ['neuro'], cada: 12 },
      { n: 'Electroencefalograma según indique el neurólogo', lab: ['electroencef', 'eeg'], cons: ['eeg', 'electroencef'], cada: 0 },
    ], consejos: [
      'Tenga un plan escrito de crisis: qué hacer, cuándo dar el medicamento de rescate (por ejemplo midazolam bucal) y cuándo llamar al ECU 911.',
      'Registre cada crisis (fecha, duración, qué hizo) en el Diario: es la información que más usa el neurólogo para ajustar el tratamiento.',
      'Seguridad: baño y piscina siempre con supervisión, evitar alturas sin protección, dormir lo suficiente (la falta de sueño desencadena crisis).',
      'No suspenda ni cambie la dosis del antiepiléptico sin indicación del neurólogo.',
    ], alarma: ['Crisis de más de 5 minutos o varias seguidas sin recuperarse entre ellas: ECU 911', 'Primera crisis o crisis distinta a las habituales', 'Dificultad para respirar o coloración azulada después de la crisis', 'Crisis con fiebre alta, golpe en la cabeza o en el agua'] },
    { k: 'tdah', n: 'TDAH (trastorno por déficit de atención e hiperactividad)', detecta: { palabras: ['tdah', 'deficit de atencion', 'hiperactiv'], claves: ['metilfenidato', 'lisdexanfetamina', 'atomoxetina', 'guanfacina'] }, ref: 'AAP 2019; NICE NG87', items: [
      { n: 'Seguimiento médico del tratamiento', cons: ['neuro', 'psiquiat', 'pediat'], cada: 6 },
    ], consejos: ['Escalas de seguimiento de padres y maestros ayudan a medir la respuesta al tratamiento.', 'Plan de apoyo escolar (adaptaciones en el aula).', 'Rutinas de sueño: el insomnio es frecuente con estimulantes.'], alarma: ['Palpitaciones, desmayos o dolor de pecho con estimulantes', 'Pérdida de peso marcada'] },
    { k: 'obesidad', n: 'Sobrepeso u obesidad', detecta: { imc: 85, palabras: ['obesidad', 'sobrepeso'] }, ref: 'AAP 2023 (guía de obesidad infantil)', items: [
      { n: 'Presión arterial', med: 'pas', cada: 12 },
      { n: 'Perfil lipídico (desde los 10 años con obesidad)', lab: ['colesterol', 'triglic', 'lipid'], cada: 24, desdeMeses: 120, imcMin: 95 },
      { n: 'Glucosa en ayunas o HbA1c (desde los 10 años con obesidad)', lab: ['glucosa', 'hba1c'], cada: 24, desdeMeses: 120, imcMin: 95 },
      { n: 'Transaminasas TGP/ALT (hígado graso, desde los 10 años con obesidad)', lab: ['tgp', 'alt'], cada: 24, desdeMeses: 120, imcMin: 95 },
    ], consejos: ['La AAP recomienda tratamiento conductual de estilo de vida intensivo, con toda la familia, sin esperar a que «se le pase».', 'Revisar si algún medicamento aumenta el apetito (por ejemplo risperidona u otros antipsicóticos).', 'Bebidas azucaradas fuera de casa; agua como bebida habitual; actividad física diaria adaptada.'], alarma: ['Ronquido fuerte con pausas al dormir', 'Dolor de cadera o rodilla al caminar', 'Mucha sed y orina frecuente'] },
    { k: 'asma', n: 'Asma', detecta: { palabras: ['asma', 'broncoespasmo', 'sibilan'], claves: ['salbutamol', 'budesonida', 'montelukast'] }, ref: 'GINA 2024', items: [
      { n: 'Control de asma', cons: ['neumo', 'pediat', 'alerg'], cada: 6 },
      { n: 'Vacuna contra la influenza (anual)', vac: 'FLU', cada: 12 },
    ], consejos: ['Tenga un plan de acción escrito (qué hacer si empeora).', 'Revise la técnica del inhalador con cámara espaciadora en cada control.', 'Evitar humo de tabaco en casa.'], alarma: ['Dificultad para hablar o caminar por falta de aire', 'Labios azulados', 'El salbutamol no alivia o se necesita más de cada 4 horas'] },
    { k: 'down', n: 'Síndrome de Down', detecta: { palabras: ['sindrome de down', 'trisomia 21', 'down'] }, ref: 'AAP 2022 (supervisión de salud en síndrome de Down)', items: [
      { n: 'TSH (función tiroidea)', lab: ['tsh'], cada: 12 },
      { n: 'Hemoglobina', lab: ['hemoglob', 'hemograma'], cada: 12 },
      { n: 'Audición', cons: ['audiol', 'otorrino'], lab: ['audiometr'], cada: 12 },
      { n: 'Oftalmología', cons: ['oftal'], cada: 24 },
      { n: 'Estudio de sueño (apnea), antes de los 4 años', cons: ['sueño', 'polisomn'], lab: ['polisomn'], cada: 0 },
    ], consejos: ['Vigilar síntomas de enfermedad celíaca (diarrea, estreñimiento, poco aumento de peso).', 'Antes de deportes de contacto o anestesia, comentar estabilidad del cuello con el médico.'], alarma: ['Dolor de cuello, cambios en la marcha o en el control de esfínteres'] },
    { k: 'di', n: 'Discapacidad intelectual o retraso global del desarrollo', detecta: { palabras: ['discapacidad intelectual', 'retraso global', 'retraso del desarrollo', 'retraso psicomotor'] }, ref: 'AAP / AACAP', items: [
      { n: 'Audición', cons: ['audiol', 'otorrino'], lab: ['audiometr'], cada: 0 },
      { n: 'Visión', cons: ['oftal'], cada: 24 },
      { n: 'Estudio genético', cons: ['genet'], lab: ['microarr', 'cariotipo', 'x fragil'], cada: 0 },
      { n: 'Terapias de estimulación (temprana, lenguaje, ocupacional)', ter: ['temprana', 'lenguaje', 'ocupacional'], cada: 0 },
    ], consejos: ['Solicitar apoyos educativos (educación inclusiva) y el carné de discapacidad si corresponde (CONADIS en Ecuador).'], alarma: ['Pérdida de habilidades adquiridas'] },
    { k: 'pc', n: 'Parálisis cerebral', detecta: { palabras: ['paralisis cerebral'] }, ref: 'AACPDM (vigilancia de cadera); NICE NG62', items: [
      { n: 'Radiografía de cadera (vigilancia)', lab: ['cadera', 'radiograf'], cons: ['traumat', 'ortop'], cada: 12 },
      { n: 'Fisioterapia', ter: ['fisica', 'fisio'], cada: 0 },
    ], consejos: ['Vigilar nutrición, deglución (atoramientos) y estreñimiento.'], alarma: ['Se atora o tose al comer', 'Infecciones respiratorias repetidas'] },
    { k: 'anemia', n: 'Anemia', detecta: { palabras: ['anemia'] }, ref: 'OMS', items: [{ n: 'Hemoglobina de control', lab: ['hemoglob', 'hemograma', 'ferritin'], cada: 3 }], consejos: ['El hierro se absorbe mejor con alimentos ricos en vitamina C y separado de la leche.'], alarma: ['Palidez intensa, cansancio marcado o falta de aire'] },
    { k: 'sueno', n: 'Trastorno del sueño', detecta: { palabras: ['insomnio', 'trastorno del sueño', 'apnea'], claves: ['melatonina'] }, ref: 'AAN 2020; AASM', items: [], consejos: ['Horario fijo de acostarse y levantarse, también fines de semana.', 'La melatonina se da 30–60 minutos antes de dormir.', 'Ronquido con pausas respiratorias: consultar (posible apnea).'], alarma: ['Pausas respiratorias al dormir'] },
    { k: 'estrenimiento', n: 'Estreñimiento crónico', detecta: { palabras: ['estreñ', 'constipa'], claves: ['peg', 'lactulosa'] }, ref: 'ESPGHAN/NASPGHAN 2014', items: [], consejos: ['El polietilenglicol (PEG) es el tratamiento de primera línea; suele requerir meses.', 'Sentarse en el inodoro 5–10 minutos después de las comidas, con apoyo para los pies.'], alarma: ['Vómitos, abdomen muy distendido o sangre en las heces'] },
    { k: 'alergia_alim', n: 'Alergia alimentaria', detecta: { palabras: ['alergia al', 'alergia a la', 'alergia a los', 'anafilaxia'] }, ref: 'EAACI 2021', items: [{ n: 'Control con alergología', cons: ['alerg'], cada: 12 }], consejos: ['Si tuvo anafilaxia, debe tener adrenalina autoinyectable y un plan escrito.'], alarma: ['Dificultad para respirar, hinchazón de labios o lengua, desmayo tras comer: adrenalina si la tiene y ECU 911'] },
  ];

  // Triaje: palabras clave → signos de alarma. edad en meses.
  const TRIAJE = [
    { k: 'fiebre', palabras: ['fiebre', 'temperatura', 'calentura', 'febril', '38', '39', '40'], titulo: 'Fiebre', urg: m => [m != null && m < 3 ? 'Es menor de 3 meses: cualquier temperatura de 38 °C o más requiere valoración médica urgente.' : null, 'Manchas rojo-moradas en la piel que no desaparecen al presionarlas', 'Rigidez de cuello, decaimiento marcado o difícil de despertar', 'Dificultad para respirar', 'Convulsión con la fiebre'].filter(Boolean), pronto: m => ['Fiebre de más de 5 días' + (m != null && m < 6 ? ' (o de más de 24 h a esta edad)' : ''), 'Fiebre de 39 °C o más en menores de 6 meses', 'Dolor de oído, al orinar o al tragar', 'No quiere beber líquidos'], casa: ['Paracetamol o ibuprofeno según el peso (no ambos a la vez sin indicación)', 'Ofrecer líquidos con frecuencia y ropa ligera', 'Lo importante es cómo está la niña, más que el número del termómetro'] },
    { k: 'convulsion', palabras: ['convuls', 'crisis', 'ataque', 'temblor', 'desconect', 'se quedo mirando', 'espasmo'], titulo: 'Convulsión o crisis', urg: () => ['Dura más de 5 minutos, o hay varias seguidas sin recuperarse: dé el medicamento de rescate si lo tiene indicado y llame al ECU 911', 'Es la primera crisis', 'Labios morados o dificultad para respirar después', 'Ocurrió en el agua o con un golpe en la cabeza'], pronto: () => ['Crisis distinta a las habituales o más frecuentes', 'Recuperación más lenta de lo habitual'], casa: ['Durante la crisis: acostarla de lado, retirar objetos cercanos, no meter nada en la boca, mirar la hora', 'Anotar la duración y lo que pasó en el Diario para el neurólogo'] },
    { k: 'respira', palabras: ['respira', 'ahog', 'silbido', 'sibil', 'asma', 'falta de aire', 'tos'], titulo: 'Tos o dificultad para respirar', urg: () => ['Se le hunden las costillas o el cuello al respirar, aleteo nasal', 'Labios o uñas azulados', 'No puede hablar o llorar por falta de aire', 'Ruido fuerte al inspirar en reposo (estridor)'], pronto: () => ['Respiración rápida', 'Tos que no la deja dormir', 'Fiebre con tos de más de 3 días'], casa: ['Lavados nasales con suero fisiológico', 'No dar jarabes para la tos a menores de 6 años sin indicación'] },
    { k: 'deshidratacion', palabras: ['vomit', 'diarrea', 'deshidrat', 'no orina', 'gastro'], titulo: 'Vómitos o diarrea', urg: () => ['No orina en más de 8 horas, llora sin lágrimas, boca muy seca', 'Muy decaída o difícil de despertar', 'Vómito con sangre o verde', 'Dolor abdominal intenso y constante'], pronto: () => ['Vomita todo lo que toma por más de 8 horas', 'Diarrea con sangre', 'Diarrea de más de 7 días'], casa: ['Suero oral en pequeñas cantidades frecuentes (una cucharadita cada 1–2 minutos si vomita)', 'Seguir alimentando cuando tolere'] },
    { k: 'golpe', palabras: ['golpe', 'cayo', 'caida', 'cabeza', 'traumat'], titulo: 'Golpe en la cabeza', urg: () => ['Pérdida de conocimiento, convulsión o vómitos repetidos', 'Somnolencia excesiva, confusión o cambio de conducta', 'Sangre o líquido por la nariz u oídos', 'Hundimiento del cráneo o caída desde gran altura'], pronto: () => ['Dolor de cabeza que aumenta'], casa: ['Vigilar 24 horas; despertarla si duerme para comprobar que responde normalmente'] },
    { k: 'alergia', palabras: ['alergi', 'ronchas', 'urticaria', 'hinchaz', 'anafilax', 'picadura'], titulo: 'Reacción alérgica', urg: () => ['Dificultad para respirar, hinchazón de labios, lengua o garganta', 'Mareo o desmayo', 'Vómitos repetidos tras un alimento o medicamento: use adrenalina si la tiene y llame al ECU 911'], pronto: () => ['Ronchas que no mejoran con antihistamínico'], casa: ['Suspender el posible causante y anotarlo en Condiciones y alergias'] },
    { k: 'toxico', palabras: ['trago', 'ingirio', 'se tomo', 'intoxic', 'veneno', 'sobredosis', 'doble dosis', 'dosis doble', 'se comio'], titulo: 'Ingestión accidental o dosis de más', urg: () => ['Llame al CIATOX (Centro de Información Toxicológica del Ecuador) 1800-836366, gratuito las 24 horas, o al ECU 911', 'Somnolencia, convulsiones, dificultad para respirar: ECU 911 de inmediato'], pronto: () => [], casa: ['No provoque el vómito', 'Tenga a mano el envase del producto y el peso de la niña'] },
    { k: 'conducta', palabras: ['agresiv', 'autoles', 'se golpea', 'se muerde', 'crisis de conducta', 'berrinche', 'meltdown', 'ansiedad', 'no duerme'], titulo: 'Crisis de conducta, ansiedad o autolesiones', urg: () => ['Autolesión con heridas importantes o riesgo para su vida', 'Ideas o intentos de hacerse daño'], pronto: () => ['Cambio brusco de conducta sin causa aparente (descartar dolor: dientes, oídos, estreñimiento, menstruación)', 'Empeora tras iniciar o cambiar un medicamento'], casa: ['Ambiente tranquilo y con pocos estímulos; usar los apoyos que le funcionan (anótelos en el perfil TEA)', 'Registrar qué pasó antes (desencadenante) en «Terapias y conducta»: ayuda al especialista'] },
    { k: 'dolor_abd', palabras: ['dolor de barriga', 'dolor abdominal', 'dolor de estomago', 'barriga', 'abdomen'], titulo: 'Dolor abdominal', urg: () => ['Dolor intenso y constante, sobre todo en la parte baja derecha', 'Abdomen duro o muy distendido', 'Vómitos verdes o con sangre'], pronto: () => ['Dolor con fiebre o al orinar', 'Dolor que despierta por la noche o dura más de un día'], casa: ['Revisar estreñimiento (frecuente en TEA y con algunos medicamentos)'] },
  ];

  const EMERG = 'Ante una emergencia llame al **ECU 911**. Intoxicaciones: **CIATOX 1800-836366** (gratuito, 24 h).';
  return { MONITOREO, PLANES, TRIAJE, EMERG };
})();
