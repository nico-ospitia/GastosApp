/* Cuentas claras · app
   Libreta de cuentas con mamá: cargos (compras), abonos (transferencias) y el saldo de cada día.
   La cuenta y los datos van en Firebase (nube.js); la lectura de fotos, en el teléfono (lector.js). */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const Lx = window.Lector;
const dos = n => String(n).padStart(2, '0');
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); };
const partes = s => s.split('-').map(Number);
const fmt = n => Lx.fmt(n);
const pesos = n => '$' + fmt(n);
const fechaLarga = s => { const [y, m, d] = partes(s); return d + ' de ' + MESES[m - 1] + ' de ' + y; };
const fechaCorta = s => { const [y, m, d] = partes(s); return d + ' ' + MES3[m - 1] + ' ' + y; };
const nuevoId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const espera = ms => new Promise(ok => setTimeout(ok, ms));
const enLinea = () => navigator.onLine !== false;

let N = null; // nube.js, cuando cargue

const S = {
  fase: 'cargando', // cargando | entrar | crear | olvide | verificar | sinacceso | sinred | libreta
  yo: null, // { uid, nombre, correo }
  movs: [], cargado: false, lento: false, error: null, desdeCache: true, pendientes: false,
  verTodo: false, nuevo: null, form: null, det: null, guardando: false,
  fotos: new Map() // id -> URL de la foto ya bajada
};

/* ---------- datos ---------- */
function validar(d) {
  if (!d || typeof d !== 'object') return null;
  const amount = Math.round(Number(d.amount));
  if (!(amount > 0 && amount < 1e9)) return null;
  if (d.kind !== 'compra' && d.kind !== 'abono') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date))) return null;
  return {
    id: String(d.id || ''), kind: d.kind, amount, date: String(d.date),
    note: String(d.note || '').slice(0, 60), photo: typeof d.photo === 'string' && d.photo ? d.photo : null,
    by: String(d.by || ''), byName: String(d.byName || '').slice(0, 30), created: Number(d.created) || 0
  };
}

function libro() {
  const l = S.movs.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created);
  let s = 0;
  return l.map(m => { s += m.kind === 'compra' ? m.amount : -m.amount; return Object.assign({}, m, { saldo: s }); });
}

// Lo que más anota esta persona: quien compra suele anotar cargos y mamá, abonos.
function tipoPorDefecto() {
  const mios = S.movs.filter(m => S.yo && m.by === S.yo.uid).sort((a, b) => a.created - b.created);
  return mios.length ? mios[mios.length - 1].kind : 'compra';
}

let pararEscucha = null;
function escuchar() {
  if (pararEscucha) pararEscucha();
  S.cargado = false; S.error = null; S.lento = false;
  const reloj = setTimeout(() => { S.lento = true; pintar(); }, 10000);
  pararEscucha = N.escucharMovs((lista, meta) => {
    S.movs = lista.map(validar).filter(Boolean);
    S.cargado = true;
    S.desdeCache = meta.desdeCache;
    S.pendientes = meta.pendientes;
    if (!meta.desdeCache) { clearTimeout(reloj); S.lento = false; }
    pintar();
  }, e => {
    clearTimeout(reloj);
    pararEscucha = null;
    if (e && e.code === 'permission-denied') { irA('sinacceso'); return; }
    S.error = (e && e.code) || 'unavailable';
    S.cargado = true;
    pintar();
  });
}

function dejarDeEscuchar() {
  if (pararEscucha) pararEscucha();
  pararEscucha = null;
  S.movs = []; S.cargado = false; S.error = null; S.lento = false;
}

// Firebase confirma cuando el servidor recibe el cambio; sin señal, eso espera.
// Esto espera un rato y sigue: el cambio ya quedó en el teléfono y se envía solo.
function esperarUnRato(p, ms) {
  return new Promise((ok, mal) => {
    let listo = false;
    const t = setTimeout(() => { if (!listo) { listo = true; ok('pendiente'); } }, ms);
    p.then(() => { if (!listo) { listo = true; clearTimeout(t); ok('ok'); } },
      e => {
        if (!listo) { listo = true; clearTimeout(t); mal(e); return; }
        toast(e && e.code === 'permission-denied' ? 'La libreta no aceptó el último cambio: esta cuenta no tiene permiso.' : 'Un cambio no se pudo enviar. Revisa la libreta.');
      });
  });
}

/* ---------- pantallas ---------- */
function fase(f) {
  S.fase = f;
  const enLibreta = f === 'libreta';
  $('#v-entrar').hidden = enLibreta;
  if (!enLibreta) { $('#v-inicio').hidden = true; $('#v-mov').hidden = true; S.form = null; $$('dialog[open]').forEach(cerrar); }
  else if ($('#v-mov').hidden) $('#v-inicio').hidden = false;
  pintarEntrada();
  pintar();
}

