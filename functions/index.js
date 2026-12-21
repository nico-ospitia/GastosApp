/* Cuentas claras · avisos
   Cuando alguien anota un movimiento nuevo, le llega un aviso al teléfono de la otra persona.
   Cada teléfono que activó los avisos dejó su identificador en avisos/<FID> (lo hace la app).
   Se publica con: firebase deploy --only functions (ver README). Sin región: Firebase la pone
   igual a la de la base de datos. */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { setGlobalOptions } = require('firebase-functions/v2');
const logger = require('firebase-functions/logger');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { destinos, yaNoReciben, mensaje } = require('./aviso');

initializeApp();
// Es para dos personas: una sola instancia y la memoria mínima (todo dentro de la cuota gratis).
setGlobalOptions({ maxInstances: 1, memory: '256MiB' });

exports.avisarMovimiento = onDocumentCreated('movs/{id}', async event => {
  const mov = event.data && event.data.data();
  if (!mov) return;
  const snap = await getFirestore().collection('avisos').get();
  const lista = destinos(snap.docs.map(d => ({ id: d.id, uid: d.get('uid'), ref: d.ref })), mov.by);
  if (!lista.length) {
    logger.info('Movimiento nuevo, pero nadie más tiene avisos activados.');
    return;
  }
  const res = await getMessaging().sendEach(lista.map(a => mensaje(a.id, event.params.id, mov)));
  const viejos = yaNoReciben(res.responses);
  await Promise.all(viejos.map(i => lista[i].ref.delete()));
  res.responses.forEach((r, i) => {
    if (!r.success && !viejos.includes(i)) logger.warn('No se pudo mandar un aviso', { error: r.error && r.error.code });
  });
  logger.info(`Avisos: ${res.successCount} enviados, ${res.failureCount} fallidos, ${viejos.length} teléfonos viejos borrados.`);
});
