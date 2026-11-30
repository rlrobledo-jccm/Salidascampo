'use strict';
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DEF = {nombre:'',nif:'',cargo:'',telefono:'',movil:'',email:'',emailPM:'',
  dirCab:'C/ Quintanar de la Orden s/n - 45071 Toledo',dirPie1:'C/Quintanar de la Orden, s/n',dirPie2:'45071 - Toledo',
  tipos:'Todocaminos, Turismo, Furgoneta, Pick-up'};
const ESTADOS = {prevista:'Prevista',pendiente:'¿Se hizo?',realizada:'Realizada',no_realizada:'No realizada',anulada:'Anulada'};
let S = {perfil:{...DEF}, plantilla:null, visitas:[], firma:null};
let filtro = 'todas', abierta = null, actual = null;
try { actual = sessionStorage.getItem('seg'); } catch {}

/* ---------- almacenamiento en el dispositivo (IndexedDB) ---------- */
const IDB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('salidas-campo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => {
    const tx = db.transaction('kv', mode), st = tx.objectStore('kv'); const r = fn(st);
    tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); };
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)),
    del: k => run('readwrite', s => s.delete(k)), keys: () => run('readonly', s => s.getAllKeys()) };
})();
async function guardar(k, v){
  try { await IDB.set(k, v); return true; }
  catch (e) { toast(e && e.name === 'QuotaExceededError' ? 'No queda espacio en el dispositivo.' : 'No se pudo guardar en este dispositivo.'); return false; }
}
const guardarVisitas = () => guardar('visitas', S.visitas);
async function cargar(){
  try {
    const [p, t, v, f] = await Promise.all(['perfil','plantilla','visitas','firma'].map(k => IDB.get(k)));
    S.perfil = {...DEF, ...(p || {})}; S.plantilla = t || null; S.visitas = v || []; S.firma = f || null;
  } catch { aviso('Este navegador no permite guardar datos (¿modo privado?). La app funcionará, pero no recordará nada.'); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

/* ---------- utilidades ---------- */
const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
const ahoraLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
const fES = iso => iso ? iso.split('-').reverse().join('/') : '';
const fDT = dt => dt ? fES(dt.slice(0,10)) + ' ' + dt.slice(11,16) : '';
const fCorta = iso => iso ? new Date(iso + 'T12:00').toLocaleDateString('es-ES', {weekday:'short', day:'numeric', month:'short', year:'numeric'}) : '';
function horas(a, b){
  if (!a || !b) return '';
  const [h1,m1] = a.split(':').map(Number), [h2,m2] = b.split(':').map(Number);
  let min = (h2*60+m2) - (h1*60+m1); if (min < 0) min += 1440;
  return String(Math.round(min/60*100)/100).replace('.', ',');
}
const tipos = () => S.perfil.tipos.split(',').map(s => s.trim()).filter(Boolean);
const estado = v => (v.estado && v.estado !== 'prevista') ? v.estado : (v.fecha < hoyISO() ? 'pendiente' : 'prevista');
function toast(t){ const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', 3600); }
function aviso(t){ const d = document.createElement('div'); d.className = 'aviso'; d.textContent = t; $('#avisos').append(d); }
const nuevoId = () => 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const bytesDe = f => f.arrayBuffer().then(b => new Uint8Array(b));
function b64(u8){ let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function deB64(s){ const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function descargar(blob, nombre){
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
async function compartir(blob, nombre, titulo, texto){
  const file = new File([blob], nombre, {type: blob.type});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file], title: titulo, text: texto}); return 'ok'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
  }
  descargar(blob, nombre); return 'descargado';
}
let pdfjsListo = false;
function pdfjs(){
  if (!pdfjsListo && window.pdfjsLib) { pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/vendor/pdf.worker.min.js'; pdfjsListo = true; }
  return window.pdfjsLib;
}

/* ---------- vistas ---------- */
const VISTAS = ['nueva','registro','seguimiento','ajustes'];
function ruta(){
  let v = location.hash.slice(1);
  if (!VISTAS.includes(v)) v = S.visitas.length ? 'registro' : 'nueva';
  if (v === 'seguimiento' && !S.visitas.find(x => x.id === actual)) v = 'registro';
  for (const s of VISTAS) $('#v-' + s).hidden = s !== v;
  document.querySelectorAll('nav a').forEach(a => { if (a.dataset.v === v || (v === 'seguimiento' && a.dataset.v === 'registro')) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  if (v === 'registro') pintarRegistro();
  if (v === 'seguimiento') pintarSeguimiento();
  window.scrollTo(0,0);
}
function pintarAvisos(){
  $('#avisos').textContent = '';
  if (!S.perfil.nombre || !S.perfil.nif) aviso('Antes de la primera solicitud, rellena tus datos en Ajustes.');
  if (!S.plantilla) aviso('Carga la plantilla Word de la comisión de servicio en Ajustes.');
}

/* ---------- formulario de visita ---------- */
const fv = $('#fv');
function pintarTipos(sel){ $('#f-tipo').innerHTML = tipos().map(t => `<option${t === sel ? ' selected' : ''}>${esc(t)}</option>`).join(''); }
function actualizarForm(){
  $('#dur').textContent = (horas(fv.salida.value, fv.llegada.value) || '–') + ' horas';
  $('#tipoBox').hidden = fv.vehiculo.value === 'no';
}
function pintarItins(){
  $('#itins').innerHTML = [...new Set(S.visitas.map(v => v.itinerario))].slice(-40).map(i => `<option value="${esc(i)}">`).join('');
}
function limpiarForm(){
  fv.reset(); fv.id.value = ''; fv.fecha.value = hoyISO();
  $('#tNueva').textContent = 'Nueva visita'; $('#bGuardar').textContent = 'Guardar visita'; $('#editActs').hidden = true;
  pintarTipos(tipos()[0]); pintarItins(); actualizarForm();
}
function rellenarForm(v, copia){
  fv.id.value = copia ? '' : v.id;
  fv.fecha.value = copia ? hoyISO() : v.fecha;
  for (const k of ['salida','llegada','itinerario','motivo','personas']) fv[k].value = v[k] ?? '';
  fv.vehiculo.value = v.vehiculo || 'no'; fv.desde.value = v.desde || 'centro';
  pintarTipos(v.tipo || tipos()[0]);
  $('#tNueva').textContent = copia ? 'Nueva visita (copia)' : 'Editar visita';
  $('#bGuardar').textContent = copia ? 'Guardar visita' : 'Guardar cambios';
  $('#editActs').hidden = false; actualizarForm();
  location.hash = 'nueva';
}
fv.addEventListener('input', actualizarForm);
$('#bCancelEd').addEventListener('click', limpiarForm);
fv.addEventListener('submit', async e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(fv));
  const falta = [['fecha','la fecha'],['salida','la hora de salida'],['llegada','la hora de regreso'],['itinerario','el itinerario'],['motivo','el motivo']].filter(([k]) => !String(f[k]||'').trim());
  if (falta.length) { $('#fmsg').textContent = 'Falta ' + falta.map(x => x[1]).join(', ') + '.'; fv[falta[0][0]].focus(); return; }
  $('#fmsg').textContent = '';
  const prev = S.visitas.find(v => v.id === f.id);
  const v = {...(prev || {estado:'prevista', creada:new Date().toISOString()}), id: f.id || nuevoId(), fecha: f.fecha, salida: f.salida, llegada: f.llegada,
    itinerario: f.itinerario.trim(), motivo: f.motivo.trim(), personas: Math.max(1, +f.personas || 1),
    vehiculo: f.vehiculo, tipo: f.vehiculo === 'no' ? '' : f.tipo, desde: f.desde};
  if (prev) Object.assign(prev, v); else S.visitas.push(v);
  if (!await guardarVisitas()) return;
  abierta = null; limpiarForm(); toast('Visita guardada. Ya puedes generar la solicitud.');
  location.hash = 'registro';
});

/* ---------- registro ---------- */
function pintarRegistro(){
  const n = {prevista:0,pendiente:0,realizada:0,no_realizada:0,anulada:0};
  S.visitas.forEach(v => n[estado(v)]++);
  $('#resumen').innerHTML = [['Previstas', n.prevista],['Por confirmar', n.pendiente],['Realizadas', n.realizada],['No hechas', n.no_realizada + n.anulada]]
    .map(([t,c]) => `<div><b>${c}</b><span>${t}</span></div>`).join('');
  const F = [['todas','Todas'],['prevista','Previstas'],['pendiente','Por confirmar'],['realizada','Realizadas'],['no_realizada','No realizadas'],['anulada','Anuladas']];
  $('#filtros').innerHTML = F.map(([k,t]) => `<button type="button" data-f="${k}" aria-pressed="${filtro === k}">${t}</button>`).join('');
  const lista = S.visitas.filter(v => filtro === 'todas' || estado(v) === filtro).sort((a,b) => (b.fecha + b.salida).localeCompare(a.fecha + a.salida));
  if (!lista.length) { $('#lista').innerHTML = `<div class="vacio card">${S.visitas.length ? 'No hay visitas con este filtro.' : 'Aún no hay visitas. Empieza en <a href="#nueva">Nueva</a>.'}</div>`; return; }
  $('#lista').innerHTML = lista.map(v => {
    const e = estado(v), ab = abierta === v.id, sg = v.seg || {};
    const veh = v.vehiculo === 'no' ? 'Sin vehículo oficial' : `Vehículo ${v.vehiculo === 'con' ? 'con' : 'sin'} conductor${v.tipo ? ' · ' + esc(v.tipo) : ''}`;
    const extra = [v.nota && 'Nota: ' + esc(v.nota), v.generada && 'Solicitud generada el ' + esc(new Date(v.generada).toLocaleString('es-ES', {dateStyle:'short', timeStyle:'short'})),
      sg.orden && 'Orden ' + esc(sg.orden.orden) + (sg.orden.matricula ? ' · ' + esc(sg.orden.marca + ' ' + sg.orden.modelo + ' ' + sg.orden.matricula) : ''),
      sg.enviado && 'Parte enviado el ' + esc(new Date(sg.enviado).toLocaleString('es-ES', {dateStyle:'short', timeStyle:'short'}))].filter(Boolean);
    return `<article class="card v${e === 'anulada' || e === 'no_realizada' ? ' dim' : ''}" data-id="${esc(v.id)}">
<div class="top"><div class="fecha">${esc(fCorta(v.fecha))}</div><span class="sello s-${e}">${ESTADOS[e]}</span></div>
<p class="it">${esc(v.itinerario)}</p><p class="mo">${esc(v.motivo)}</p>
<div class="meta">${esc(v.salida)}–${esc(v.llegada)} (${esc(horas(v.salida, v.llegada))} h) · ${+v.personas} pers. · ${veh}${extra.length ? '<br>' + extra.join('<br>') : ''}</div>
<div class="acts">
<button type="button" class="sm" data-a="cs">Autorización (CS)</button>
${v.vehiculo !== 'no' ? '<button type="button" class="sm" data-a="pm">Parque Móvil (PM)</button><button type="button" class="sm" data-a="seg">Parte del vehículo</button>' : ''}
<button type="button" class="sm" data-a="mas" aria-expanded="${ab}">Más…</button>
</div>
<div class="dlg"${ab ? '' : ' hidden'}>
<div class="acts">
<button type="button" class="sm" data-a="realizada">Se hizo</button>
<button type="button" class="sm" data-a="no">No se hizo</button>
<button type="button" class="sm" data-a="anulada">Anular solicitud</button>
${v.estado && v.estado !== 'prevista' ? '<button type="button" class="sm" data-a="prevista">Volver a prevista</button>' : ''}
</div>
<div class="nota" hidden><label for="n-${esc(v.id)}">¿Por qué no se hizo? <small>opcional</small></label><input id="n-${esc(v.id)}" value="${esc(v.nota || '')}" placeholder="p. ej. lluvia, cancelada a última hora"><div class="acts"><button type="button" class="sm" data-a="okno">Guardar como no realizada</button></div></div>
<div class="acts">
<button type="button" class="sm" data-a="editar">Editar</button>
<button type="button" class="sm" data-a="repetir">Repetir visita</button>
<button type="button" class="sm" data-a="borrar">Borrar</button>
</div>
<div class="conf" hidden><p class="hint">¿Borrar esta visita y sus archivos? No se puede deshacer.</p><div class="acts"><button type="button" class="sm" data-a="borrarok">Sí, borrar</button><button type="button" class="sm" data-a="borrarno">No</button></div></div>
</div></article>`;
  }).join('');
}
$('#filtros').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filtro = b.dataset.f; pintarRegistro(); } });
$('#lista').addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const art = b.closest('article'), v = S.visitas.find(x => x.id === art.dataset.id), a = b.dataset.a;
  if (!v) return;
  if (a === 'mas') { abierta = abierta === v.id ? null : v.id; pintarRegistro(); return; }
  if (a === 'cs' || a === 'pm') return generarWord(v, a.toUpperCase(), b);
  if (a === 'seg') { actual = v.id; try { sessionStorage.setItem('seg', v.id); } catch {} location.hash = 'seguimiento'; return; }
  if (a === 'editar') return rellenarForm(v, false);
  if (a === 'repetir') return rellenarForm(v, true);
  if (a === 'no') { art.querySelector('.nota').hidden = false; art.querySelector('.nota input').focus(); return; }
  if (a === 'borrar') { art.querySelector('.conf').hidden = false; return; }
  if (a === 'borrarno') { art.querySelector('.conf').hidden = true; return; }
  if (a === 'borrarok') {
    S.visitas = S.visitas.filter(x => x !== v);
    if (await guardarVisitas()) { for (const k of await IDB.keys().catch(() => [])) if (String(k).includes(':' + v.id)) await IDB.del(k).catch(() => {}); }
    toast('Visita borrada.'); pintarRegistro(); return;
  }
  const antes = {estado: v.estado, nota: v.nota};
  if (a === 'okno') { v.estado = 'no_realizada'; v.nota = art.querySelector('.nota input').value.trim(); }
  else if (a === 'prevista') { v.estado = 'prevista'; v.nota = ''; }
  else if (a === 'realizada' || a === 'anulada') v.estado = a;
  if (!await guardarVisitas()) { Object.assign(v, antes); return; }
  abierta = null; toast('Estado: ' + ESTADOS[estado(v)] + '.'); pintarRegistro();
});