function pintarEntrada() {
  const f = S.fase;
  const enForm = f === 'entrar' || f === 'crear' || f === 'olvide';
  $('#e-cargando').hidden = f !== 'cargando';
  $('#f-entrar').hidden = !enForm;
  $('#e-verificar').hidden = f !== 'verificar';
  $('#e-sinacceso').hidden = f !== 'sinacceso';
  $('#e-sinred').hidden = f !== 'sinred';
  if (enForm) {
    const t = { entrar: 'Entrar', crear: 'Crear cuenta', olvide: 'Cambiar la clave' }[f];
    $('#e-tit').textContent = t;
    $('#e-paso').textContent = t;
    $('#e-intro').textContent = f === 'entrar' ? 'Entra con tu correo y tu clave.'
      : f === 'crear' ? 'Solo la primera vez. Usa el correo que quedó anotado en la libreta.'
        : 'Escribe tu correo y te mandamos un link para poner una clave nueva.';
    $('#e-c-nombre').hidden = f !== 'crear';
    $('#e-c-clave').hidden = f === 'olvide';
    $('#e-ayuda').hidden = f !== 'crear';
    $('#e-clave').autocomplete = f === 'crear' ? 'new-password' : 'current-password';
    $('#e-ok').textContent = f === 'entrar' ? 'Entrar' : f === 'crear' ? 'Crear cuenta' : 'Mandar el link';
    $('#e-cambiar').textContent = f === 'entrar' ? 'Crear cuenta nueva' : 'Ya tengo cuenta: entrar';
    $('#e-olvide').hidden = f !== 'entrar';
  }
  if (f === 'verificar') $('#ev-correo').textContent = S.yo ? S.yo.correo : '';
  if (f === 'sinacceso') $('#es-correo').textContent = S.yo ? S.yo.correo : '';
  if (S.yo) $('#cuenta').textContent = S.yo.nombre;
}

function mensaje(sel, t, clase) {
  const el = $(sel);
  el.textContent = t || '';
  el.className = 'estado-l' + (clase ? ' ' + clase : '');
  el.hidden = !t;
}

function irA(f) {
  mensaje('#e-msg', '');
  fase(f);
  const h = { entrar: '#e-tit', crear: '#e-tit', olvide: '#e-tit', verificar: '#ev-tit', sinacceso: '#es-tit', sinred: '#er-tit' }[f];
  if (h) $(h).focus({ preventScroll: true });
}

/* ---------- inicio ---------- */
function pintar() {
  if (S.fase !== 'libreta') return;
  const filas = libro();
  pintarAviso();
  pintarAvisos();
  pintarSaldo(filas);
  pintarTabla(filas);
  if (S.form && !$('#v-mov').hidden) pintarValor();
}

function pintarAviso() {
  let t = '';
  if (!enLinea()) t = 'Sin conexión: lo que anotes queda en el teléfono y se envía cuando vuelva la señal.';
  else if (S.error) t = 'Se perdió la conexión con la libreta. Cierra y vuelve a abrir la app para ver lo último.';
  else if (S.lento) t = S.cargado ? 'Puede que falten los últimos movimientos: la libreta tarda en responder.' : 'La libreta tarda en responder. Revisa tu conexión.';
  else if (S.pendientes) t = 'Enviando lo último que anotaste…';
  $('#aviso').textContent = t;
  $('#aviso').hidden = !t;
  $('#registrar').disabled = !S.cargado || !!S.error;
}

function pintarSaldo(filas) {
  if (!S.cargado) {
    $('#saldo').textContent = '…';
    $('#al').textContent = 'Abriendo la libreta…';
    $('#sello').hidden = true;
    return;
  }
  const s = filas.length ? filas[filas.length - 1].saldo : 0;
  $('#saldo-et').textContent = s > 0 ? 'Saldo a cargo de mamá' : s < 0 ? 'Saldo a favor de mamá' : 'Cuentas al día';
  $('#saldo').textContent = pesos(s);
  $('#saldo').classList.toggle('favor', s < 0);
  $('#saldo').classList.toggle('larga', pesos(s).length > 8);
  $('#al').textContent = 'al ' + fechaLarga(hoy());
  const ab = filas.filter(f => f.kind === 'abono').pop();
  $('#sello').hidden = !ab;
  if (ab) {
    const [y, m, d] = partes(ab.date);
    $('#sello-f').textContent = dos(d) + ' ' + MES3[m - 1] + ' ' + y;
    $('#sello-v').textContent = pesos(ab.amount);
  }
}

