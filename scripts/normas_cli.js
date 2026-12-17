#!/usr/bin/env node
// Herramienta de línea de comandos del módulo «Normas nuevas» (usa el mismo núcleo que la app).
//
//   node scripts/normas_cli.js analizar <archivo.txt|.docx|.pdf>
//   node scripts/normas_cli.js agregar  <archivo> --sigla RLPRUEBA --titulo "Reglamento…" --tipo reglamento \
//        [--emisor "…"] [--ro "…"] [--fecha 2024-03-05] [--estado vigente|derogada] [--fuente https://…]
//   node scripts/normas_cli.js publicar <norma-xxx.json descargado desde la app>
//
// «agregar» y «publicar» escriben en data/normas/ (la versión anterior pasa a data/normas/historico/).
// Después: git add data/normas && git commit && git push.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

global.window = global.window || {};
require('../js/importador.js');
const NN = require('../js/normas-nucleo.js')(global.window.Importador);
const RAIZ = path.resolve(__dirname, '..');

async function paginasDe(archivo) {
  const ext = path.extname(archivo).toLowerCase();
  const buf = fs.readFileSync(archivo);
  if (ext === '.docx') return NN.lineasDeTexto(await NN.textoDeDOCX(buf));
  if (ext === '.pdf') {
    const txt = execFileSync('pdftotext', ['-enc', 'UTF-8', archivo, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    return txt.split('\f').map(p => p.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)).filter(p => p.length);
  }
  return NN.lineasDeTexto(buf.toString('utf8'));
}

function opciones(args) {
  const o = {};
  for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) o[args[i].slice(2)] = args[++i];
  return o;
}

function leerJSON(ruta, defecto) { try { return JSON.parse(fs.readFileSync(path.join(RAIZ, ruta), 'utf8')); } catch { return defecto; } }
function escribir(archivos) {
  for (const a of archivos) {
    if (!NN.rutaPermitida(a.ruta)) throw new Error('Ruta no permitida: ' + a.ruta);
    const destino = path.join(RAIZ, a.ruta);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, a.contenido);
    console.log('  escrito', a.ruta);
  }
}

function resumen(r) {
  const c = f => r.articulos.filter(a => f(a.num)).length;
  console.log(`${c(n => n.startsWith('Art.'))} artículos, ${c(n => /^D[GTDRF] /.test(n))} disposiciones, ${c(n => n.startsWith('Pág.'))} páginas, preámbulo: ${c(n => n === 'Preámbulo') ? 'sí' : 'no'}`);
  for (const v of r.avisos) console.log('  ▲', v.texto);
}

(async () => {
  const [cmd, archivo, ...resto] = process.argv.slice(2);
  if (!cmd || !archivo) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 10).join('\n')); process.exit(1); }
  if (cmd === 'analizar') {
    const r = NN.analizar(await paginasDe(archivo));
    resumen(r);
    for (const a of r.articulos) console.log(`${a.num.padEnd(24)} ${a.titulo.slice(0, 50).padEnd(50)} ${a.grupo.slice(0, 40)}`);
    return;
  }
  if (cmd === 'agregar') {
    const o = opciones(resto);
    const meta = { sigla: o.sigla || '', titulo: o.titulo || '', tipo: o.tipo || 'otro', emisor: o.emisor || '', registroOficial: o.ro || '', ultimaReforma: o.fecha || '', estado: o.estado || 'vigente', fuente: o.fuente || '' };
    const paginas = await paginasDe(archivo);
    if (!meta.ultimaReforma) meta.ultimaReforma = global.window.Importador.detectarReforma(paginas).fecha || '';
    const errores = NN.validarMeta(meta);
    if (errores.length) { console.error(errores.join('\n')); process.exit(1); }
    const r = NN.analizar(paginas, { porPaginas: o.paginas === 'si' });
    resumen(r);
    const indice = leerJSON('data/normas/indice.json', { normas: [] });
    const previa = indice.normas.find(n => n.id === NN.idNorma(meta.sigla));
    const anterior = previa ? leerJSON(previa.archivo, null) : null;
    const pq = NN.paquete(meta, r.articulos, indice, anterior);
    escribir(pq.archivos);
    if (pq.cambios) console.log(`Cambios: ${pq.cambios.modificados.length} modificados, ${pq.cambios.agregados.length} nuevos, ${pq.cambios.eliminados.length} eliminados`);
    console.log(`Listo: ${pq.id}. Enlace de un artículo: #/doc/${pq.id}/art-1`);
    return;
  }
  if (cmd === 'publicar') {
    const p = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    escribir(p.paquete || p.archivos || []);
    return;
  }
  console.error('Comando desconocido: ' + cmd);
  process.exit(1);
})().catch(e => { console.error(e.message || e); process.exit(1); });
