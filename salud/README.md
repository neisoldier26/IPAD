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

## Versión web (GitHub Pages)

Dirección: https://neisoldier26.github.io/IPAD/salud/

Fuera de Claude, `standalone.js` ofrece la misma interfaz que `window.claude`:
- **Datos y documentos:** se guardan en IndexedDB, solo en este dispositivo. Use «Exportar respaldo» con frecuencia.
- **Asesor IA:** usa la clave de API de Anthropic del usuario (botón «Activar asesor IA»). Funciona con el modelo `claude-opus-5-5`, búsqueda web en fuentes oficiales y lectura de documentos.
- **Descargas:** se hacen directamente desde el navegador.

El flujo `.github/workflows/actualizar.yml` copia la carpeta `salud/` al sitio en cada push a `main`.

### Sincronización con Google Drive

Sirve para usar la aplicación en varios dispositivos. Los datos y documentos se guardan en la carpeta **Salud Familiar** del Drive del usuario. La aplicación usa el permiso `drive.file`, así que solo puede ver los archivos que ella misma crea.

Necesita un ID de cliente OAuth de Google, que se crea una sola vez:

1. En console.cloud.google.com, cree un proyecto y habilite **Google Drive API**.
2. En la **Pantalla de consentimiento OAuth**:
   - Tipo Externo.
   - Agregue su correo como usuario de prueba.
3. Vaya a **Credenciales → ID de cliente OAuth → Aplicación web**.
   - Origen autorizado: `https://neisoldier26.github.io`
4. Pegue el ID en la aplicación, en el botón **Google Drive**. También puede fijarlo en `window.SALUD_GOOGLE_CLIENT_ID`; así no hay que escribirlo en cada dispositivo.

Cómo funciona la sincronización:
- Cada sincronización descarga los datos, combina, y vuelve a subir.
- En cada elemento gana la versión más reciente, y los borrados se respetan.
- Los cambios se suben solos mientras la sesión de Google está activa (una hora). Después, toque «Sincronizar ahora».
