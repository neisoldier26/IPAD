# Normativa CP · Contratación Pública Ecuador

*by Hernando Mendoza*

App web para iPad (se instala en la pantalla de inicio, sin App Store ni suscripciones) que mantiene al día la normativa de contratación pública.

## Qué hace

- **Inicio y novedades:** cada vez que la abres muestra lo nuevo publicado en el Registro Oficial: resoluciones del SERCOP, leyes y decretos, extractos de pronunciamientos de la Procuraduría y acuerdos de la Contraloría. Las publicaciones nuevas desde tu última visita aparecen marcadas.
- **Favoritos:** LOSNCP, RGLOSNCP, Normas de Control Interno y pronunciamientos de la PGE, con su estado de vigencia. Si se publica una reforma posterior a tu copia, la app te avisa.
- **Consulta legal (IA):** preguntas en lenguaje natural, por ejemplo: «¿cuál es el procedimiento para aplicar multas por incumplimiento del cronograma?». La app busca en el iPad los artículos pertinentes y Claude (Anthropic) redacta la respuesta con la base legal: cada afirmación lleva su cita, como [LOSNCP Art. 71] o [NCI 408-17], y cada cita lleva al artículo. Requiere una clave de API propia (pago por uso, sin suscripción), que se guarda solo en el iPad. Sin clave, la app muestra igual los artículos relacionados.
- **Buscador:** búsqueda por artículo en todos los textos, sin importar las tildes, con frases exactas entre comillas y consultas rápidas (administrador del contrato, fiscalización, términos de referencia…).
- **Exportar:** cualquier artículo o selección de artículos se exporta en **PDF** (texto real) o en **imagen PNG**, con la fuente y la fecha.
- **Mis fragmentos:** guarda con la estrella los artículos que usas a menudo.
- **Sin conexión:** funciona sin internet con la última copia descargada.

## De dónde salen los datos

| Fuente | Cómo se obtiene |
|---|---|
| Registro Oficial (RSS de búsqueda) | Automático, 4 veces al día (07:07, 12:07, 17:07 y 21:37, hora de Ecuador) (`scripts/actualizar.py`) |
| Contraloría: normativa vigente y NCI | Automático; las NCI se dividen por norma y se aplican las reformas |
| LOSNCP y RGLOSNCP (portal del SERCOP) | El portal del SERCOP solo responde desde Ecuador, así que el PDF oficial se importa desde el iPad (botón **Obtener del SERCOP** y luego **Importar PDF**). Se procesa en el dispositivo. |
| Pronunciamientos de la PGE | Los extractos mensuales llegan desde el Registro Oficial; el texto completo se puede importar en PDF. |

Las direcciones de los PDF oficiales y las fechas de la última reforma conocida están en `data/fuentes.json`.

## Instalar en el iPad

1. Abre la dirección de la app en **Safari**.
2. Toca **Compartir → Añadir a pantalla de inicio**.

## Estructura

```
index.html, css/, js/          App (sin dependencias de compilación)
vendor/                        pdf.js (lectura de PDF), jsPDF (exportación) y SDK oficial de Anthropic (consulta legal)
sw.js, manifest.webmanifest    Instalación y funcionamiento sin conexión
scripts/actualizar.py          Recolector de datos oficiales
data/                          Datos generados (novedades, Contraloría, NCI)
.github/workflows/             Actualización automática y publicación en GitHub Pages
```

Probar en el computador: `python3 -m http.server` y abrir `http://localhost:8000`.

> Herramienta de consulta. Verifica siempre el texto en la fuente oficial antes de citarlo en un documento.