function pintarTabla(filas) {
  const LIM = 20;
  const ocultas = S.verTodo ? 0 : Math.max(0, filas.length - LIM);
  const vis = filas.slice(ocultas);
  const enfocada = document.activeElement && document.activeElement.classList.contains('fila') ? document.activeElement.dataset.id : null;
  $('#ver-todo').hidden = !ocultas;
  $('#ver-todo').textContent = 'Ver ' + ocultas + (ocultas === 1 ? ' anterior' : ' anteriores');
  let html = '', mes = '';
  vis.forEach((f, i) => {
    const [y, m, d] = partes(f.date);
    if (f.date.slice(0, 7) !== mes) {
      mes = f.date.slice(0, 7);
      html += '<tr class="mes"><th colspan="5" scope="colgroup">' + MESES[m - 1] + ' ' + y + '</th></tr>';
    }
    const clase = (i === vis.length - 1 ? 'ult' : '') + (f.id === S.nuevo ? ' nuevo' : '');
    const nombre = f.note || (f.kind === 'compra' ? 'Compra' : 'Abono');
    html += '<tr class="' + clase + '" data-id="' + esc(f.id) + '">' +
      '<td>' + dos(d) + '</td>' +
      '<td class="c"><button type="button" class="fila" data-id="' + esc(f.id) + '" aria-label="' + esc(nombre + ', ' + fechaLarga(f.date) + ', ' + (f.kind === 'compra' ? 'cargo' : 'abono') + ' de ' + pesos(f.amount)) + '">' + esc(nombre) + '</button></td>' +
      '<td class="n">' + (f.kind === 'compra' ? fmt(f.amount) : '') + '</td>' +
      '<td class="n">' + (f.kind === 'abono' ? fmt(f.amount) : '') + '</td>' +
      '<td class="n">' + (f.saldo < 0 ? '−' : '') + fmt(f.saldo) + '</td></tr>';
  });
  $('#filas').innerHTML = html;
  $('#tabla').hidden = !filas.length;
  $('#nota-signo').hidden = !filas.some(f => f.saldo < 0);
  $('#vacio').hidden = !!filas.length || !S.cargado;
  if (enfocada) { const b = $$('.fila').find(x => x.dataset.id === enfocada); if (b) b.focus(); }
}

/* ---------- hojas ---------- */
function abrir(d) {
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  const h = d.querySelector('h2[tabindex]');
  if (h) h.focus({ preventScroll: true });
}
function cerrar(d) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
$$('dialog').forEach(d => {
  d.addEventListener('click', e => { if (e.target === d) cerrar(d); });
  d.querySelectorAll('[data-cierra]').forEach(b => b.addEventListener('click', () => cerrar(d)));
});

let tToast = 0;
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.classList.add('ver');
  clearTimeout(tToast);
  tToast = setTimeout(() => el.classList.remove('ver'), 3600);
}

function selloAnimado() {
  const el = $('#sellado');
  el.classList.remove('ver');
  void el.offsetWidth;
  el.classList.add('ver');
  setTimeout(() => el.classList.remove('ver'), 1300);
}

// Pone la foto guardada en img. Devuelve false si no se pudo.
async function ponerFoto(img, id, sigue) {
  if (S.fotos.has(id)) { img.src = S.fotos.get(id); return true; }
  img.removeAttribute('src');
  try {
    const blob = await N.leerFoto(id);
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    S.fotos.set(id, url);
    if (sigue()) img.src = url;
    return true;
  } catch (e) { return false; }
}

/* ---------- detalle ---------- */
function abrirDetalle(id) {
  const f = libro().find(x => x.id === id);
  if (!f) return;
  S.det = id;
  $('#d-fecha').textContent = fechaLarga(f.date);
  $('#d-tipo').textContent = f.kind === 'compra' ? 'Cargo (compra)' : 'Abono (transferencia)';
  $('#d-valor').textContent = pesos(f.amount);
  $('#d-concepto').textContent = f.note || '—';
  $('#d-saldo').textContent = (f.saldo > 0 ? 'mamá debe ' : f.saldo < 0 ? 'a favor de mamá ' : 'al día ') + (f.saldo ? pesos(f.saldo) : '');
  $('#d-quien-f').hidden = !f.byName;
  $('#d-quien').textContent = f.byName;
  const img = $('#d-foto'), nota = $('#d-sinfoto');
  img.hidden = true;
  nota.hidden = false;
  if (f.photo) {
    nota.textContent = 'Cargando la foto…';
    img.onload = () => { if (S.det === id) { img.hidden = false; nota.hidden = true; } };
    img.onerror = () => { if (S.det === id && img.getAttribute('src')) nota.textContent = 'La foto no se pudo abrir.'; };
    ponerFoto(img, f.photo, () => S.det === id).then(bien => {
      if (!bien && S.det === id) nota.textContent = enLinea() ? 'La foto no se pudo abrir.' : 'La foto se ve cuando haya conexión.';
    });
  } else {
    img.removeAttribute('src');
    nota.textContent = 'Este movimiento no tiene foto.';
  }
  $('#d-acciones').hidden = !!S.error;
  $('#d-confirma').hidden = true;
  abrir($('#dlg-det'));
}

$('#filas').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-id]');
  if (tr) abrirDetalle(tr.dataset.id);
});
$('#ver-todo').addEventListener('click', () => { S.verTodo = true; pintar(); });
$('#dlg-det').addEventListener('close', () => { S.det = null; });
$('#d-editar').addEventListener('click', () => {
  const m = S.movs.find(x => x.id === S.det);
  cerrar($('#dlg-det'));
  if (m) abrirForm({ mov: m });
});
$('#d-borrar').addEventListener('click', () => { $('#d-confirma').hidden = false; $('#d-acciones').hidden = true; $('#d-no').focus(); });
$('#d-no').addEventListener('click', () => { $('#d-confirma').hidden = true; $('#d-acciones').hidden = false; });
$('#d-si').addEventListener('click', async () => {
  const m = S.movs.find(x => x.id === S.det);
  if (!m) { cerrar($('#dlg-det')); return; }
  $('#d-si').disabled = true;
  try {
    await esperarUnRato(N.borrar(m.id, !!m.photo), 2500);
    cerrar($('#dlg-det'));
    toast('Movimiento borrado');
  } catch (e) {
    toast(e && e.code === 'permission-denied' ? 'Esta cuenta no tiene permiso para borrar.' : 'No se pudo borrar. Intenta otra vez.');
  } finally { $('#d-si').disabled = false; }
});

