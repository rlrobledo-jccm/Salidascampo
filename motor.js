/* Motor de relleno de la plantilla de comisión de servicio (sin dependencias salvo JSZip). */
const Motor = (() => {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tRun = v => String(v ?? '').split(/\r?\n/).map(l => `<w:t xml:space="preserve">${esc(l)}</w:t>`).join('<w:br/>');
  const T_RE = /<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:t\/>/g;
  const fld = type => new RegExp(`<w:fldChar\\b[^>]*w:fldCharType="${type}"[^>]*?(?:/>|>[\\s\\S]*?</w:fldChar>)`);
  const textOf = x => (x.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('');

  function mergeFields(xml, data, faltan) {
    let out = '', pos = 0;
    const B = /<w:fldChar\b[^>]*w:fldCharType="begin"/g;
    for (;;) {
      B.lastIndex = pos;
      const m = B.exec(xml);
      if (!m) break;
      const b = xml.lastIndexOf('<w:r', m.index) >= 0 ? m.index : m.index;
      const endRe = /<w:fldChar\b[^>]*w:fldCharType="end"[^>]*?(?:\/>|>[\s\S]*?<\/w:fldChar>)/g;
      endRe.lastIndex = b;
      const em = endRe.exec(xml);
      if (!em) break;
      const e = em.index + em[0].length;
      let seg = xml.slice(b, e);
      const instr = (seg.match(/<w:instrText[^>]*>[^<]*<\/w:instrText>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('');
      const nm = instr.match(/MERGEFIELD\s+"?([^"\s\\]+)/);
      if (!nm) { out += xml.slice(pos, e); pos = e; continue; }
      const key = nm[1];
      if (!(key in data)) faltan.add(key);
      const val = tRun(data[key]);
      seg = seg.replace(/<w:instrText[^>]*>[^<]*<\/w:instrText>/g, '').replace(T_RE, '').replace(fld('begin'), '');
      if (fld('separate').test(seg)) seg = seg.replace(fld('separate'), val).replace(fld('end'), '');
      else seg = seg.replace(fld('end'), val);
      out += xml.slice(pos, b) + seg;
      pos = e;
    }
    return out + xml.slice(pos);
  }

  function checkboxes(xml, marcados) {
    let i = 0;
    return xml.replace(/<w:sdt>(?:(?!<\/w:sdt>)[\s\S])*?<w14:checkbox>[\s\S]*?<\/w:sdt>/g, sdt => {
      if (i >= marcados.length) return sdt;
      const on = marcados[i++];
      return sdt.replace(/<w14:checked w14:val="[01]"\/>/, `<w14:checked w14:val="${on ? 1 : 0}"/>`)
        .replace(/(<w:sdtContent>[\s\S]*?<w:t(?:\s[^>]*)?>)[^<]*(<\/w:t>)/, `$1${on ? '☒' : '☐'}$2`);
    });
  }

  function setParaText(p, text) {
    let first = true;
    return p.replace(T_RE, () => first ? (first = false, `<w:t xml:space="preserve">${esc(text)}</w:t>`) : '');
  }

  function fixHeader(xml, dir) {
    // El texto con código postal es la dirección (en la plantilla original va pegado a una "O" sobrante).
    return xml.replace(/<w:t(?:\s[^>]*)?>([^<]*\d{5}[^<]*)<\/w:t>/g, () => `<w:br/><w:t xml:space="preserve">${esc(dir.cabecera)}</w:t>`);
  }
  function fixFooter(xml, dir) {
    return xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, p => {
      const t = textOf(p).trim();
      if (/^(C\/|Calle|Avda|Av\.|Avenida|Plaza|Pza|Paseo|Ctra)/i.test(t)) return setParaText(p, dir.pie1);
      if (/^\d{5}/.test(t)) return setParaText(p, dir.pie2);
      return p;
    });
  }

  function tipoVehiculo(xml, tipo) {
    const i = xml.indexOf('VEHÍCULO SOLICITADO');
    if (i < 0) return xml;
    const a = xml.indexOf('<w:drawing>', i), b = xml.indexOf('</w:drawing>', a);
    if (a < 0 || b < 0 || a - i > 4000) return xml;
    return xml.slice(0, a) + tRun(tipo) + xml.slice(b + '</w:drawing>'.length);
  }

  function partir(xml, parte) {
    if (parte === 'ALL') return xml;
    const bs = xml.indexOf('<w:body>') + '<w:body>'.length;
    const s = xml.indexOf('<w:sectPr');
    const fin = xml.lastIndexOf('<w:sectPr');
    if (s < 0 || s === fin) return xml; // una sola sección
    const pEnd = xml.indexOf('</w:p>', s) + '</w:p>'.length;
    if (parte === 'PM') return xml.slice(0, bs) + xml.slice(pEnd);
    const sect1 = xml.slice(s, xml.indexOf('</w:sectPr>', s) + '</w:sectPr>'.length);
    const pag1 = xml.slice(bs, pEnd).replace(sect1, '');
    const bodyEnd = xml.indexOf('</w:body>');
    return xml.slice(0, bs) + pag1 + sect1 + xml.slice(bodyEnd);
  }

  async function generar(JSZip, plantilla, data, opt) {
    const zip = await JSZip.loadAsync(plantilla);
    const ct = await zip.file('[Content_Types].xml').async('string');
    zip.file('[Content_Types].xml', ct.replace('wordprocessingml.template.main+xml', 'wordprocessingml.document.main+xml'));
    const st = zip.file('word/settings.xml');
    if (st) zip.file('word/settings.xml', (await st.async('string')).replace(/<w:attachedTemplate[^>]*\/>/g, '').replace(/<w:mailMerge>[\s\S]*?<\/w:mailMerge>/g, ''));
    const faltan = new Set();
    let doc = await zip.file('word/document.xml').async('string');
    doc = mergeFields(doc, data, faltan);
    doc = checkboxes(doc, [opt.desde !== 'residencia', opt.desde === 'residencia']);
    if (opt.tipoVehiculo) doc = tipoVehiculo(doc, opt.tipoVehiculo);
    doc = partir(doc, opt.parte || 'ALL');
    zip.file('word/document.xml', doc);
    for (const f of Object.keys(zip.files)) {
      if (/^word\/header\d*\.xml$/.test(f)) zip.file(f, fixHeader(await zip.file(f).async('string'), opt.dir));
      if (/^word\/footer\d*\.xml$/.test(f)) zip.file(f, fixFooter(await zip.file(f).async('string'), opt.dir));
    }
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return { bytes, faltan: [...faltan] };
  }

  async function campos(JSZip, plantilla) {
    const zip = await JSZip.loadAsync(plantilla);
    const doc = await zip.file('word/document.xml').async('string');
    return [...new Set((doc.match(/MERGEFIELD\s+"?[^"\s<\\]+/g) || []).map(s => s.replace(/MERGEFIELD\s+"?/, '')))];
  }

  return { generar, campos };
})();
if (typeof module !== 'undefined') module.exports = Motor;