/* ---------- solicitud Word ---------- */
function datosMerge(v){
  const p = S.perfil;
  return {tecnico: p.nombre, NIF: p.nif, CARGO: p.cargo, TELEFONO: p.telefono, MOVIL: p.movil, EMAIL: p.email,
    MOTIVO: v.motivo, ITINERARIO: v.itinerario, PERSONAS: String(v.personas), DURACION: horas(v.salida, v.llegada),
    tfecha: fES(v.fecha), tSalida: v.salida, tllegada: v.llegada,
    conconductor: v.vehiculo === 'con' ? 'X' : '', sinconductor: v.vehiculo === 'sin' ? 'X' : '', SolicitaC: v.vehiculo === 'con' ? 'SI' : 'NO'};
}
async function generarWord(v, parte, btn){
  if (!S.plantilla) { toast('Primero carga la plantilla Word en Ajustes.'); location.hash = 'ajustes'; return; }
  if (!S.perfil.nombre || !S.perfil.nif) { toast('Rellena tus datos en Ajustes.'); location.hash = 'ajustes'; return; }
  btn.disabled = true;
  try {
    const p = S.perfil;
    const r = await Motor.generar(JSZip, S.plantilla.bytes, datosMerge(v),
      {parte, desde: v.desde, tipoVehiculo: v.vehiculo === 'no' ? '' : v.tipo, dir: {cabecera: p.dirCab, pie1: p.dirPie1, pie2: p.dirPie2}});
    const nombre = v.fecha.replaceAll('-', '') + '_' + parte + '.docx';
    descargar(new Blob([r.bytes], {type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}), nombre);
    v.generada = new Date().toISOString(); await guardarVisitas();
    toast(r.faltan.length ? 'Generado, pero la plantilla tiene campos sin dato: ' + r.faltan.join(', ') : nombre + ' descargado.');
    pintarRegistro();
  } catch (e) { console.error(e); toast('No se pudo generar el documento. ¿Es la plantilla correcta?'); }
  finally { btn.disabled = false; }
}

