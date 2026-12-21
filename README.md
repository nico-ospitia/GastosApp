# Cuentas claras

Libreta de cuentas entre dos personas: quien compra anota los **cargos** (con la foto de la factura) y mamá anota los **abonos** (con el comprobante de la transferencia). La app lleva el saldo del día.

- Página: GitHub Pages, publicada por `.github/workflows/pages.yml` en cada push a `main`.
- Cuenta, movimientos y fotos: Firebase, plan gratis (Authentication con correo y clave, y Firestore).
- Lectura del monto en la foto: en el teléfono, con [Tesseract.js](https://github.com/naptha/tesseract.js) desde jsDelivr. No cuesta nada.
- Se instala como app (manifest y service worker) y funciona sin señal: lo anotado se envía cuando vuelve la conexión.
- Avisos al teléfono (opcional): cuando una persona anota un movimiento, a la otra le llega un aviso. Usa Firebase Cloud Messaging y una Cloud Function, que piden el plan Blaze (de pago por uso, pero este uso cabe en la cuota gratis).

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `index.html` | La página y su estilo de libreta de ahorros. |
| `app.js` | Pantallas, saldo, formulario y lectura de fotos. |
| `nube.js` | Firebase: entrar, crear cuenta, movimientos y fotos. |
| `lector.js` | Encuentra el monto, el tipo y la fecha en el texto de la foto. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Instalación y uso sin señal. |
| `firestore.rules` | Copia de las reglas de seguridad (con correos de ejemplo). |
| `functions/` | La Cloud Function `avisarMovimiento`: cuando se crea un movimiento, avisa a los teléfonos de la otra persona. |
| `firebase.json`, `.firebaserc` | Para publicar la función con `firebase deploy --only functions`. No tocan las reglas. |

## Seguridad

La configuración de Firebase en `nube.js` no es secreta: Firebase la diseñó para ir en la página. Lo que protege los datos son las reglas de Firestore: solo dejan leer y escribir a los correos anotados en ellas, y solo después de confirmar el correo. Los correos reales viven en Firebase, no en este repositorio.

## Avisos

Cada teléfono que activa los avisos guarda un documento en la colección `avisos` (su identificador de Firebase Cloud Messaging, de quién es y qué teléfono es). La función `avisarMovimiento` se dispara con cada documento nuevo en `movs` y manda el aviso a los teléfonos de la otra persona; si un teléfono ya no existe, borra su documento. Las reglas actuales ya cubren `avisos`, porque dejan a los dos correos leer y escribir cualquier documento.

Para encenderlos:

1. En la consola de Firebase, pasar el proyecto al plan **Blaze** y poner una alerta de presupuesto.
2. En *Configuración del proyecto → Cloud Messaging → Certificados push web*, generar el par de claves y copiar la clave pública en `CLAVE_AVISOS`, en `nube.js`. Mientras esté vacía, la app no ofrece avisos.
3. Publicar la función, por ejemplo desde Cloud Shell:

   ```bash
   git clone https://github.com/nico-ospitia/GastosApp.git && cd GastosApp && npx -y firebase-tools@latest deploy --only functions --project cuentas-claras-46fbd --force
   ```

   `--force` deja programada la limpieza de las imágenes viejas de la función, para que no ocupen espacio.
4. En cada teléfono: abrir la app y tocar **Activar avisos**. En iPhone hace falta haber agregado la app a la pantalla de inicio.

Los avisos de la función se ven en *Cloud Functions → avisarMovimiento → Registros*.

## Probar

```bash
node tests/lector.test.js
node tests/avisos.test.js
```