/* ---------- registrar ---------- */
$('#registrar').addEventListener('click', () => abrir($('#dlg-nuevo')));
$('#btn-foto').addEventListener('click', () => {
  Lx.preparar().catch(() => {}); // que el lector se vaya alistando mientras eligen la foto
  $('#foto').value = '';
  $('#foto').click();
});
$('#foto').addEventListener('change', () => {
  const f = $('#foto').files && $('#foto').files[0];
  if (!f) return;
  cerrar($('#dlg-nuevo'));
  abrirForm({ file: f });
  leerFoto(f);
});
$('#btn-manual').addEventListener('click', () => {
  cerrar($('#dlg-nuevo'));
  abrirForm({});
  $('#valor').focus();
});

function mostrar(cual) {
  $('#v-inicio').hidden = cual !== 'inicio';
  $('#v-mov').hidden = cual !== 'mov';
  window.scrollTo(0, 0);
}

function abrirForm({ file = null, mov = null } = {}) {
  const fotoVieja = $('#foto-img').src;
  if (/^blob:/.test(fotoVieja) && ![...S.fotos.values()].includes(fotoVieja)) URL.revokeObjectURL(fotoVieja);
  S.form = {
    id: mov ? mov.id : null, nid: mov ? mov.id : nuevoId(), created: mov ? mov.created : null,
    by: mov ? mov.by : null, byName: mov ? mov.byName : null,
    kind: mov ? mov.kind : tipoPorDefecto(), file, photo: mov ? mov.photo : null,
    tocado: {}, lectura: null
  };
  const F = S.form;
  $('#mov-t').textContent = mov ? 'Editar movimiento' : 'Nuevo movimiento';
  $('#sellar-t').textContent = mov ? 'Guardar cambios' : 'Confirmar y sellar';
  $('#valor').value = mov ? fmt(mov.amount) : '';
  $('#concepto').value = mov ? mov.note : '';
  $('#fecha').value = mov ? mov.date : hoy();
  pintarFecha();
  $('#error').hidden = true;
  $('#otros').hidden = true;
  $('#marca').hidden = true;
  const img = $('#foto-img');
  img.onerror = null;
  if (file) {
    $('#fig').hidden = false;
    img.src = URL.createObjectURL(file);
    $('#lectura').hidden = true;
    $('#leido').textContent = '';
  } else if (mov && mov.photo) {
    $('#fig').hidden = false;
    $('#lectura').hidden = true;
    $('#leido').textContent = 'Foto guardada con este movimiento.';
    ponerFoto(img, mov.photo, () => S.form === F).then(bien => { if (!bien && S.form === F) $('#fig').hidden = true; });
  } else {
    $('#fig').hidden = true;
    img.removeAttribute('src');
  }
  pintarTipo();
  pintarValor();
  mostrar('mov');
}

function cerrarForm() {
  S.form = null;
  mostrar('inicio');
}

let pasadas = 0;
function progreso(x) {
  const e = String(x.etapa || ''), p = Math.max(0, Math.min(1, Number(x.p) || 0));
  let total, txt;
  if (e === 'motor') { total = 0.03; txt = 'Preparando el lector…'; }
  else if (e === 'loading tesseract core') { total = 0.03 + p * 0.22; txt = 'Preparando el lector (la primera vez tarda un poco)…'; }
  else if (/^loading language/.test(e)) { total = 0.25 + p * 0.25; txt = 'Cargando el lector de español…'; }
  else if (/initializ/.test(e)) { total = 0.5 + p * 0.06; txt = 'Preparando el lector…'; }
  else if (e === 'leyendo') { pasadas = 1; total = 0.56; txt = 'Leyendo el monto…'; }
  else if (e === 'otra') { pasadas = 2; total = 0.8; txt = 'Revisando la foto de otra forma…'; }
  else if (e === 'recognizing text') { total = pasadas === 2 ? 0.8 + p * 0.2 : 0.56 + p * 0.24; txt = pasadas === 2 ? 'Revisando la foto de otra forma…' : 'Leyendo el monto…'; }
  else return;
  $('#prog').style.width = Math.round(total * 100) + '%';
  $('#prog-t').textContent = txt;
}

async function leerFoto(file) {
  const F = S.form;
  pasadas = 0;
  $('#lectura').hidden = false;
  progreso({ etapa: 'motor', p: 0 });
  $('#leido').textContent = 'Leyendo el monto en la foto…';
  try {
    const r = await Lx.leer(file, hoy(), x => { if (S.form === F) progreso(x); });
    if (S.form !== F) return;
    aplicarLectura(r);
  } catch (e) {
    if (S.form !== F) return;
    $('#lectura').hidden = true;
    $('#leido').textContent = enLinea() ? 'No pude leer la foto. Escribe el valor a mano.' : 'Sin conexión no pude abrir el lector. Escribe el valor a mano.';
    if (!F.tocado.valor) $('#valor').focus();
  }
}

