# Salud Familiar · historia clínica pediátrica

Aplicación web para llevar la salud completa de cada hija o hijo, con un perfil por niña.

**Enlace:** https://claude.ai/artifact/TjH5nnmRC3ZHQvsnwhYsXx (privado; se comparte desde el menú Compartir).

- `index.html`: estructura y estilos.
- `app.js`: interfaz, gráficos, asesor IA, documentos y respaldo.
- `engine.js`: motor clínico (percentiles OMS por método LMS, verificación de dosis, vacunas, reglas de alerta y TEA).
- `refs.js`: base de conocimiento (esquemas MSP/OMS/CDC, medicamentos pediátricos, interacciones, sueño AASM, hitos CDC, guía TEA AAP/NICE).
- `growth.js`: tablas LMS OMS 2006 (0–5 años) y OMS 2007 (5–19 años), datos de rcpchgrowth (MIT).
- `vendor/`: pdf.js (Apache-2.0) para leer PDF.

Material de apoyo: no sustituye la valoración del pediatra.
