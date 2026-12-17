# Normas nuevas: cómo agregar una norma

Este módulo sirve para incorporar cualquier norma (ley, código, reglamento, resolución, acuerdo, decreto, norma técnica u ordenanza) **sin escribir código**.
Al publicarla, la norma aparece automáticamente en:

- el buscador;
- el lector, con un enlace por artículo (`#/doc/<id>/art-N`);
- la opción de compartir;
- el conector MCP de Claude: `listar_normas`, `buscar_normativa`, `leer_articulos` y `temas_relacionados`, con la misma «Cita con enlace».

Cada norma se guarda en `data/normas/<id>.json` y queda registrada en `data/normas/indice.json`. La app y el conector leen solo el repositorio, así que **lo que no esté aquí no existe para Claude**.

## Paso a paso (desde la app)

1. Abre **Biblioteca → Normas nuevas** (o el menú lateral **Normas nuevas**) y pulsa **Agregar norma**.
2. **Fuente.** Elige una de estas opciones y pulsa **Analizar**:
   - sube un **PDF**, **DOCX** o **TXT**: si el PDF es escaneado, se aplica el OCR automáticamente en el dispositivo;
   - o **pega el texto**.
3. **Revisión.** La app separa:
   - preámbulo/considerandos;
   - libros, títulos, capítulos y secciones;
   - artículos;
   - disposiciones generales, transitorias, derogatorias y finales;
   - notas de reforma.

   Revisa los **avisos**: números repetidos, saltos de numeración, artículos «innumerados», textos demasiado cortos o largos. En cada artículo puedes:
   - cambiar el número o el título;
   - **Editar texto**;
   - **Dividir aquí**: pon el cursor donde empieza el artículo que quedó pegado;
   - **Unir ↓**: para un corte mal hecho;
   - **✕**: eliminar.

   Los innumerados quedan como `Art. 5 innumerado 1`. Los bis, decimales y con letra se conservan (por ejemplo, `Art. 5.1` o `Art. 233 A`). En normas sin epígrafes, como el Código Civil, no se inventan títulos. Las citas partidas al final de una línea («…según el / Art. 386.») no se cortan como artículos nuevos.
4. **Metadatos.** Completa estos campos:
   - sigla;
   - título;
   - tipo;
   - emisor;
   - Registro Oficial;
   - fecha de la última reforma;
   - sigla propia: el reglamento de una ley lleva una sigla distinta de la ley (por ejemplo, `RGLOSNCP` y `LOSNCP`), o la app no deja publicarlo;
   - estado (vigente o derogada);
   - enlace a la fuente.
5. Pulsa **Publicar norma**.
   - Con sesión de administrador y el repositorio de GitHub conectado (Accesos → Conectar GitHub), la norma se sube al repositorio en un solo commit. Queda visible para todos de inmediato, y en Claude en unos minutos.
   - Sin conexión al repositorio se descarga un archivo `.json`. Súbelo con `node scripts/normas_cli.js publicar archivo.json` y haz un commit.

## Versión nueva de una norma

En **Normas nuevas** (o en la caja de la norma, dentro del lector), pulsa **Versión nueva** y carga el texto actualizado. Al publicar:

- la versión anterior se guarda en `data/normas/historico/<id>/`;
- el lector muestra qué artículos se **agregaron, modificaron o eliminaron**, con enlaces a cada uno;
- las versiones históricas se pueden abrir desde la misma caja.

Las normas marcadas como **derogadas** siguen consultables, pero el conector las etiqueta «NORMA DEROGADA» y las baja en los resultados.

## Migración de normas importadas solo en un dispositivo

Las normas importadas antes con «Importar → Otro» viven únicamente en el navegador donde se importaron, y por eso el conector de Claude no las veía. En **Normas nuevas** aparece un aviso con esas normas. Pulsa **Incorporar** en cada una, revisa los avisos y publícala.

## Línea de comandos (alternativa)

```
node scripts/normas_cli.js analizar norma.pdf          # muestra cortes y avisos
node scripts/normas_cli.js agregar norma.pdf --sigla RLPRUEBA --titulo "Reglamento General a la Ley de Prueba" \
     --tipo reglamento --emisor "Presidencia" --ro "R.O. …" --fecha 2024-01-01 --estado vigente --fuente https://…
git add data/normas && git commit -m "Norma: RLPRUEBA" && git push
```

## Pruebas

```
node --test pruebas/*.test.mjs
```

Las pruebas comprueban:

- la ingesta de `pruebas/norma-ejemplo.txt` (también como DOCX);
- las versiones;
- que el MCP devuelve la norma nueva;
- que las normas existentes no cambian.
