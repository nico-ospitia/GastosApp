// Pruebas de los avisos: qué dice el mensaje, a quién le llega y qué registros se borran.
// node tests/avisos.test.js
const { textoAviso, destinos, yaNoReciben, mensaje, miles } = require('../functions/aviso.js');

let bien = 0, fallas = 0;
function igual(nombre, obtenido, esperado) {
  const a = JSON.stringify(obtenido), b = JSON.stringify(esperado);
  if (a === b) bien++;
  else { fallas++; console.log('FALLA ' + nombre + '\n  obtenido: ' + a + '\n  esperado: ' + b); }
}

igual('miles', [miles(0), miles(696), miles(89696), miles(1500000), miles('27300')], ['0', '696', '89.696', '1.500.000', '27.300']);
igual('compra', textoAviso({ kind: 'compra', amount: 89696, note: 'Ara', byName: 'Nico' }), { titulo: 'Nico anotó una compra', cuerpo: '$89.696 · Ara' });
igual('abono', textoAviso({ kind: 'abono', amount: 150000, note: 'Transferencia Nequi', byName: 'Mamá' }), { titulo: 'Mamá anotó un abono', cuerpo: '$150.000 · Transferencia Nequi' });
igual('sin nombre ni concepto', textoAviso({ kind: 'compra', amount: 5000, note: '  ', byName: '' }), { titulo: 'Alguien anotó una compra', cuerpo: '$5.000' });

const avisos = [
  { id: 'fid-yo-iphone', uid: 'yo' },
  { id: 'fid-mama', uid: 'mama' },
  { id: 'fid-mama-tablet', uid: 'mama' },
  { id: 'fid-raro' }
];
igual('yo anoto: le llega a los teléfonos de mamá', destinos(avisos, 'yo').map(a => a.id), ['fid-mama', 'fid-mama-tablet']);
igual('mamá anota: me llega a mí', destinos(avisos, 'mama').map(a => a.id), ['fid-yo-iphone']);
igual('nadie más', destinos([{ id: 'fid-yo', uid: 'yo' }], 'yo'), []);

igual('borra solo los que ya no existen', yaNoReciben([
  { success: true },
  { success: false, error: { code: 'messaging/installation-id-not-registered' } },
  { success: false, error: { code: 'messaging/internal-error' } },
  { success: false, error: { code: 'messaging/registration-token-not-registered' } }
]), [1, 3]);

const m = mensaje('fid-mama', 'm123', { kind: 'compra', amount: 89696, note: 'Ara', byName: 'Nico' });
igual('mensaje para FCM', m, {
  fid: 'fid-mama',
  data: { titulo: 'Nico anotó una compra', cuerpo: '$89.696 · Ara', mov: 'm123' },
  webpush: { headers: { Urgency: 'high', TTL: '259200' } }
});
igual('todos los datos son texto', Object.values(m.data).every(v => typeof v === 'string'), true);

console.log(bien + ' bien, ' + fallas + ' fallas');
process.exit(fallas ? 1 : 0);
