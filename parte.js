/* Lectura y cumplimentación de la Orden de Servicio del Parque Móvil (PDF). */
const Parte = (() => {
  const norm = s => s.replace(/\s+/g, ' ').trim();
  async function leer(pdfjsLib, bytes) {
    const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const items = (await page.getTextContent()).items.filter(i => i.str && i.str.trim())
      .map(i => ({ s: norm(i.str), x: i.transform[4], y: i.transform[5] }));
    const find = re => items.find(i => re.test(i.s));
    const right = (lab, x0 = 0) => lab && items.filter(i => Math.abs(i.y - lab.y) < 3 && i.x > lab.x + 20 && i.x > x0).sort((a, b) => a.x - b.x)[0];
    const below = lab => lab && items.filter(i => Math.abs(i.x - lab.x) < 4 && i.y < lab.y - 5 && i.y > lab.y - 35).sort((a, b) => b.y - a.y)[0];
    const t = i => i ? i.s : '';
    const titulo = find(/ORDEN DE SERVICIO/i);
    const A = {
      ini: find(/^D[ií]a \/ Hora inicio real/i), fin: find(/^D[ií]a \/ Hora fin real/i),
      kmIni: find(/^Kms al inicio/i), kmFin: find(/^Kms al final/i),
      obs: find(/^Itinerario y observaciones/i), firma: find(/^Firma del conductor/i)
    };
    const faltan = Object.keys(A).filter(k => !A[k]);
    const conductor = find(/^Conductor:?$/i);
    const info = {
      orden: (t(titulo).match(/N[ºo°]\s*(\S+)/) || [])[1] || '',
      conductor: t(right(conductor, 0)),
      matricula: t(below(find(/^Matr[ií]cula$/i))), marca: t(below(find(/^Marca$/i))), modelo: t(below(find(/^Modelo$/i))),
      inicio: t(right(find(/^D[ií]a \/ Hora inicio$/i))), finPrevisto: t(right(find(/^D[ií]a \/ Hora fin previsto/i))),
      descripcion: items.filter(i => { const d = find(/^Descripci[oó]n \/ itinerario/i), o = find(/^Observaciones del parque/i); return d && o && i.y < d.y - 3 && i.y > o.y + 3; }).map(i => i.s).join(' ')
    };
    const anc = {};
    for (const k in A) if (A[k]) anc[k] = { x: A[k].x, y: A[k].y };
    return { info, anclas: anc, faltan, alto: vp.height, ancho: vp.width };
  }

  function partirLineas(font, size, texto, anchos) {
    const out = [];
    const parrafos = String(texto || '').split(/\r?\n/);
    let li = 0;
    for (const par of parrafos) {
      let linea = '';
      for (const w of par.split(/\s+/).filter(Boolean)) {
        const max = anchos(li);
        const prueba = linea ? linea + ' ' + w : w;
        if (font.widthOfTextAtSize(prueba, size) <= max || !linea) linea = prueba;
        else { out.push(linea); li++; linea = w; }
      }
      out.push(linea); li++;
    }
    return out;
  }

  async function rellenar(PDFLib, bytes, lectura, d) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const pdf = await PDFDocument.load(bytes.slice(0));
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const p1 = pdf.getPage(0);
    const azul = rgb(0.05, 0.15, 0.45);
    const a = lectura.anclas;
    const txt = (s, x, y, size = 10) => s && p1.drawText(String(s), { x, y, size, font, color: azul });
    // Posiciones relativas a las etiquetas (si una etiqueta no aparece, se usa la posición de la orden modelo)
    const ini = a.ini || { x: 50, y: 216.7 }, fin = a.fin || { x: 50, y: 197.7 };
    const kmI = a.kmIni || { x: 343, y: 215.7 }, kmF = a.kmFin || { x: 343, y: 196.7 };
    const obs = a.obs || { x: 50, y: 177.7 }, firma = a.firma || { x: 334, y: 62.6 };
    txt(d.inicioReal, ini.x + 124, ini.y);
    txt(d.finReal, fin.x + 124, fin.y);
    txt(d.kmInicio, kmI.x + 80, kmI.y);
    txt(d.kmFinal, kmF.x + 80, kmF.y);
    const size = 8.5, lh = 10;
    const x1 = obs.x + font.widthOfTextAtSize('Itinerario y observaciones del servicio:', 10) * 0.82 + 8;
    const anchoPag = lectura.ancho || 595;
    const lineas = partirLineas(font, size, d.observaciones, i => i === 0 ? anchoPag - 50 - x1 : anchoPag - 52 - obs.x);
    const caben = 3;
    lineas.slice(0, caben).forEach((l, i) => txt(l, i === 0 ? x1 : obs.x + 2, obs.y - i * lh, size));
    let extra = lineas.slice(caben);
    if (extra.length) {
      txt('(continúa en la página siguiente)', anchoPag - 52 - font.widthOfTextAtSize('(continúa en la página siguiente)', 7), obs.y - caben * lh + 1, 7);
      let pg = pdf.getPageCount() > 1 ? pdf.getPage(1) : pdf.addPage([anchoPag, lectura.alto || 760]);
      let y = (lectura.alto || 760) - 140;
      pg.drawText('Itinerario y observaciones del servicio (continuación)', { x: 50, y, size: 10, font, color: azul });
      y -= 16;
      for (const l of partirLineas(font, 10, extra.join(' '), () => anchoPag - 100)) {
        if (y < 50) { pg = pdf.addPage([anchoPag, lectura.alto || 760]); y = (lectura.alto || 760) - 60; }
        pg.drawText(l, { x: 50, y, size: 10, font, color: azul }); y -= 13;
      }
    }
    if (d.firmaPng) {
      const img = await pdf.embedPng(d.firmaPng);
      const w = 110, h = Math.min(40, w * img.height / img.width);
      p1.drawImage(img, { x: firma.x + 118, y: firma.y - 8, width: w, height: h });
    }
    for (const t of d.tickets || []) {
      if (t.tipo === 'pdf') {
        const src = await PDFDocument.load(t.bytes.slice(0), { ignoreEncryption: true });
        (await pdf.copyPages(src, src.getPageIndices())).forEach(p => pdf.addPage(p));
        continue;
      }
      const img = t.tipo === 'png' ? await pdf.embedPng(t.bytes) : await pdf.embedJpg(t.bytes);
      const W = anchoPag, H = lectura.alto || 760, m = 36;
      const pg = pdf.addPage([W, H]);
      const esc = Math.min((W - 2 * m) / img.width, (H - 2 * m - 24) / img.height, 1.5);
      pg.drawText(t.titulo || 'Justificante de gasto', { x: m, y: H - m - 10, size: 11, font, color: azul });
      pg.drawImage(img, { x: (W - img.width * esc) / 2, y: H - m - 24 - img.height * esc, width: img.width * esc, height: img.height * esc });
    }
    return await pdf.save();
  }
  return { leer, rellenar };
})();
if (typeof module !== 'undefined') module.exports = Parte;