/* ---------- seguimiento y parte ---------- */
const fs = $('#fs');
const visitaActual = () => S.visitas.find(x => x.id === actual);
function pintarSeguimiento(){
  const v = visitaActual(); if (!v) return;
  v.seg = v.seg || {};
  const sg = v.seg;
  $('#sgCab').innerHTML = `<div class="top"><div class="fecha">${esc(fCorta(v.fecha))}</div><span class="sello s-${estado(v)}">${ESTADOS[estado(v)]}</span></div><p class="it">${esc(v.itinerario)}</p><p class="mo">${esc(v.motivo)}</p>`;
  const o = sg.orden;
  $('#sgOrden').hidden = !o;
  $('#sgOrdenEstado').textContent = o ? 'Orden cargada (' + (sg.ordenNombre || 'PDF') + '). Puedes cambiarla seleccionando otra.' : 'Selecciona el PDF de la orden que te ha enviado el Parque Móvil.';
  if (o) $('#sgOrden').innerHTML = [['Orden', o.orden],['Vehículo', [o.marca, o.modelo, o.matricula].filter(Boolean).join(' ')],['Conductor', o.conductor],['Inicio previsto', o.inicio],['Fin previsto', o.finPrevisto]]
    .filter(r => r[1]).map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('');
  fs.inicioReal.value = sg.inicioReal || (v.fecha + 'T' + v.salida);
  fs.finReal.value = sg.finReal || '';
  fs.kmInicio.value = sg.kmInicio || ''; fs.kmFinal.value = sg.kmFinal || '';
  fs.observaciones.value = sg.observaciones ?? '';
  fs.firmar.checked = !!sg.firmar && !!S.firma; fs.firmar.disabled = !S.firma;
  $('#sFirmaHint').textContent = S.firma ? '' : 'Puedes guardar tu firma en Ajustes.';
  kmRecorrido(); pintarTickets(); pintarEnvio();
}
function kmRecorrido(){
  const a = parseInt(fs.kmInicio.value, 10), b = parseInt(fs.kmFinal.value, 10);
  $('#sKm').textContent = a >= 0 && b >= a ? (b - a).toLocaleString('es-ES') + ' km' : '–';
}
function pintarEnvio(){
  const pm = S.perfil.emailPM, v = visitaActual();
  $('#sgEnvioHint').textContent = pm ? `Se abrirá el menú de compartir del móvil con el PDF del parte. Elige tu app de correo y envíalo a ${pm}.` : 'Añade en Ajustes el email del Parque Móvil para tenerlo a mano.';
  $('#bCopyMail').hidden = !pm;
  const o = v && v.seg && v.seg.orden;
  const asunto = 'Parte de servicio' + (o && o.orden ? ' orden ' + o.orden : '') + ' - ' + (v ? fES(v.fecha) : '');
  $('#aMail').hidden = !pm;
  $('#aMail').href = 'mailto:' + encodeURIComponent(pm || '') + '?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent('Adjunto el parte de servicio cumplimentado y los justificantes.\n\n' + S.perfil.nombre);
  $('#sgEstado').textContent = v && v.seg && v.seg.enviado ? 'Último envío: ' + new Date(v.seg.enviado).toLocaleString('es-ES', {dateStyle:'short', timeStyle:'short'}) : '';
}
let tSeg;
function guardarSeg(){
  const v = visitaActual(); if (!v) return;
  const f = Object.fromEntries(new FormData(fs));
  Object.assign(v.seg, {inicioReal: f.inicioReal, finReal: f.finReal, kmInicio: f.kmInicio.replace(/\D/g, ''), kmFinal: f.kmFinal.replace(/\D/g, ''), observaciones: f.observaciones, firmar: fs.firmar.checked});
  clearTimeout(tSeg); tSeg = setTimeout(guardarVisitas, 400);
}
fs.addEventListener('input', () => { kmRecorrido(); guardarSeg(); });
fs.addEventListener('change', guardarSeg);
fs.addEventListener('click', e => {
  const b = e.target.closest('[data-ahora]'); if (!b) return;
  $('#' + b.dataset.ahora).value = ahoraLocal(); guardarSeg();
});
$('#sItin').addEventListener('click', () => {
  const v = visitaActual(); if (!v) return;
  fs.observaciones.value = (fs.observaciones.value ? fs.observaciones.value.trim() + '\n' : '') + v.itinerario + '. ' + v.motivo;
  guardarSeg();
});
$('#sgOrdenFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; const v = visitaActual(); if (!f || !v) return;
  try {
    const bytes = await bytesDe(f);
    const l = await Parte.leer(pdfjs(), bytes);
    if (!l.info.orden && l.faltan.length > 3) { toast('Ese PDF no parece una orden de servicio del Parque Móvil.'); return; }
    if (!await guardar('orden:' + v.id, {bytes, nombre: f.name})) return;
    v.seg.orden = l.info; v.seg.ordenNombre = f.name; v.seg.lectura = {anclas: l.anclas, alto: l.alto, ancho: l.ancho};
    await guardarVisitas(); pintarSeguimiento();
    toast(l.faltan.length ? 'Orden cargada. Algunos campos se colocarán en su posición habitual.' : 'Orden ' + (l.info.orden || '') + ' cargada.');
  } catch (err) { console.error(err); toast('No se pudo leer el PDF.'); }
});
async function reducirImagen(file){
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
$('#sgTicket').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; const v = visitaActual(); if (!v) return;
  v.seg.tickets = v.seg.tickets || [];
  for (const f of files) {
    try {
      const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      const bytes = pdf ? await bytesDe(f) : await reducirImagen(f);
      const k = 'ticket:' + v.id + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2,5);
      if (await guardar(k, {bytes, tipo: pdf ? 'pdf' : 'jpg'})) v.seg.tickets.push({k, nombre: f.name, tipo: pdf ? 'pdf' : 'jpg'});
    } catch { toast('No se pudo leer ' + f.name + '.'); }
  }
  await guardarVisitas(); pintarTickets();
});
const urlsThumb = [];
async function pintarTickets(){
  const v = visitaActual(); if (!v) return;
  urlsThumb.splice(0).forEach(u => URL.revokeObjectURL(u));
  const ts = (v.seg && v.seg.tickets) || [];
  const html = [];
  for (const t of ts) {
    let vis = '<div class="pdf">PDF</div>';
    if (t.tipo !== 'pdf') { const d = await IDB.get(t.k).catch(() => null); if (d) { const u = URL.createObjectURL(new Blob([d.bytes], {type: 'image/jpeg'})); urlsThumb.push(u); vis = `<img src="${u}" alt="Ticket">`; } }
    html.push(`<figure>${vis}<button type="button" data-k="${esc(t.k)}" aria-label="Quitar ${esc(t.nombre)}">×</button></figure>`);
  }
  $('#sgThumbs').innerHTML = html.join('') || '<p class="hint">Sin tickets todavía.</p>';
}
$('#sgThumbs').addEventListener('click', async e => {
  const b = e.target.closest('button[data-k]'); const v = visitaActual(); if (!b || !v) return;
  v.seg.tickets = v.seg.tickets.filter(t => t.k !== b.dataset.k);
  await IDB.del(b.dataset.k).catch(() => {}); await guardarVisitas(); pintarTickets();
});
async function construirParte(){
  const v = visitaActual(); const sg = v.seg;
  const o = await IDB.get('orden:' + v.id).catch(() => null);
  if (!o) { toast('Primero selecciona el PDF de la orden de servicio.'); return null; }
  const tickets = [];
  for (const t of sg.tickets || []) { const d = await IDB.get(t.k).catch(() => null); if (d) tickets.push({bytes: d.bytes, tipo: d.tipo, titulo: 'Justificante: ' + t.nombre}); }
  const bytes = await Parte.rellenar(PDFLib, o.bytes, sg.lectura || {anclas: {}}, {
    inicioReal: fDT(sg.inicioReal), finReal: fDT(sg.finReal), kmInicio: sg.kmInicio, kmFinal: sg.kmFinal,
    observaciones: sg.observaciones, firmaPng: sg.firmar && S.firma ? S.firma : null, tickets});
  return {blob: new Blob([bytes], {type: 'application/pdf'}), nombre: 'Parte_' + (sg.orden && sg.orden.orden || v.fecha.replaceAll('-', '')) + '.pdf'};
}
function faltanParte(){
  const sg = visitaActual().seg, f = [];
  if (!sg.finReal) f.push('hora de fin real'); if (!sg.kmInicio) f.push('kms al inicio'); if (!sg.kmFinal) f.push('kms al final');
  if (sg.kmInicio && sg.kmFinal && +sg.kmFinal < +sg.kmInicio) f.push('kms coherentes (el final es menor que el inicio)');
  return f;
}
$('#bParte').addEventListener('click', async e => {
  const b = e.currentTarget; b.disabled = true; guardarSeg();
  try { const p = await construirParte(); if (p) { descargar(p.blob, p.nombre); const f = faltanParte(); toast(f.length ? 'Descargado. Ojo, falta: ' + f.join(', ') + '.' : p.nombre + ' descargado.'); } }
  catch (err) { console.error(err); toast('No se pudo generar el parte.'); }
  finally { b.disabled = false; }
});
$('#bEnviar').addEventListener('click', async e => {
  const b = e.currentTarget; const v = visitaActual(); guardarSeg();
  const f = faltanParte();
  if (f.length && b.dataset.confirmar !== '1') { b.dataset.confirmar = '1'; b.textContent = 'Falta ' + f.join(', ') + '. Pulsa otra vez para enviar igualmente'; return; }
  b.dataset.confirmar = ''; b.textContent = 'Enviar parte por email'; b.disabled = true;
  try {
    const p = await construirParte(); if (!p) return;
    const o = v.seg.orden;
    const r = await compartir(p.blob, p.nombre, 'Parte de servicio' + (o && o.orden ? ' orden ' + o.orden : ''), 'Adjunto el parte de servicio cumplimentado y los justificantes. ' + S.perfil.nombre);
    if (r === 'cancel') { toast('Envío cancelado.'); return; }
    v.seg.enviado = new Date().toISOString();
    if (estado(v) === 'prevista' || estado(v) === 'pendiente') v.estado = 'realizada';
    await guardarVisitas(); pintarSeguimiento();
    toast(r === 'ok' ? 'Parte compartido. Visita marcada como realizada.' : 'Tu navegador no permite compartir: el parte se ha descargado para que lo adjuntes.');
  } catch (err) { console.error(err); toast('No se pudo generar el parte.'); }
  finally { b.disabled = false; }
});
$('#bCopyMail').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(S.perfil.emailPM); toast('Email copiado: ' + S.perfil.emailPM); } catch { toast(S.perfil.emailPM); }
});

