/* Cuentas claras · qué dice el aviso y a quién le llega.
   Sin dependencias, para poder probarlo solo (tests/avisos.test.js). */

const miles = n => String(Math.round(Math.abs(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// "Nico anotó una compra" / "$89.696 · Ara"
function textoAviso(mov) {
  const quien = String(mov.byName || '').trim().slice(0, 30) || 'Alguien';
  const que = mov.kind === 'abono' ? 'un abono' : 'una compra';
  const nota = String(mov.note || '').trim().slice(0, 40);
  return { titulo: quien + ' anotó ' + que, cuerpo: '$' + miles(mov.amount) + (nota ? ' · ' + nota : '') };
}

// Los teléfonos que reciben el aviso: todos los registrados, menos los de quien anotó.
// avisos: [{ id: FID, uid }]
function destinos(avisos, autor) {
  return avisos.filter(a => a.id && a.uid && a.uid !== autor);
}

// Errores que dicen que ese teléfono ya no recibe avisos (desinstaló, borró datos, apagó avisos).
const YA_NO = new Set([
  'messaging/installation-id-not-registered',
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

// Posiciones de los envíos que fallaron porque el teléfono ya no existe: esos registros se borran.
function yaNoReciben(respuestas) {
  const out = [];
  respuestas.forEach((r, i) => { if (!r.success && r.error && YA_NO.has(r.error.code)) out.push(i); });
  return out;
}

// El mensaje para FCM. Solo "data": el trabajador de fondo de la app arma la notificación.
function mensaje(fid, movId, mov) {
  const t = textoAviso(mov);
  return {
    fid,
    data: { titulo: t.titulo, cuerpo: t.cuerpo, mov: String(movId) },
    // Urgente para que llegue de una vez; si el teléfono está apagado, se guarda hasta 3 días.
    webpush: { headers: { Urgency: 'high', TTL: String(3 * 24 * 3600) } }
  };
}

module.exports = { textoAviso, destinos, yaNoReciben, mensaje, miles };