function aplicarLectura(r) {
  const F = S.form;
  F.lectura = r;
  $('#lectura').hidden = true;
  const cap = $('#leido');
  cap.textContent = '';
  if (r.monto) {
    if (!F.tocado.valor) $('#valor').value = fmt(r.monto);
    cap.append(r.confianza === 'alta' ? 'Leído en la foto: ' : 'Parece ser ');
    const b = document.createElement('b');
    b.className = 'cifra-f';
    b.textContent = pesos(r.monto);
    cap.append(b);
    cap.append(r.confianza === 'alta' ? '' : '. Revísalo.');
    if (r.caja) {
      const k = r.caja, m = $('#marca');
      const padX = 0.035, padY = Math.max(0.012, k.h * 0.45);
      m.style.left = Math.max(0, k.x - padX) * 100 + '%';
      m.style.top = Math.max(0, k.y - padY) * 100 + '%';
      m.style.width = Math.min(1, k.w + 2 * padX) * 100 + '%';
      m.style.height = (k.h + 2 * padY) * 100 + '%';
      m.hidden = false;
    }
  } else {
    cap.textContent = 'No encontré el monto en la foto. Escríbelo abajo.';
  }
  if (r.tipo && !F.tocado.tipo) F.kind = r.tipo;
  if (!F.tocado.concepto) $('#concepto').value = F.kind === 'abono' ? r.conceptoAbono : r.conceptoCompra;
  if (r.fecha && !F.tocado.fecha) { $('#fecha').value = r.fecha; pintarFecha(); }
  pintarTipo();
  pintarValor();
  if (!r.monto && !F.tocado.valor) $('#valor').focus();
}

function leerValor() { return Number($('#valor').value.replace(/\D/g, '')) || 0; }

function pintarTipo() {
  if (!S.form) return;
  $$('.op').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tipo === S.form.kind)));
  $('#concepto').placeholder = S.form.kind === 'abono' ? 'Transferencia' : 'Mercado';
}

function pintarOtros() {
  const r = S.form && S.form.lectura;
  const v = leerValor();
  const vs = r ? (r.monto && r.monto !== v ? [r.monto] : []).concat(r.otros || []).filter((x, i, a) => x !== v && a.indexOf(x) === i).slice(0, 3) : [];
  $('#otros').hidden = !vs.length;
  $('#otros').innerHTML = vs.length ? '<span>¿Era otro valor?</span>' + vs.map(x => '<button type="button" data-v="' + Number(x) + '">' + fmt(Number(x)) + '</button>').join('') : '';
}

// Vacía (en iPhone se puede borrar) se guarda como hoy, y así se muestra.
function pintarFecha() {
  const v = $('#fecha').value;
  $('#fecha-v').textContent = /^\d{4}-\d{2}-\d{2}$/.test(v) ? fechaCorta(v) : 'Hoy';
}

function pintarValor() {
  if (!S.form) return;
  const v = leerValor();
  $('#letras').textContent = v ? Lx.enLetras(v) : '—';
  const base = S.movs.filter(m => m.id !== S.form.id).reduce((s, m) => s + (m.kind === 'compra' ? m.amount : -m.amount), 0);
  const r = base + (S.form.kind === 'compra' ? v : -v);
  $('#res-et').textContent = r > 0 ? 'Saldo resultante a cargo de mamá' : r < 0 ? 'Saldo resultante a favor de mamá' : 'Saldo resultante: al día';
  $('#res').textContent = pesos(r);
  const pos = S.form.id ? libro().findIndex(x => x.id === S.form.id) + 1 : S.movs.filter(m => m.id !== S.form.nid).length + 1;
  $('#slip-no').textContent = 'No. ' + String(Math.max(1, pos)).padStart(4, '0');
  pintarOtros();
}

$$('.op').forEach(b => b.addEventListener('click', () => {
  const F = S.form;
  if (!F) return;
  F.kind = b.dataset.tipo;
  F.tocado.tipo = true;
  if (!F.tocado.concepto && F.lectura) $('#concepto').value = F.kind === 'abono' ? F.lectura.conceptoAbono : F.lectura.conceptoCompra;
  pintarTipo();
  pintarValor();
}));

$('#valor').addEventListener('input', () => {
  if (!S.form) return;
  S.form.tocado.valor = true;
  const dig = $('#valor').value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
  $('#valor').value = dig ? fmt(Number(dig)) : '';
  pintarValor();
});
$('#concepto').addEventListener('input', () => { if (S.form) S.form.tocado.concepto = true; });
$('#fecha').addEventListener('input', () => { if (S.form) S.form.tocado.fecha = true; pintarFecha(); });
$('#fecha').addEventListener('change', pintarFecha);
// En computador el campo invisible no muestra su icono: el clic abre el calendario.
$('#fecha').addEventListener('click', e => {
  if (e.target.showPicker && matchMedia('(pointer: fine)').matches) { try { e.target.showPicker(); } catch (_) {} }
});
$('#otros').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]');
  if (!b || !S.form) return;
  $('#valor').value = fmt(Number(b.dataset.v));
  S.form.tocado.valor = true;
  pintarValor();
});