/* Dictado (si el navegador lo permite; si no, el micrófono del teclado del móvil también sirve) */
{
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $('#sMic');
  if (SR) {
    btn.hidden = false;
    let rec = null;
    btn.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'es-ES'; rec.continuous = true; rec.interimResults = false;
      rec.onresult = ev => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) {
          const t = ev.results[i][0].transcript.trim(); const ta = fs.observaciones;
          ta.value = ta.value ? ta.value.replace(/\s*$/, ' ') + t : t.charAt(0).toUpperCase() + t.slice(1);
        }
        guardarSeg();
      };
      rec.onend = () => { rec = null; btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'Dictar'; };
      rec.onerror = ev => { if (ev.error === 'not-allowed') toast('Sin permiso para el micrófono.'); };
      try { rec.start(); btn.setAttribute('aria-pressed', 'true'); btn.textContent = 'Parar dictado'; } catch { rec = null; }
    });
  } else $('#sMicHint').textContent = 'Para dictar, usa el micrófono del teclado del móvil.';
}

/* ---------- exportar registro ---------- */
function csv(){
  const cab = ['Fecha','Salida','Regreso','Duración (h)','Itinerario','Motivo','Personas','Vehículo','Tipo','Salida desde','Estado','Nota','Solicitud generada','Orden','Inicio real','Fin real','Km inicio','Km final','Km recorridos','Parte enviado'];
  const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const filas = [...S.visitas].sort((a,b) => a.fecha.localeCompare(b.fecha)).map(v => { const g = v.seg || {}; return [fES(v.fecha), v.salida, v.llegada, horas(v.salida, v.llegada), v.itinerario, v.motivo, v.personas,
    {no:'No',con:'Con conductor',sin:'Sin conductor'}[v.vehiculo], v.tipo, v.desde === 'residencia' ? 'Residencia' : 'Centro de trabajo', ESTADOS[estado(v)], v.nota,
    v.generada ? new Date(v.generada).toLocaleString('es-ES') : '', g.orden && g.orden.orden, fDT(g.inicioReal), fDT(g.finReal), g.kmInicio, g.kmFinal,
    g.kmInicio && g.kmFinal ? g.kmFinal - g.kmInicio : '', g.enviado ? new Date(g.enviado).toLocaleString('es-ES') : '']; });
  return [cab, ...filas].map(r => r.map(q).join(';')).join('\r\n');
}
$('#bCsv').addEventListener('click', () => descargar(new Blob(['﻿' + csv()], {type: 'text/csv'}), 'registro_salidas_' + hoyISO() + '.csv'));
$('#bCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(csv().replace(/;/g, '\t')); toast('Registro copiado. Pégalo en Excel.'); } catch { toast('No se pudo copiar.'); }
});

