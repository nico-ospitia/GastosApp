/* Cuentas claras · nube
   La cuenta (correo y clave), los movimientos y las fotos viven en Firebase (plan gratis).
   La configuración de abajo no es secreta: Firebase la hizo para ir dentro de la página.
   Lo que protege los datos son las reglas de Firestore (ver firestore.rules). */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, sendEmailVerification,
  sendPasswordResetEmail, signOut, reload, connectAuthEmulator
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot,
  writeBatch, getDoc, Bytes, connectFirestoreEmulator
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const CONFIG = {
  apiKey: 'AIzaSyBPjcxtpH0-F_Br5lmKH5KS0AJc1r1ClxU',
  authDomain: 'cuentas-claras-46fbd.firebaseapp.com',
  projectId: 'cuentas-claras-46fbd',
  storageBucket: 'cuentas-claras-46fbd.firebasestorage.app',
  messagingSenderId: '733939440117',
  appId: '1:733939440117:web:3fa3472006d0401c01e8bc'
};

// Solo para probar en este computador con los emuladores de Firebase (nunca en el sitio publicado).
const EMU = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu');

const app = initializeApp(EMU ? Object.assign({}, CONFIG, { projectId: 'demo-cuentas', apiKey: 'demo' }) : CONFIG);
// Sin el manejador de ventanas emergentes: solo se entra con correo y clave.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.languageCode = 'es';
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/* ---------- cuenta ---------- */
export const alCambiarSesion = cb => onAuthStateChanged(auth, cb);
export const usuario = () => auth.currentUser;

// Después de confirmar el correo o cambiar la clave, el botón "Continuar" vuelve a la app.
const volver = () => ({ url: location.origin + location.pathname });
const dominioNoAutorizado = e => /continue-uri|unauthorized-domain|invalid-dynamic-link/.test((e && e.code) || '');

async function mandarConfirmacion(u) {
  try { await sendEmailVerification(u, volver()); }
  catch (e) { if (dominioNoAutorizado(e)) await sendEmailVerification(u); else throw e; }
}

export async function entrar(correo, clave) {
  return (await signInWithEmailAndPassword(auth, correo, clave)).user;
}

// Devuelve { user, correo: true si se mandó el correo de confirmación }
export async function crearCuenta(nombre, correo, clave) {
  const { user } = await createUserWithEmailAndPassword(auth, correo, clave);
  if (nombre) { try { await updateProfile(user, { displayName: nombre }); } catch (e) { /* el nombre es opcional */ } }
  let enviado = true;
  try { await mandarConfirmacion(user); } catch (e) { enviado = false; }
  return { user, correo: enviado };
}

export const reenviarConfirmacion = () => mandarConfirmacion(auth.currentUser);

// true si ya confirmó el correo; también pide un pase nuevo para que la base de datos lo sepa.
export async function revisarConfirmacion() {
  const u = auth.currentUser;
  if (!u) return false;
  await reload(u);
  if (u.emailVerified) await u.getIdToken(true);
  return u.emailVerified;
}

export async function recuperarClave(correo) {
  try { await sendPasswordResetEmail(auth, correo, volver()); }
  catch (e) { if (dominioNoAutorizado(e)) await sendPasswordResetEmail(auth, correo); else throw e; }
}

export const salir = () => signOut(auth);

/* ---------- movimientos y fotos ---------- */
// ok(lista, { desdeCache, pendientes }); mal(error)
export function escucharMovs(ok, mal) {
  return onSnapshot(collection(db, 'movs'), { includeMetadataChanges: true }, snap => {
    ok(snap.docs.map(d => Object.assign({}, d.data(), { id: d.id })),
      { desdeCache: snap.metadata.fromCache, pendientes: snap.metadata.hasPendingWrites });
  }, mal);
}

// foto: { bytes: Uint8Array, tipo } o null. La foto va en su propio documento (fotos/<id del movimiento>)
// para que la lista de movimientos no tenga que bajar todas las fotos.
export function guardar(m, foto) {
  const b = writeBatch(db);
  b.set(doc(db, 'movs', m.id), m);
  if (foto) b.set(doc(db, 'fotos', m.id), { img: Bytes.fromUint8Array(foto.bytes), tipo: foto.tipo, mov: m.id, creado: Date.now() });
  return b.commit();
}

export function borrar(id, conFoto) {
  const b = writeBatch(db);
  b.delete(doc(db, 'movs', id));
  if (conFoto) b.delete(doc(db, 'fotos', id));
  return b.commit();
}

export async function leerFoto(id) {
  const s = await getDoc(doc(db, 'fotos', id));
  if (!s.exists()) return null;
  const d = s.data();
  return d && d.img ? new Blob([d.img.toUint8Array()], { type: d.tipo || 'image/jpeg' }) : null;
}