function errorForm(t) {
  $('#error').textContent = t;
  $('#error').hidden = !t;
  if (t) $('#error').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// La foto se guarda como JPEG liviano: cada foto debe caber en un documento de Firestore (1 MB).
const MAX_FOTO = 900000;
async function comprimir(file) {
  const img = await Lx.cargarImagen(file);
  const W0 = img.naturalWidth, H0 = img.naturalHeight;
  const pasos = [[1400, 0.72], [1400, 0.6], [1100, 0.6], [900, 0.55]];
  try {
    for (const [lado, calidad] of pasos) {
      const k = Math.min(1, lado / Math.max(W0, H0));
      const c = document.createElement('canvas');
      c.width = Math.round(W0 * k); c.height = Math.round(H0 * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise((ok, mal) => c.toBlob(x => x ? ok(x) : mal(new Error('jpeg')), 'image/jpeg', calidad));
      if (b.size <= MAX_FOTO) return b;
    }
    throw new Error('foto muy pesada');
  } finally { URL.revokeObjectURL(img.src); }
}

$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const F = S.form;
  if (!F || S.guardando) return;
  const v = leerValor();
  if (!v) { errorForm('Escribe el valor del movimiento.'); $('#valor').focus(); return; }
  if (F.kind !== 'compra' && F.kind !== 'abono') { errorForm('Elige si es cargo o abono.'); return; }
  errorForm('');
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test($('#fecha').value) ? $('#fecha').value : hoy();
  S.guardando = true;
  $('#sellar').disabled = true;
  $('#sellar-t').textContent = 'Sellando…';
  let foto = null, nota = '';
  try {
    if (F.file && !F.photo) {
      try {
        const blob = await comprimir(F.file);
        foto = { blob, bytes: new Uint8Array(await blob.arrayBuffer()), tipo: blob.type || 'image/jpeg' };
      } catch (err) { foto = null; nota = ' (sin la foto: no se pudo preparar)'; }
    }
    const id = F.id || F.nid;
    const m = {
      id, kind: F.kind, amount: v, date: fecha,
      note: ($('#concepto').value.trim() || $('#concepto').placeholder).slice(0, 40),
      photo: foto ? id : (F.photo || null),
      by: F.by || S.yo.uid, byName: F.byName || S.yo.nombre,
      created: F.created || Date.now(), v: 1
    };
    if (F.id) m.edited = Date.now();
    const r = await esperarUnRato(N.guardar(m, foto && { bytes: foto.bytes, tipo: foto.tipo }), 2500);
    if (foto) S.fotos.set(id, URL.createObjectURL(foto.blob));
    S.nuevo = m.id;
    const edito = !!F.id;
    cerrarForm();
    pintar();
    if (!edito) selloAnimado();
    toast((edito ? 'Cambios guardados' : 'Movimiento sellado') + nota +
      (r === 'pendiente' ? (enLinea() ? '. Terminando de enviar…' : '. Se envía cuando vuelva la señal.') : ''));
    const fila = $$('#filas tr').find(tr => tr.dataset.id === m.id);
    if (fila) fila.scrollIntoView({ block: 'center' });
  } catch (err) {
    const code = err && err.code;
    if (code === 'permission-denied') errorForm('La libreta no aceptó el movimiento: esta cuenta no tiene permiso para anotar.');
    else if (code === 'resource-exhausted') errorForm('Se acabó la cuota gratis de hoy. Intenta mañana.');
    else errorForm('No se pudo guardar. Revisa la conexión e intenta otra vez.');
  } finally {
    S.guardando = false;
    $('#sellar').disabled = false;
    if (S.form) $('#sellar-t').textContent = S.form.id ? 'Guardar cambios' : 'Confirmar y sellar';
  }
});

const salirForm = () => { cerrarForm(); $('#registrar').focus(); };
$('#cancelar').addEventListener('click', salirForm);
$('#atras').addEventListener('click', salirForm);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#v-mov').hidden && !document.querySelector('dialog[open]')) salirForm();
});

/* ---------- cuenta: entrar, crear, confirmar ---------- */
const nombreDeCorreo = c => { const n = String(c || '').split('@')[0].replace(/[._-]+/g, ' ').trim(); return n ? n.charAt(0).toUpperCase() + n.slice(1, 20) : 'Yo'; };

const ERRORES = {
  'auth/invalid-email': 'Ese correo no está bien escrito.',
  'auth/missing-email': 'Escribe tu correo.',
  'auth/missing-password': 'Escribe tu clave.',
  'auth/invalid-credential': 'El correo o la clave no coinciden.',
  'auth/wrong-password': 'El correo o la clave no coinciden.',
  'auth/user-not-found': 'El correo o la clave no coinciden.',
  'auth/invalid-login-credentials': 'El correo o la clave no coinciden.',
  'auth/email-already-in-use': 'Ya hay una cuenta con ese correo. Entra con tu clave o usa «Olvidé mi clave».',
  'auth/weak-password': 'La clave debe tener al menos 6 letras o números.',
  'auth/password-does-not-meet-requirements': 'La clave debe tener al menos 6 letras o números.',
  'auth/too-many-requests': 'Muchos intentos seguidos. Espera unos minutos e intenta otra vez.',
  'auth/network-request-failed': 'No hay conexión. Revisa el internet e intenta otra vez.',
  'auth/user-disabled': 'Esta cuenta está desactivada.',
  'auth/operation-not-allowed': 'La entrada con correo y clave no está activada en Firebase.'
};
const textoError = e => ERRORES[e && e.code] || 'No se pudo. Intenta otra vez.';

