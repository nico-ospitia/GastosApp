# Cuentas claras

Libreta de cuentas entre dos personas: quien compra anota los **cargos** (con la foto de la factura) y mamá anota los **abonos** (con el comprobante de la transferencia). La app lleva el saldo del día.

- Página: GitHub Pages, publicada por `.github/workflows/pages.yml` en cada push a `main`.
- Cuenta, movimientos y fotos: Firebase, plan gratis (Authentication con correo y clave, y Firestore).
- Lectura del monto en la foto: en el teléfono, con [Tesseract.js](https://github.com/naptha/tesseract.js) desde jsDelivr. No cuesta nada.
- Se instala como app (manifest y service worker) y funciona sin señal: lo anotado se envía cuando vuelve la conexión.
- Avisos al teléfono: quedaron guardados, sin publicar, en la rama `avisos` (con los pasos en su README). Piden pasar Firebase al plan Blaze.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `index.html` | La página y su estilo de libreta de ahorros. |
| `app.js` | Pantallas, saldo, formulario y lectura de fotos. |
| `nube.js` | Firebase: entrar, crear cuenta, movimientos y fotos. |
| `lector.js` | Encuentra el monto, el tipo y la fecha en el texto de la foto. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Instalación y uso sin señal. |
| `firestore.rules` | Copia de las reglas de seguridad (con correos de ejemplo). |

## Seguridad

La configuración de Firebase en `nube.js` no es secreta: Firebase la diseñó para ir en la página. Lo que protege los datos son las reglas de Firestore: solo dejan leer y escribir a los correos anotados en ellas, y solo después de confirmar el correo. Los correos reales viven en Firebase, no en este repositorio.

## Probar

```bash
node tests/lector.test.js
```