/* ---------- ajustes ---------- */
const fp = $('#fp');
function pintarAjustes(){
  for (const k of Object.keys(DEF)) if (fp[k]) fp[k].value = S.perfil[k] ?? '';
  const t = S.plantilla;
  $('#plEstado').textContent = t ? `Plantilla cargada: ${t.nombre} (${new Date(t.fecha).toLocaleDateString('es-ES')}).` : 'Sin plantilla cargada.';
  $('#firmaEstado').textContent = S.firma ? 'Tienes una firma guardada. Si firmas de nuevo y guardas, se sustituye.' : 'Sin firma guardada.';
}
fp.addEventListener('submit', async e => {
  e.preventDefault();
  const nuevo = {...S.perfil, ...Object.fromEntries(new FormData(fp))};
  if (!nuevo.tipos.trim()) nuevo.tipos = DEF.tipos;
  if (!await guardar('perfil', nuevo)) return;
  S.perfil = nuevo; pintarAvisos(); pintarTipos(fv.tipo.value); toast('Ajustes guardados.');
});
$('#plFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const bytes = await bytesDe(f);
    const campos = await Motor.campos(JSZip, bytes);
    if (!campos.includes('tecnico') || !campos.includes('tfecha')) { toast('Ese archivo no parece la plantilla de comisión de servicio.'); return; }
    const t = {bytes, nombre: f.name, fecha: new Date().toISOString()};
    if (!await guardar('plantilla', t)) return;
    S.plantilla = t; pintarAjustes(); pintarAvisos(); toast('Plantilla cargada con ' + campos.length + ' campos.');
  } catch { toast('No se pudo leer el archivo.'); }
});