$('#e-cambiar').addEventListener('click', () => irA(S.fase === 'entrar' ? 'crear' : 'entrar'));
$('#e-olvide').addEventListener('click', () => irA('olvide'));

$('#f-entrar').addEventListener('submit', async e => {
  e.preventDefault();
  if (!N || $('#e-ok').disabled) return;
  const f = S.fase;
  const correo = $('#e-correo').value.trim(), clave = $('#e-clave').value;
  const nombre = $('#e-nombre').value.trim().slice(0, 20);
  if (!correo) { mensaje('#e-msg', 'Escribe tu correo.', 'mal'); $('#e-correo').focus(); return; }
  if (f !== 'olvide' && !clave) { mensaje('#e-msg', 'Escribe tu clave.', 'mal'); $('#e-clave').focus(); return; }
  if (f === 'crear' && clave.length < 6) { mensaje('#e-msg', 'La clave debe tener al menos 6 letras o números.', 'mal'); $('#e-clave').focus(); return; }
  const antes = $('#e-ok').textContent;
  $('#e-ok').disabled = true;
  $('#e-ok').textContent = f === 'olvide' ? 'Mandando…' : f === 'crear' ? 'Creando…' : 'Entrando…';
  mensaje('#e-msg', '');
  try {
    if (f === 'entrar') await N.entrar(correo, clave);
    else if (f === 'crear') {
      const r = await N.crearCuenta(nombre || nombreDeCorreo(correo), correo, clave);
      if (S.yo) S.yo.nombre = r.user.displayName || S.yo.nombre;
      if (!r.correo) mensaje('#ev-msg', 'La cuenta quedó creada, pero el correo de confirmación no salió. Toca «Mandar el correo otra vez».', 'mal');
    } else {
      await N.recuperarClave(correo);
      mensaje('#e-msg', 'Listo. Si ese correo tiene cuenta, te llega un link para poner una clave nueva. Después vuelve y entra.', 'bien');
    }
    $('#e-clave').value = '';
  } catch (err) {
    mensaje('#e-msg', textoError(err), 'mal');
  } finally {
    $('#e-ok').disabled = false;
    $('#e-ok').textContent = antes;
  }
});

$('#ev-listo').addEventListener('click', async () => {
  const b = $('#ev-listo');
  b.disabled = true;
  mensaje('#ev-msg', 'Revisando…');
  try {
    if (await N.revisarConfirmacion()) { mensaje('#ev-msg', ''); irA('libreta'); escuchar(); }
    else mensaje('#ev-msg', 'Todavía no aparece confirmado. Abre el correo, toca el link y vuelve a tocar este botón.', 'mal');
  } catch (e) {
    mensaje('#ev-msg', textoError(e), 'mal');
  } finally { b.disabled = false; }
});

$('#ev-reenviar').addEventListener('click', async () => {
  const b = $('#ev-reenviar');
  b.disabled = true;
  try {
    await N.reenviarConfirmacion();
    mensaje('#ev-msg', 'Te mandamos otro correo. Revisa también Spam o Promociones.', 'bien');
  } catch (e) {
    mensaje('#ev-msg', textoError(e), 'mal');
  } finally { b.disabled = false; }
});

const cerrarSesion = async () => {
  try { await N.salir(); } catch (e) { toast('No se pudo cerrar la sesión. Intenta otra vez.'); }
};
$('#ev-salir').addEventListener('click', cerrarSesion);
$('#es-salir').addEventListener('click', cerrarSesion);
$('#c-salir').addEventListener('click', () => { cerrar($('#dlg-cuenta')); cerrarSesion(); });
$('#es-reintentar').addEventListener('click', async () => {
  try { await N.revisarConfirmacion(); } catch (e) { /* sigue igual */ }
  irA('libreta');
  escuchar();
});
$('#er-reintentar').addEventListener('click', () => location.reload());

$('#cuenta').addEventListener('click', () => {
  $('#c-nombre').textContent = S.yo ? S.yo.nombre : '';
  $('#c-correo').textContent = S.yo ? S.yo.correo : '';
  pintarAvisos();
  pintarInstalar();
  abrir($('#dlg-cuenta'));
});

/* ---------- instalar como app ---------- */
let avisoInstalar = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); avisoInstalar = e; });
window.addEventListener('appinstalled', () => { avisoInstalar = null; pintarInstalar(); });
function pintarInstalar() {
  $('#c-instalar').hidden = instalada() || !avisoInstalar;
  $('#c-instalar-ios').hidden = instalada() || !esIOS();
}
$('#c-instalar').addEventListener('click', async () => {
  if (!avisoInstalar) return;
  avisoInstalar.prompt();
  try { await avisoInstalar.userChoice; } catch (e) { /* nada */ }
  avisoInstalar = null;
  pintarInstalar();
});

