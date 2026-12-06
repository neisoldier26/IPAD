/* Exportación de fragmentos de normativa a PDF (texto real) y a imagen PNG. */
(function () {
  'use strict';

  const AZUL = [14, 37, 69], ORO = [201, 151, 63], GRIS = [88, 97, 116], TEXTO = [27, 34, 48];

  function hoyLargo() {
    return new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  // Las fuentes estándar de PDF usan WinAnsi: se reemplazan signos fuera de ese juego.
  function seguro(s) {
    return String(s || '')
      .replace(/[‘’‚]/g, "'").replace(/[“”„]/g, '"')
      .replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/ /g, ' ')
      .replace(/[•●]/g, '-').replace(/[^\x09\x0A\x0D\x20-\x7E¡-ÿ]/g, '');
  }

  function nombreArchivo(frags, ext) {
    const f = frags[0];
    const base = frags.length === 1 ? `${f.sigla} ${f.num}` : `${f.sigla} ${frags.length} fragmentos`;
    return base.replace(/[^\wáéíóúñÁÉÍÓÚÑ.\- ]+/g, '').replace(/\s+/g, '_') + '.' + ext;
  }

  /** PDF A4 con encabezado institucional, cada fragmento y pie con la fuente. */
  function pdf(frags) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 18, ancho = W - 2 * M, ALTO = 297, limite = ALTO - 22;
    let y = 0;

    const cabecera = () => {
      doc.setFillColor(...AZUL); doc.rect(0, 0, W, 24, 'F');
      doc.setFillColor(...ORO); doc.rect(0, 24, W, 1.2, 'F');
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
      doc.text(seguro('Extracto de normativa · ' + materiaDe(frags)), M, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.setTextColor(200, 212, 230);
      doc.text(seguro('República del Ecuador · Exportado el ' + hoyLargo()), M, 17.5);
      y = 34;
    };
    const salto = (alto) => { if (y + alto > limite) { doc.addPage(); cabecera(); } };

    cabecera();
    frags.forEach((f, idx) => {
      if (idx > 0) { salto(14); doc.setDrawColor(226, 221, 211); doc.line(M, y, W - M, y); y += 8; }
      salto(24);
      doc.setTextColor(...ORO); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
      doc.text(seguro(f.docTitulo.toUpperCase()), M, y, { maxWidth: ancho }); y += 6;
      doc.setTextColor(...TEXTO); doc.setFont('times', 'bold'); doc.setFontSize(14);
      const titulo = doc.splitTextToSize(seguro(f.num + (f.titulo ? ' - ' + f.titulo : '')), ancho);
      salto(titulo.length * 6.2); doc.text(titulo, M, y); y += titulo.length * 6.2 + 1.5;
      if (f.grupo) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
        const g = doc.splitTextToSize(seguro(f.grupo), ancho); doc.text(g, M, y); y += g.length * 4 + 2;
      }
      doc.setFont('times', 'normal'); doc.setFontSize(11.5); doc.setTextColor(...TEXTO);
      for (const par of seguro(f.texto).split('\n')) {
        const ls = doc.splitTextToSize(par, ancho);
        for (const l of ls) { salto(5.6); doc.text(l, M, y); y += 5.6; }
        y += 2;
      }
      if (f.nota) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
        const n = doc.splitTextToSize(seguro(f.nota), ancho); salto(n.length * 4 + 2); doc.text(n, M, y); y += n.length * 4 + 2;
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
      const fu = doc.splitTextToSize(seguro('Fuente: ' + f.fuente), ancho); salto(fu.length * 4 + 2); doc.text(fu, M, y); y += fu.length * 4 + 2;
    });
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GRIS);
      doc.text(seguro('Normativa CP · by Hernando Mendoza · Verifique siempre el texto en la fuente oficial.'), M, ALTO - 10);
      doc.text(`${i} / ${total}`, W - M, ALTO - 10, { align: 'right' });
    }
    return { blob: doc.output('blob'), nombre: nombreArchivo(frags, 'pdf') };
  }

  function materiaDe(frags) {
    const m = [...new Set(frags.map(f => f.materia || 'Contratación Pública'))];
    return m.length === 1 ? m[0] : 'República del Ecuador';
  }

  function envolver(ctx, texto, ancho) {
    const lineas = [];
    for (const par of String(texto).split('\n')) {
      const palabras = par.split(/\s+/).filter(Boolean);
      let l = '';
      for (let p of palabras) {
        // Palabras más anchas que la línea (enlaces largos): se cortan por caracteres.
        while (ctx.measureText(p).width > ancho && p.length > 1) {
          if (l) { lineas.push(l); l = ''; }
          let n = p.length;
          while (n > 1 && ctx.measureText(p.slice(0, n)).width > ancho) n--;
          lineas.push(p.slice(0, n)); p = p.slice(n);
        }
        const prueba = l ? l + ' ' + p : p;
        if (ctx.measureText(prueba).width > ancho && l) { lineas.push(l); l = p; }
        else l = prueba;
      }
      lineas.push(l);
      lineas.push(null); // separación de párrafo
    }
    lineas.pop();
    return lineas;
  }

  /** Imagen PNG tipo tarjeta, lista para compartir por WhatsApp o pegar en un informe. */
  async function imagen(frags) {
    const ESC = 2, W = 1080, M = 64, ancho = W - 2 * M;
    const serif = '"New York", Georgia, "Times New Roman", serif';
    const sans = '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';
    const medir = document.createElement('canvas').getContext('2d');
    const bloques = frags.map(f => {
      medir.font = `600 34px ${serif}`;
      const tit = envolver(medir, f.num + (f.titulo ? ' — ' + f.titulo : ''), ancho);
      medir.font = `400 29px ${serif}`;
      const cuerpo = envolver(medir, f.texto, ancho);
      medir.font = `400 21px ${sans}`;
      const fuente = envolver(medir, 'Fuente: ' + f.fuente, ancho);
      const nota = f.nota ? envolver(medir, f.nota, ancho) : [];
      const alto = 34 + tit.length * 44 + (f.grupo ? 34 : 0) + 18 + cuerpo.reduce((a, l) => a + (l === null ? 16 : 44), 0) + 20 + nota.length * 30 + fuente.length * 30 + 30;
      return { f, tit, cuerpo, fuente, nota, alto };
    });
    const altoTotal = 150 + bloques.reduce((a, b) => a + b.alto, 0) + (bloques.length - 1) * 30 + 70;
    if (altoTotal > 14000) throw new Error('El texto es demasiado largo para una imagen. Exporta en PDF o selecciona menos artículos.');

    const c = document.createElement('canvas');
    c.width = W * ESC; c.height = altoTotal * ESC;
    const ctx = c.getContext('2d');
    ctx.scale(ESC, ESC);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, altoTotal);
    ctx.fillStyle = '#0e2545'; ctx.fillRect(0, 0, W, 118);
    ctx.fillStyle = '#c9973f'; ctx.fillRect(0, 118, W, 5);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff'; ctx.font = `700 30px ${sans}`;
    ctx.fillText('Extracto de normativa · ' + materiaDe(frags), M, 56);
    ctx.fillStyle = '#c8d4e6'; ctx.font = `400 21px ${sans}`;
    ctx.fillText('República del Ecuador · ' + hoyLargo(), M, 92);

    let y = 150;
    bloques.forEach((b, i) => {
      if (i > 0) { ctx.fillStyle = '#e2ddd3'; ctx.fillRect(M, y, ancho, 2); y += 30; }
      ctx.fillStyle = '#c9973f'; ctx.font = `700 20px ${sans}`;
      ctx.fillText(b.f.docTitulo.toUpperCase().slice(0, 80), M, y + 20); y += 34;
      ctx.fillStyle = '#1b2230'; ctx.font = `600 34px ${serif}`;
      for (const l of b.tit) { y += 44; ctx.fillText(l, M, y - 8); }
      if (b.f.grupo) { ctx.fillStyle = '#586174'; ctx.font = `400 20px ${sans}`; y += 34; ctx.fillText(b.f.grupo.slice(0, 95), M, y - 8); }
      y += 18;
      ctx.fillStyle = '#1b2230'; ctx.font = `400 29px ${serif}`;
      for (const l of b.cuerpo) { if (l === null) { y += 16; continue; } y += 44; ctx.fillText(l, M, y - 10); }
      y += 20;
      ctx.fillStyle = '#586174'; ctx.font = `italic 400 21px ${sans}`;
      for (const l of b.nota) { y += 30; ctx.fillText(l, M, y - 6); }
      ctx.font = `400 21px ${sans}`;
      for (const l of b.fuente) { y += 30; ctx.fillText(l, M, y - 6); }
      y += 30;
    });
    ctx.fillStyle = '#f4f2ee'; ctx.fillRect(0, altoTotal - 56, W, 56);
    ctx.fillStyle = '#586174'; ctx.font = `400 19px ${sans}`;
    ctx.fillText('Normativa CP · by Hernando Mendoza · Verifique siempre el texto en la fuente oficial.', M, altoTotal - 22);

    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return { blob, nombre: nombreArchivo(frags, 'png') };
  }

  /** En iPad abre la hoja de compartir (Guardar en Fotos/Archivos, WhatsApp, Mail…). */
  async function compartir({ blob, nombre }) {
    const archivo = new File([blob], nombre, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo], title: nombre }); return 'compartido'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'descargado';
  }

  window.Exportar = { pdf, imagen, compartir };
})();
