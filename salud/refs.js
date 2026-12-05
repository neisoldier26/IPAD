/* Base de conocimiento clínico de referencia (pediatría).
   Fuentes: OMS/OPS, MSP Ecuador (esquema regular), CDC/ACIP 2025, AAP (Bright Futures; informe clínico TEA 2020),
   AASM 2016 (sueño), CDC «Aprenda los signos» 2022 (hitos), AAN 2020 (insomnio en TEA), FDA (alertas pediátricas),
   formularios pediátricos estándar (BNFc, Pediamécum AEP, Lexicomp pediátrico) para rangos de dosis habituales.
   Todo es material de apoyo: la decisión clínica corresponde al pediatra tratante. */
window.REFS = (() => {
  /* ---------- Esquemas de vacunación (edad en meses de cada dosis) ---------- */
  const VAC = {
    EC: { nombre: 'Ecuador · MSP (esquema regular)', nota: 'Esquema regular del Ministerio de Salud Pública del Ecuador. Puede cambiar por campañas o actualizaciones: confirme con el carnet y su centro de salud.', lista: [
      { c: 'BCG', n: 'BCG (tuberculosis)', d: [0] },
      { c: 'HBV', n: 'Hepatitis B pediátrica (recién nacido)', d: [0] },
      { c: 'ROTA', n: 'Rotavirus', d: [2, 4] },
      { c: 'IPV', n: 'Polio inactivada (fIPV)', d: [2, 4] },
      { c: 'OPV', n: 'Polio oral bivalente (bOPV)', d: [6, 18] },
      { c: 'PCV', n: 'Neumococo conjugada', d: [2, 4, 6] },
      { c: 'PENTA', n: 'Pentavalente (DPT-HB-Hib)', d: [2, 4, 6] },
      { c: 'DPT', n: 'DPT (refuerzos)', d: [18, 60] },
      { c: 'SRP', n: 'SRP (sarampión, rubéola, paperas)', d: [12, 18] },
      { c: 'FA', n: 'Fiebre amarilla', d: [12] },
      { c: 'VAR', n: 'Varicela', d: [15] },
      { c: 'HPV', n: 'VPH (virus del papiloma humano)', d: [108], sexo: 'F' },
      { c: 'DT', n: 'dT (difteria-tétanos)', d: [180] },
      { c: 'FLU', n: 'Influenza estacional', anual: 6 }
    ]},
    OMS: { nombre: 'OMS · recomendaciones de rutina', nota: 'Tabla resumen de vacunación de rutina recomendada por la OMS (posiciones vigentes). Cada país adapta edades y productos.', lista: [
      { c: 'BCG', n: 'BCG (tuberculosis)', d: [0] },
      { c: 'HBV', n: 'Hepatitis B (dosis al nacer)', d: [0] },
      { c: 'OPV', n: 'Polio oral (bOPV)', d: [0, 1.5, 2.5, 3.5] },
      { c: 'IPV', n: 'Polio inactivada (IPV)', d: [3.5, 9] },
      { c: 'PENTA', n: 'DTP-HepB-Hib', d: [1.5, 2.5, 3.5] },
      { c: 'DPT', n: 'DTP refuerzos', d: [12, 48] },
      { c: 'PCV', n: 'Neumococo conjugada', d: [1.5, 2.5, 3.5] },
      { c: 'ROTA', n: 'Rotavirus', d: [1.5, 2.5] },
      { c: 'SRP', n: 'Sarampión-rubéola (SR/SRP)', d: [9, 15] },
      { c: 'FA', n: 'Fiebre amarilla (zonas de riesgo)', d: [9] },
      { c: 'HPV', n: 'VPH (9–14 años)', d: [108], sexo: 'F' },
      { c: 'DT', n: 'Td refuerzo adolescente', d: [120] },
      { c: 'FLU', n: 'Influenza estacional', anual: 6 }
    ]},
    CDC: { nombre: 'EE. UU. · CDC/ACIP', nota: 'Calendario infantil y adolescente CDC/ACIP. Útil como referencia internacional ampliada.', lista: [
      { c: 'HBV', n: 'Hepatitis B', d: [0, 1, 6] },
      { c: 'ROTA', n: 'Rotavirus', d: [2, 4, 6] },
      { c: 'DTAP', n: 'DTaP', d: [2, 4, 6, 15, 48] },
      { c: 'HIB', n: 'Hib', d: [2, 4, 6, 12] },
      { c: 'PCV', n: 'Neumococo conjugada', d: [2, 4, 6, 12] },
      { c: 'IPV', n: 'Polio inactivada (IPV)', d: [2, 4, 6, 48] },
      { c: 'SRP', n: 'SRP (MMR)', d: [12, 48] },
      { c: 'VAR', n: 'Varicela', d: [12, 48] },
      { c: 'HAV', n: 'Hepatitis A', d: [12, 18] },
      { c: 'TDAP', n: 'Tdap', d: [132] },
      { c: 'HPV', n: 'VPH', d: [132, 138] },
      { c: 'MEN', n: 'Meningococo ACWY', d: [132, 192] },
      { c: 'FLU', n: 'Influenza estacional', anual: 6 }
    ]}
  };

  /* ---------- Medicamentos pediátricos ----------
     dk: mg/kg/dosis [min,max] · dd: mg/kg/día [min,max] · md: máx mg/dosis · mday: máx mg/día
     ab: por edad [[desdeMeses, hastaMeses, minDía, maxDía]] · u: unidad de la dosis (mg por defecto)
     minA: edad mínima (meses) · prohibe: [edadMeses, gravedad, mensaje] · g: grupo (alergias e interacciones) */
  const MED = [
    { k: 'paracetamol', n: 'Paracetamol (acetaminofén)', al: ['acetaminofen', 'tempra', 'panadol', 'tylenol', 'finalin', 'termofin', 'umbral'], dk: [10, 15], dd: [0, 75], md: 1000, mday: 4000, g: 'analgesico', mon: 'No combinar con otros productos que contengan paracetamol (antigripales). Intervalo mínimo 4 h.' },
    { k: 'ibuprofeno', n: 'Ibuprofeno', al: ['advil', 'motrin', 'buprex', 'febratic', 'dolofen'], dk: [5, 10], dd: [0, 40], md: 600, mday: 2400, minA: 6, g: 'aine', mon: 'Dar con alimentos; evitar si hay deshidratación, vómitos persistentes o varicela.' },
    { k: 'naproxeno', n: 'Naproxeno', al: ['apronax', 'flanax'], dd: [10, 15], mday: 1000, minA: 24, g: 'aine' },
    { k: 'metamizol', n: 'Metamizol (dipirona)', al: ['dipirona', 'novalgina', 'buscapina compositum'], dk: [10, 17], md: 1000, mday: 4000, minA: 3, g: 'analgesico', mon: 'Riesgo poco frecuente de agranulocitosis: consultar si fiebre persistente, dolor de garganta o úlceras bucales.' },
    { k: 'aspirina', n: 'Ácido acetilsalicílico (aspirina)', al: ['acido acetilsalicilico', 'asa ', 'aspirina'], g: 'aine', prohibe: [216, 'urg', 'Ácido acetilsalicílico en menores de 18 años: riesgo de síndrome de Reye. Solo si lo indicó un especialista (p. ej., enfermedad de Kawasaki).'] },
    { k: 'amoxiclav', n: 'Amoxicilina + ácido clavulánico', al: ['clavulan', 'augmentin', 'amoxicilina clavul', 'amoxicilina/clav', 'amoxicilina + clav'], dd: [25, 90], mday: 4000, g: 'penicilina', nt: 'Dosis expresada en amoxicilina.' },
    { k: 'amoxicilina', n: 'Amoxicilina', al: ['amoxil', 'amoxi'], dd: [25, 100], mday: 4000, g: 'penicilina', nt: 'Estándar 40–50 mg/kg/día; dosis alta (otitis, neumonía) 80–90 mg/kg/día.' },
    { k: 'ampicilina', n: 'Ampicilina', dd: [50, 200], mday: 12000, g: 'penicilina' },
    { k: 'penicilina', n: 'Penicilina', al: ['benzatinica', 'bencilpenicilina', 'pen v'], g: 'penicilina' },
    { k: 'dicloxacilina', n: 'Dicloxacilina', dd: [25, 50], mday: 2000, g: 'penicilina' },
    { k: 'cefalexina', n: 'Cefalexina', al: ['keflex'], dd: [25, 100], mday: 4000, g: 'cefalosporina' },
    { k: 'cefuroxima', n: 'Cefuroxima', al: ['zinnat'], dd: [20, 30], mday: 1000, g: 'cefalosporina' },
    { k: 'cefixima', n: 'Cefixima', dd: [8, 8.5], mday: 400, g: 'cefalosporina' },
    { k: 'cefadroxilo', n: 'Cefadroxilo', dd: [30, 30.5], mday: 2000, g: 'cefalosporina' },
    { k: 'ceftriaxona', n: 'Ceftriaxona', dd: [50, 100], mday: 4000, g: 'cefalosporina' },
    { k: 'azitromicina', n: 'Azitromicina', al: ['zitromax', 'azitrom'], dd: [5, 12], mday: 500, g: 'macrolido', nt: 'Habitual: 10 mg/kg el día 1 y 5 mg/kg días 2–5, o 10 mg/kg/día por 3 días.' },
    { k: 'claritromicina', n: 'Claritromicina', al: ['klaricid'], dd: [7.5, 15], mday: 1000, g: 'macrolido', inh3a4: true },
    { k: 'eritromicina', n: 'Eritromicina', dd: [30, 50], mday: 2000, g: 'macrolido', inh3a4: true },
    { k: 'tmpsmx', n: 'Trimetoprim-sulfametoxazol', al: ['cotrimoxazol', 'bactrim', 'trimetoprim', 'sulfametoxazol'], dd: [6, 12], mday: 320, minA: 2, g: 'sulfa', nt: 'Dosis expresada en trimetoprima (TMP).' },
    { k: 'nitrofurantoina', n: 'Nitrofurantoína', al: ['macrodantina'], dd: [5, 7], mday: 400, minA: 1 },
    { k: 'metronidazol', n: 'Metronidazol', al: ['flagyl'], dd: [15, 50], mday: 2000 },
    { k: 'nitazoxanida', n: 'Nitazoxanida', al: ['colufase', 'daxon'], ab: [[12, 47, 200, 200], [48, 143, 400, 400], [144, 999, 1000, 1000]], minA: 12 },
    { k: 'albendazol', n: 'Albendazol', al: ['zentel'], ab: [[12, 23, 200, 200], [24, 999, 400, 400]], minA: 12 },
    { k: 'mebendazol', n: 'Mebendazol', al: ['vermox'], md: 500, minA: 12 },
    { k: 'fluconazol', n: 'Fluconazol', dd: [3, 12], mday: 400 },
    { k: 'aciclovir', n: 'Aciclovir', al: ['zovirax'], dd: [20, 80], mday: 3200 },
    { k: 'oseltamivir', n: 'Oseltamivir', al: ['tamiflu'], wbDose: [[0, 15, 30], [15.01, 23, 45], [23.01, 40, 60], [40.01, 999, 75]], nt: 'Menores de 1 año: 3 mg/kg/dosis c/12 h.' },
    { k: 'cetirizina', n: 'Cetirizina', al: ['zyrtec', 'alercet'], ab: [[6, 23, 2.5, 5], [24, 71, 2.5, 5], [72, 999, 5, 10]], minA: 6 },
    { k: 'levocetirizina', n: 'Levocetirizina', al: ['xyzal'], ab: [[6, 71, 1.25, 1.25], [72, 143, 2.5, 2.5], [144, 999, 5, 5]], minA: 6 },
    { k: 'desloratadina', n: 'Desloratadina', al: ['aerius'], ab: [[6, 11, 1, 1], [12, 71, 1.25, 1.25], [72, 143, 2.5, 2.5], [144, 999, 5, 5]], minA: 6 },
    { k: 'loratadina', n: 'Loratadina', al: ['clarityne', 'clarytine'], ab: [[24, 71, 5, 5], [72, 999, 10, 10]], minA: 24 },
    { k: 'difenhidramina', n: 'Difenhidramina', al: ['benadryl'], dd: [2, 5], mday: 300, minA: 24, g: 'antihistaminico1', mon: 'Puede causar excitación paradójica en niños (frecuente en TEA). No usar como inductor del sueño sin indicación.' },
    { k: 'hidroxicina', n: 'Hidroxicina', al: ['atarax'], dd: [1, 2], mday: 100, g: 'antihistaminico1', qt: true },
    { k: 'clorfenamina', n: 'Clorfenamina (clorfeniramina)', al: ['clorfeniramina', 'clorotrimeton'], ab: [[24, 71, 1, 6], [72, 143, 2, 12], [144, 999, 4, 24]], minA: 24, g: 'antihistaminico1' },
    { k: 'prometazina', n: 'Prometazina', al: ['fenergan', 'phenergan'], prohibe: [24, 'urg', 'Prometazina en menores de 2 años: riesgo de depresión respiratoria fatal (advertencia FDA).'] },
    { k: 'prednisolona', n: 'Prednisolona / prednisona', al: ['prednisona', 'prednisolona', 'meticorten'], dd: [0.5, 2], mday: 60, mon: 'Cursos prolongados: vigilar presión arterial, glucosa, crecimiento y no suspender bruscamente.' },
    { k: 'dexametasona', n: 'Dexametasona', al: ['decadron'], dk: [0.15, 0.6], md: 16 },
    { k: 'ondansetron', n: 'Ondansetrón', al: ['zofran'], dk: [0.1, 0.15], md: 8, minA: 6, qt: true },
    { k: 'omeprazol', n: 'Omeprazol', al: ['losec'], dd: [0.7, 3.5], mday: 40, mon: 'Uso prolongado: puede reducir absorción de hierro, B12 y magnesio.' },
    { k: 'esomeprazol', n: 'Esomeprazol', al: ['nexium'], dd: [0.5, 1.5], mday: 40 },
    { k: 'famotidina', n: 'Famotidina', dd: [0.5, 1], mday: 40 },
    { k: 'hierro', n: 'Hierro (sulfato ferroso u otros)', al: ['sulfato ferroso', 'ferroso', 'fumarato ferroso', 'hierro polimaltosado', 'maltofer', 'ferranin'], dd: [1, 6], mday: 200, g: 'hierro', nt: 'Dosis en hierro elemental: profilaxis 1–2 mg/kg/día; tratamiento 3–6 mg/kg/día. Control de hemoglobina/ferritina a las 4–8 semanas.' },
    { k: 'vitaminad', n: 'Vitamina D (colecalciferol)', al: ['vitamina d', 'colecalciferol', 'vit d', 'd3'], u: 'UI', abUL: [[0, 5, 1000], [6, 11, 1500], [12, 47, 2500], [48, 107, 3000], [108, 999, 4000]], nt: 'Recomendación diaria: 400 UI (< 1 año) y 600 UI (≥ 1 año). Límite superior según IOM.' },
    { k: 'zinc', n: 'Zinc', ab: [[0, 5, 10, 10], [6, 999, 20, 20]], nt: 'OMS en diarrea aguda: 10–14 días.' },
    { k: 'peg', n: 'Polietilenglicol 3350', al: ['polietilenglicol', 'peg 3350', 'miralax', 'movicol', 'barex'], u: 'g', dd: [0.2, 1.5], mday: 17, nt: 'Mantenimiento 0,4–0,8 g/kg/día (máx 17 g/día). Desimpactación 1–1,5 g/kg/día por 3–6 días (ESPGHAN/NASPGHAN).' },
    { k: 'lactulosa', n: 'Lactulosa', u: 'mL', dd: [1, 3], mday: 60 },
    { k: 'montelukast', n: 'Montelukast', al: ['singulair'], ab: [[6, 71, 4, 4], [72, 179, 5, 5], [180, 999, 10, 10]], minA: 6, mon: 'Advertencia FDA: vigilar cambios de conducta, sueño, pesadillas, agitación o ánimo (especialmente relevante en TEA).' },
    { k: 'salbutamol', n: 'Salbutamol inhalado', al: ['albuterol', 'ventolin'], u: 'puff', mon: 'Uso de rescate más de 2 veces por semana sugiere asma no controlada (GINA).' },
    { k: 'budesonida', n: 'Budesonida / corticoide inhalado', al: ['budesonida', 'fluticasona', 'beclometasona', 'pulmicort', 'flixotide'], mon: 'Enjuagar la boca tras usarlo; controlar talla en uso prolongado.' },
    { k: 'melatonina', n: 'Melatonina', ab: [[24, 999, 0.5, 10]], minA: 24, mon: 'Administrar 30–60 min antes de dormir, junto con higiene del sueño. AAN 2020: opción de primera línea para insomnio en TEA.' },
    { k: 'risperidona', n: 'Risperidona', al: ['risperdal'], ab: [[60, 999, 0.25, 3]], mday: 3, g: 'antipsicotico', minA: 60, mon: 'Antipsicótico: peso/IMC y cintura cada visita; glucosa y lípidos en ayunas al inicio, a los 3 meses y luego anual; prolactina si hay síntomas; vigilar movimientos anormales.', metab: true },
    { k: 'aripiprazol', n: 'Aripiprazol', al: ['abilify'], ab: [[72, 999, 2, 15]], mday: 15, g: 'antipsicotico', minA: 72, mon: 'Antipsicótico: peso/IMC, glucosa y lípidos al inicio, 3 meses y anual; vigilar acatisia e inquietud.', metab: true },
    { k: 'quetiapina', n: 'Quetiapina', al: ['seroquel'], ab: [[120, 999, 25, 600]], g: 'antipsicotico', metab: true, qt: true, mon: 'Monitorización metabólica y de presión arterial.' },
    { k: 'metilfenidato', n: 'Metilfenidato', al: ['ritalin', 'concerta', 'medikinet'], ab: [[72, 999, 5, 60]], dd: [0, 2], mday: 72, g: 'estimulante', minA: 72, mon: 'Presión arterial, frecuencia cardíaca, peso, talla, apetito, sueño y tics en cada control.', estim: true },
    { k: 'lisdexanfetamina', n: 'Lisdexanfetamina', al: ['vyvanse', 'elvanse'], ab: [[72, 999, 20, 70]], mday: 70, g: 'estimulante', minA: 72, estim: true, mon: 'Presión arterial, frecuencia cardíaca, peso, talla, apetito y sueño.' },
    { k: 'atomoxetina', n: 'Atomoxetina', al: ['strattera'], dd: [0.5, 1.4], mday: 100, minA: 72, mon: 'Vigilar ideación suicida (advertencia FDA), presión arterial y función hepática si hay síntomas.' },
    { k: 'guanfacina', n: 'Guanfacina', al: ['intuniv'], ab: [[72, 155, 1, 4], [156, 999, 1, 7]], mday: 7, mon: 'Presión arterial y frecuencia cardíaca; somnolencia. No suspender bruscamente.' },
    { k: 'clonidina', n: 'Clonidina', al: ['catapresan'], ab: [[48, 999, 0.025, 0.4]], u: 'mg', mon: 'Presión arterial, frecuencia cardíaca, somnolencia. No suspender bruscamente (hipertensión de rebote).' },
    { k: 'fluoxetina', n: 'Fluoxetina', al: ['prozac'], ab: [[72, 999, 5, 60]], g: 'isrs', cyp2d6: true, mon: 'ISRS: vigilar activación, irritabilidad e ideación suicida (advertencia FDA), sobre todo al inicio y en cambios de dosis.' },
    { k: 'sertralina', n: 'Sertralina', al: ['zoloft', 'altruline'], ab: [[72, 999, 12.5, 200]], g: 'isrs', mon: 'ISRS: vigilar activación e ideación suicida (advertencia FDA).' },
    { k: 'escitalopram', n: 'Escitalopram', al: ['lexapro'], ab: [[84, 999, 2.5, 20]], g: 'isrs', qt: true, mon: 'ISRS: vigilar activación e ideación suicida.' },
    { k: 'paroxetina', n: 'Paroxetina', g: 'isrs', cyp2d6: true, mon: 'No recomendada habitualmente en pediatría.' },
    { k: 'valproato', n: 'Ácido valproico / valproato', al: ['valproico', 'valproato', 'depakene', 'depakote', 'valcote'], dd: [10, 60], g: 'antiepileptico', mon: 'Hemograma con plaquetas, función hepática y niveles séricos; peso. En niñas y adolescentes: riesgo teratogénico alto: requiere plan de prevención de embarazo desde la pubertad (EMA/MHRA).', valp: true },
    { k: 'levetiracetam', n: 'Levetiracetam', al: ['keppra'], dd: [10, 60], mday: 3000, g: 'antiepileptico', mon: 'Vigilar irritabilidad, agresividad o cambios de ánimo (efecto conductual frecuente).' },
    { k: 'carbamazepina', n: 'Carbamazepina', al: ['tegretol'], dd: [10, 35], mday: 1600, g: 'antiepileptico', inductor: true, mon: 'Hemograma, sodio, función hepática y niveles. Inductor enzimático: reduce niveles de muchos fármacos.' },
    { k: 'oxcarbazepina', n: 'Oxcarbazepina', al: ['trileptal'], dd: [8, 60], mday: 2400, g: 'antiepileptico', mon: 'Sodio sérico (hiponatremia).' },
    { k: 'lamotrigina', n: 'Lamotrigina', al: ['lamictal'], g: 'antiepileptico', mon: 'Titulación lenta obligatoria; suspender y consultar ante cualquier erupción cutánea.' },
    { k: 'topiramato', n: 'Topiramato', al: ['topamax'], dd: [1, 9], mday: 400, g: 'antiepileptico', mon: 'Apetito, peso, cálculos renales, dificultades de lenguaje/cognición.' },
    { k: 'midazolam', n: 'Midazolam bucal/nasal (rescate)', ab: [[3, 11, 2.5, 2.5], [12, 59, 5, 5], [60, 119, 7.5, 7.5], [120, 999, 10, 10]], g: 'benzo', nt: 'Dosis única de rescate por crisis; seguir el plan de crisis del neurólogo.' },
    { k: 'diazepam', n: 'Diazepam', al: ['valium'], md: 20, g: 'benzo' },
    { k: 'clonazepam', n: 'Clonazepam', al: ['rivotril', 'klonopin', 'clonapam'], dd: [0.01, 0.2], mday: 20, g: 'benzo', mon: 'Somnolencia, babeo, cambios de conducta o irritabilidad. No suspender de golpe: retirar de forma gradual según indique el neurólogo.' },
    { k: 'clobazam', n: 'Clobazam', al: ['frisium', 'onfi', 'urbanyl'], g: 'benzo', mon: 'Somnolencia, babeo, cambios de conducta. No suspender de golpe.' },
    { k: 'lorazepam', n: 'Lorazepam', al: ['ativan'], g: 'benzo', mon: 'Sedación. No suspender de golpe.' },
    { k: 'fenobarbital', n: 'Fenobarbital', al: ['luminal', 'gardenal'], g: 'antiepileptico', inductor: true, mon: 'Somnolencia, hiperactividad o irritabilidad; niveles séricos. Inductor enzimático.' },
    { k: 'fenitoina', n: 'Fenitoína', al: ['epamin', 'dilantin', 'difenilhidantoina'], g: 'antiepileptico', inductor: true, mon: 'Niveles séricos, encías, marcha y equilibrio. Inductor enzimático.' },
    { k: 'etosuximida', n: 'Etosuximida', al: ['zarontin'], g: 'antiepileptico', mon: 'Molestias digestivas, hemograma.' },
    { k: 'vigabatrina', n: 'Vigabatrina', al: ['sabril'], g: 'antiepileptico', mon: 'Control oftalmológico periódico (campo visual).' },
    { k: 'lacosamida', n: 'Lacosamida', al: ['vimpat'], g: 'antiepileptico', mon: 'Mareo, ECG si hay alteraciones del ritmo cardíaco.' },
    { k: 'cannabidiol', n: 'Cannabidiol (CBD)', al: ['epidiolex', 'cbd'], g: 'antiepileptico', mon: 'Función hepática, sobre todo junto a valproato; somnolencia y apetito.' },
    { k: 'gabapentina', n: 'Gabapentina', al: ['neurontin'], mon: 'Somnolencia, cambios de conducta.' },
    { k: 'trazodona', n: 'Trazodona', al: ['trittico', 'desyrel'], mon: 'Sedación, mareo al levantarse.' },
    { k: 'olanzapina', n: 'Olanzapina', al: ['zyprexa'], g: 'antipsicotico', mon: 'Antipsicótico: peso/IMC, glucosa y lípidos; aumento de apetito frecuente.' },
    { k: 'haloperidol', n: 'Haloperidol', al: ['haldol'], g: 'antipsicotico', mon: 'Rigidez, temblor o movimientos anormales; ECG si hay otros fármacos que prolongan el QT.' },
    { k: 'acidofolico', n: 'Ácido fólico', al: ['folico'] },
    { k: 'magnesio', n: 'Magnesio' },
    { k: 'vitaminab12', n: 'Vitamina B12', al: ['cianocobalamina', 'b12'] },
    { k: 'simeticona', n: 'Simeticona', al: ['gaseovet', 'mylicon'] },
    { k: 'codeina', n: 'Codeína', g: 'opioide', prohibe: [144, 'urg', 'Codeína contraindicada en menores de 12 años (FDA/EMA): riesgo de depresión respiratoria.'] },
    { k: 'tramadol', n: 'Tramadol', g: 'opioide', prohibe: [144, 'urg', 'Tramadol contraindicado en menores de 12 años (FDA).'] },
    { k: 'loperamida', n: 'Loperamida', al: ['imodium'], prohibe: [24, 'urg', 'Loperamida contraindicada en menores de 2 años.'] },
    { k: 'benzocaina', n: 'Benzocaína oral', prohibe: [24, 'urg', 'Benzocaína oral en menores de 2 años: riesgo de metahemoglobinemia (FDA).'] },
    { k: 'antitusivo', n: 'Antigripal / antitusivo / descongestionante', al: ['dextrometorfano', 'fenilefrina', 'pseudoefedrina', 'antigripal', 'ambroxol', 'carbocisteina', 'bromhexina', 'noxpirin', 'tapsin'], prohibe: [48, 'att', 'Antitusivos y antigripales de venta libre no se recomiendan en menores de 4 años (AAP; FDA en < 2 años). Pueden contener paracetamol: riesgo de duplicación.'] },
    { k: 'levotiroxina', n: 'Levotiroxina', al: ['eutirox', 'synthroid'], u: 'mcg', mon: 'TSH y T4 libre periódicas; dar en ayunas, separar 4 h de hierro o calcio.' },
    { k: 'omega3', n: 'Omega-3', al: ['omega 3', 'dha'] },
    { k: 'probiotico', n: 'Probiótico', al: ['probiotico', 'lactobacillus', 'saccharomyces', 'floratil', 'enterogermina'] },
    { k: 'multivitaminico', n: 'Multivitamínico', al: ['multivitamin', 'polivitamin', 'vitaminas'] },
    { k: 'calcio', n: 'Calcio', al: ['carbonato de calcio', 'citrato de calcio'], g: 'calcio' }
  ];

  /* Interacciones relevantes en pediatría [condiciónA, condiciónB, gravedad, mensaje] (k: fármaco · g: grupo · p: propiedad) */
  const INTER = [
    ['g:antipsicotico', 'p:cyp2d6', 'att', 'Fluoxetina/paroxetina inhiben CYP2D6 y elevan los niveles de risperidona y aripiprazol: suele requerir dosis menor del antipsicótico.'],
    ['k:valproato', 'k:lamotrigina', 'urg', 'Valproato duplica los niveles de lamotrigina: mayor riesgo de erupción grave (Stevens-Johnson). Requiere titulación especial.'],
    ['p:inductor', 'g:antipsicotico', 'att', 'Carbamazepina reduce los niveles de risperidona/aripiprazol: posible pérdida de eficacia.'],
    ['p:inductor', 'k:valproato', 'att', 'Carbamazepina reduce los niveles de valproato.'],
    ['p:inh3a4', 'k:carbamazepina', 'urg', 'Claritromicina/eritromicina elevan los niveles de carbamazepina: riesgo de toxicidad.'],
    ['p:inh3a4', 'k:quetiapina', 'att', 'Macrólido inhibidor de CYP3A4 eleva niveles de quetiapina.'],
    ['g:isrs', 'g:aine', 'att', 'ISRS + antiinflamatorio: mayor riesgo de sangrado digestivo.'],
    ['g:macrolido', 'p:qt', 'att', 'Macrólido junto a fármaco que prolonga el QT: riesgo de arritmia; valorar ECG.'],
    ['g:antipsicotico', 'p:qt', 'info', 'Antipsicótico junto a otro fármaco que prolonga el QT: valorar ECG.'],
    ['g:isrs', 'k:ondansetron', 'info', 'ISRS + ondansetrón: riesgo bajo de síndrome serotoninérgico/QT; vigilar.'],
    ['g:benzo', 'g:opioide', 'urg', 'Benzodiacepina + opioide: riesgo de depresión respiratoria.'],
    ['g:hierro', 'g:calcio', 'info', 'Hierro y calcio reducen su absorción mutua: separar al menos 2 horas.'],
    ['k:levotiroxina', 'g:hierro', 'info', 'Separar levotiroxina 4 horas del hierro.'],
    ['k:omeprazol', 'g:hierro', 'info', 'El omeprazol reduce la absorción del hierro oral.'],
    ['g:antihistaminico1', 'g:benzo', 'att', 'Sedantes combinados: sedación excesiva.'],
    ['g:antipsicotico', 'g:antihistaminico1', 'info', 'Sedación aditiva; vigilar somnolencia.']
  ];

  /* Alergias: texto → grupo farmacológico */
  const ALERG = [
    [/penicil|amoxi|ampici|clavul|dicloxa/, 'penicilina'],
    [/cefal|cefu|cefi|ceftri|cefadro/, 'cefalosporina'],
    [/sulfa|cotrimox|bactrim|trimetoprim/, 'sulfa'],
    [/aine|ibupro|aspirin|naprox|antiinflam|diclofen/, 'aine'],
    [/macrol|azitro|claritro|eritro/, 'macrolido'],
    [/metamizol|dipirona/, 'analgesico']
  ];

  /* Sueño recomendado (AASM 2016, horas en 24 h incluyendo siestas) */
  const SUENO = [[4, 11, 12, 16], [12, 23, 11, 14], [24, 59, 10, 13], [60, 143, 9, 12], [144, 216, 8, 10]];

  /* Hitos del desarrollo (CDC «Aprenda los signos. Reaccione pronto», 2022: lo que hace el 75 % de los niños a esa edad) */
  const HITOS = [
    [2, ['Se calma cuando se le habla o se la carga', 'Mira tu cara', 'Sonríe cuando le hablas', 'Hace sonidos además del llanto', 'Levanta la cabeza boca abajo']],
    [4, ['Sonríe para llamar tu atención', 'Ríe suavemente', 'Hace sonidos «ooo», «aah»', 'Se lleva las manos a la boca', 'Sostiene la cabeza firme al cargarla']],
    [6, ['Reconoce a personas conocidas', 'Hace turnos de sonidos contigo', 'Sopla «trompetillas»', 'Se da vuelta de boca abajo a boca arriba', 'Se apoya en las manos estando boca abajo']],
    [9, ['Es tímida o se aferra ante extraños', 'Reacciona cuando la llamas por su nombre', 'Dice «mamamama», «babababa»', 'Busca objetos que se caen', 'Se sienta sin apoyo']],
    [12, ['Juega a «palmitas»', 'Dice adiós con la mano', 'Dice «mamá» o «papá» con significado', 'Mete objetos en un recipiente', 'Se pone de pie con apoyo']],
    [15, ['Imita a otros niños al jugar', 'Te muestra un objeto que le gusta', 'Señala para pedir algo', 'Dice 1–2 palabras además de mamá/papá', 'Da algunos pasos sola']],
    [18, ['Se aleja pero verifica que estés cerca', 'Señala para mostrarte algo interesante', 'Intenta decir 3 o más palabras', 'Sigue instrucciones de un paso sin gestos', 'Camina sola']],
    [24, ['Nota cuando otros están tristes o heridos', 'Mira tu cara para ver cómo reaccionar', 'Señala cosas en un libro cuando preguntas', 'Junta 2 palabras («más leche»)', 'Patea una pelota']],
    [30, ['Juega al lado de otros niños', 'Te muestra lo que puede hacer («¡mira!»)', 'Dice unas 50 palabras', 'Juego simbólico (dar de comer a una muñeca)', 'Salta con ambos pies']],
    [36, ['Se calma a los 10 min de separarse de ti', 'Se une al juego de otros niños', 'Conversa con al menos 2 intercambios', 'Dice su nombre', 'Copia un círculo']],
    [48, ['Juega a ser otra persona (maestra, superhéroe)', 'Pide jugar con otros niños', 'Dice oraciones de 4 o más palabras', 'Cuenta algo que pasó en el día', 'Atrapa una pelota grande']],
    [60, ['Sigue reglas o toma turnos en juegos', 'Canta, baila o actúa para ti', 'Cuenta una historia con 2 o más hechos', 'Cuenta hasta 10', 'Salta en un pie']]
  ];

  /* Guía de TEA para la ficha (AAP 2020, NICE CG128/CG170, CDC) */
  const TEA = {
    vigilar: [
      ['Sueño', 'Insomnio en 50–80 %. Primero higiene del sueño y rutina visual; melatonina es opción de primera línea (AAN 2020).'],
      ['Gastrointestinal', 'Estreñimiento, reflujo y dolor abdominal son frecuentes y suelen manifestarse como cambios de conducta, irritabilidad o autolesiones.'],
      ['Alimentación selectiva', 'Riesgo de déficit de hierro, vitamina D, calcio, zinc, B12 y vitamina C (escorbuto). Valorar perfil nutricional y derivación a nutrición/terapia de alimentación.'],
      ['Epilepsia', '20–30 % la desarrollan, con picos en la primera infancia y la adolescencia. Episodios de mirada fija, regresión o caídas requieren evaluación con EEG.'],
      ['Salud mental', 'Ansiedad, TDAH, TOC y depresión son comórbidos frecuentes; la adolescencia es un periodo de mayor riesgo.'],
      ['Regresión', 'Toda pérdida de habilidades del lenguaje o sociales después de los 2 años requiere evaluación médica pronta.'],
      ['Dolor no comunicado', 'Ante un cambio de conducta, descarte causas médicas: dental, otitis, estreñimiento, menstruación, fracturas, sueño.'],
      ['Seguridad', 'Fuga o deambulación (aprox. 50 %): identificación, cerraduras, enseñar a nadar, registro con la policía local o el ECU 911.'],
      ['Pubertad', 'En niñas: preparar la menarquia con apoyos visuales desde los 8–9 años; vigilar cambios de conducta asociados al ciclo.'],
      ['Estudios recomendados', 'AAP: microarreglo cromosómico y X frágil (en niñas, según el caso, MECP2); audiometría y valoración visual.']
    ],
    hermanos: 'Los hermanos menores de una niña con TEA tienen un riesgo de recurrencia cercano al 20 % (Ozonoff et al., Pediatrics). AAP: vigilancia del desarrollo en cada control y tamizaje específico (M-CHAT-R/F) a los 18 y 24 meses, con derivación precoz ante cualquier señal.'
  };

  return { VAC, MED, INTER, ALERG, SUENO, HITOS, TEA };
})();