/* ---------- avisos al teléfono ---------- */
// Cuando alguien anota un movimiento, a los teléfonos de la otra persona les llega un aviso
// (lo manda la función de Firebase, ver functions/). Aquí se activan o apagan en este teléfono.
const NO_OFRECER = 'cc-avisos-oferta';
let avisando = false;

// El nombre de la otra persona sale de lo que ha anotado.
function otraPersona() {
  const m = S.yo && S.movs.find(x => x.by && x.by !== S.yo.uid && x.byName);
  return m ? m.byName : 'la otra persona';
}

function pintarAvisos() {
  if (!N || !S.yo) return;
  const est = N.estadoAvisos();
  const otro = otraPersona();
  // En la libreta se ofrece una vez, hasta que diga que sí o "Ahora no" (después queda en "Tu cuenta").
  $('#oferta').hidden = !(S.fase === 'libreta' && est === 'apagados' && Notification.permission === 'default' && localStorage.getItem(NO_OFRECER) !== 'no');
  $('#oferta-quien').textContent = otro;
  $('#c-avisos').hidden = est === 'sin-clave';
  let t, b = '';
  if (est === 'no') t = esIOS() && !instalada() ? 'En iPhone los avisos llegan cuando abres la app desde la pantalla de inicio (abajo dice cómo agregarla).' : 'Este navegador no recibe avisos.';
  else if (est === 'bloqueados') t = 'Los avisos están bloqueados para esta app. Para recibirlos, permítelos en los ajustes del navegador o del teléfono.';
  else if (est === 'activos') { t = 'Activados: te llega un aviso cuando ' + otro + ' anote un movimiento.'; b = 'Apagar avisos'; }
  else { t = 'Recibe un aviso cada vez que ' + otro + ' anote un movimiento.'; b = 'Activar avisos'; }
  $('#c-avisos-txt').textContent = t;
  $('#c-avisos-btn').textContent = b;
  $('#c-avisos-btn').hidden = !b;
}

async function activarAvisos(boton) {
  if (avisando) return;
  // La pregunta de permiso sale aquí mismo, en el toque: si se espera algo antes, el navegador no la muestra.
  const pedido = Notification.permission === 'default' ? Notification.requestPermission() : Promise.resolve(Notification.permission);
  avisando = true;
  boton.disabled = true;
  const antes = boton.textContent;
  boton.textContent = 'Activando…';
  try {
    const p = await pedido;
    if (p !== 'granted') { toast(p === 'denied' ? 'Sin permiso no te puedo mandar avisos.' : 'Los avisos quedaron sin activar.'); return; }
    const { escrito } = await N.activarAvisos(S.yo);
    const r = await esperarUnRato(escrito, 3000);
    toast(r === 'ok' ? 'Listo: te llega un aviso cuando haya un movimiento nuevo.' : 'Avisos activados. Terminan de quedar listos cuando vuelva la señal.');
  } catch (e) {
    toast('No se pudieron activar los avisos. Revisa la conexión e intenta otra vez.');
  } finally {
    avisando = false;
    boton.disabled = false;
    boton.textContent = antes;
    pintarAvisos();
  }
}

async function apagarAvisos(boton) {
  if (avisando) return;
  avisando = true;
  boton.disabled = true;
  try { await N.apagarAvisos(); toast('Avisos apagados en este teléfono.'); }
  finally { avisando = false; boton.disabled = false; pintarAvisos(); }
}

$('#oferta-si').addEventListener('click', e => activarAvisos(e.currentTarget));
$('#oferta-no').addEventListener('click', () => { localStorage.setItem(NO_OFRECER, 'no'); pintarAvisos(); });
$('#c-avisos-btn').addEventListener('click', e => (N.estadoAvisos() === 'activos' ? apagarAvisos : activarAvisos)(e.currentTarget));

if ('serviceWorker' in navigator && !new URLSearchParams(location.search).has('emu')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

window.addEventListener('online', pintar);
window.addEventListener('offline', pintar);

/* ---------- arranque ---------- */
async function arrancar() {
  fase('cargando');
  try { N = await import('./nube.js'); }
  catch (e) { irA('sinred'); return; }
  N.alCambiarSesion(u => {
    if (!u) {
      dejarDeEscuchar();
      S.yo = null;
      S.fotos.forEach(url => URL.revokeObjectURL(url));
      S.fotos.clear();
      irA(S.fase === 'crear' || S.fase === 'olvide' ? S.fase : 'entrar');
      return;
    }
    S.yo = { uid: u.uid, nombre: u.displayName || nombreDeCorreo(u.email), correo: u.email || '' };
    if (!u.emailVerified) { dejarDeEscuchar(); irA('verificar'); return; }
    if (S.fase !== 'libreta') {
      irA('libreta');
      escuchar();
      N.refrescarAvisos(S.yo).catch(() => {}).finally(pintarAvisos);
    }
  });
}

arrancar();
