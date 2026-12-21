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
  writeBatch, getDoc, setDoc, deleteDoc, serverTimestamp, Bytes, connectFirestoreEmulator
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

// Al cerrar sesión, este teléfono deja de recibir avisos de esa cuenta.
export async function salir() {
  if (localStorage.getItem(LLAVE_AVISOS)) { try { await conLimite(apagarAvisos(), 4000); } catch (e) { /* sigue */ } }
  return signOut(auth);
}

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

/* ---------- avisos al teléfono (Firebase Cloud Messaging) ---------- */
// Clave pública de avisos web: Firebase → Configuración del proyecto → Cloud Messaging →
// Certificados push web. Es pública (va dentro de la página). Vacía = la app no ofrece avisos.
const CLAVE_AVISOS = '';
// Este teléfono tiene los avisos activados: guarda su identificador de Firebase (FID).
const LLAVE_AVISOS = 'cc-avisos-fid';

const conLimite = (p, ms) => Promise.race([p, new Promise((ok, mal) => setTimeout(() => mal(new Error('tardó demasiado')), ms))]);
const dispositivo = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'computador';

// 'sin-clave' | 'no' (este navegador no puede) | 'bloqueados' | 'activos' | 'apagados'
export function estadoAvisos() {
  if (!EMU && !CLAVE_AVISOS) return 'sin-clave';
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'no';
  if (Notification.permission === 'denied') return 'bloqueados';
  return Notification.permission === 'granted' && localStorage.getItem(LLAVE_AVISOS) ? 'activos' : 'apagados';
}

let mensajeria = null, ultimoFid = null;
async function cargarMensajeria() {
  if (mensajeria) return mensajeria;
  const M = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js');
  if (!(await M.isSupported())) throw Object.assign(new Error('Este navegador no recibe avisos'), { code: 'avisos/no-soportado' });
  const m = M.getMessaging(app);
  M.onRegistered(m, fid => { ultimoFid = fid; });
  M.onUnregistered(m, fid => { deleteDoc(doc(db, 'avisos', fid)).catch(() => {}); });
  mensajeria = { M, m };
  return mensajeria;
}

// Registra este teléfono y lo anota en avisos/<FID> (la función de Firebase manda ahí los avisos).
// El permiso ya debe estar dado (se pide en el toque, ver app.js).
// Devuelve { escrito }: la escritura en la base de datos, que sin señal queda pendiente.
export async function activarAvisos(yo) {
  let fid;
  if (EMU) fid = 'emu-' + yo.uid; // en los emuladores no hay servicio de avisos: se simula el registro
  else {
    const { M, m } = await cargarMensajeria();
    const reg = await conLimite(navigator.serviceWorker.ready, 10000);
    await M.register(m, { vapidKey: CLAVE_AVISOS, serviceWorkerRegistration: reg });
    fid = ultimoFid;
    if (!fid) throw new Error('Firebase no devolvió el registro del teléfono');
  }
  localStorage.setItem(LLAVE_AVISOS, fid);
  return { escrito: setDoc(doc(db, 'avisos', fid), { uid: yo.uid, nombre: yo.nombre, dispositivo: dispositivo(), actualizado: serverTimestamp() }) };
}

// Al abrir la app: si los avisos estaban activos, se refresca el registro; si quitaron el permiso, se borra.
export async function refrescarAvisos(yo) {
  const fid = localStorage.getItem(LLAVE_AVISOS);
  if (!fid || estadoAvisos() === 'sin-clave' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') { await apagarAvisos(); return; }
  const { escrito } = await activarAvisos(yo);
  escrito.catch(() => {});
}

export async function apagarAvisos() {
  const fid = localStorage.getItem(LLAVE_AVISOS);
  localStorage.removeItem(LLAVE_AVISOS);
  const tareas = [];
  if (fid) tareas.push(deleteDoc(doc(db, 'avisos', fid)));
  if (!EMU && CLAVE_AVISOS) tareas.push(cargarMensajeria().then(({ M, m }) => M.unregister(m)));
  await Promise.allSettled(tareas.map(t => conLimite(t, 4000)));
}