/* firma */
{
  const c = $('#firma'), ctx = c.getContext('2d'); let dib = false, hay = false;
  const ajustar = () => { const r = c.getBoundingClientRect(); if (!r.width) return; c.width = r.width * 2; c.height = r.height * 2; ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#0d2673'; hay = false; };
  const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', e => { if (!c.width || c.width < 10) ajustar(); dib = true; hay = true; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); });
  c.addEventListener('pointermove', e => { if (dib) { ctx.lineTo(...pos(e)); ctx.stroke(); } });
  c.addEventListener('pointerup', () => dib = false);
  new ResizeObserver(ajustar).observe(c);
  $('#bFirmaBorrar').addEventListener('click', async () => {
    ajustar(); S.firma = null; await IDB.del('firma').catch(() => {}); pintarAjustes(); toast('Firma borrada.');
  });
  $('#bFirmaOk').addEventListener('click', async () => {
    if (!hay) { toast('Firma primero en el recuadro.'); return; }
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (await guardar('firma', bytes)) { S.firma = bytes; pintarAjustes(); toast('Firma guardada.'); }
  });
}

/* copia de seguridad */
$('#bBackup').addEventListener('click', async () => {
  try {
    const keys = await IDB.keys(), datos = {};
    for (const k of keys) {
      const v = await IDB.get(k);
      datos[k] = JSON.parse(JSON.stringify(v, (key, x) => x instanceof Uint8Array ? {__b64: b64(x)} : x));
    }
    descargar(new Blob([JSON.stringify({app: 'salidas-campo', version: 1, fecha: new Date().toISOString(), datos})], {type: 'application/json'}), 'salidas_copia_' + hoyISO() + '.json');
    toast('Copia descargada. Guárdala en un sitio seguro: incluye tus datos personales.');
  } catch (e) { console.error(e); toast('No se pudo hacer la copia.'); }
});
$('#impFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== 'salidas-campo' || !j.datos) { toast('Ese archivo no es una copia de esta app.'); return; }
    for (const [k, v] of Object.entries(j.datos)) await IDB.set(k, JSON.parse(JSON.stringify(v), (key, x) => x && typeof x === 'object' && typeof x.__b64 === 'string' ? deB64(x.__b64) : x));
    await cargar(); pintarAjustes(); pintarAvisos(); limpiarForm(); toast('Copia restaurada: ' + S.visitas.length + ' visitas.'); location.hash = 'registro'; ruta();
  } catch (err) { console.error(err); toast('No se pudo leer la copia.'); }
});

/* ---------- arranque ---------- */
window.addEventListener('hashchange', ruta);
cargar().then(() => { pintarAjustes(); pintarAvisos(); limpiarForm(); ruta(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
