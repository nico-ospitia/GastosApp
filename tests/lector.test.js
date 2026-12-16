// Pruebas del lector con textos como los que devuelve el OCR (limpios y con errores típicos).
const L = require('../lector.js');
const assert = require('assert');
let ok = 0, fallas = 0;
function caso(nombre, texto, esperado) {
  const lineas = texto.split('\n');
  const r = L.analizar(lineas, '2026-12-16');
  const errores = [];
  if ('monto' in esperado && r.monto !== esperado.monto) errores.push(`monto ${r.monto} ≠ ${esperado.monto}`);
  if ('tipo' in esperado && r.tipo !== esperado.tipo) errores.push(`tipo ${r.tipo} ≠ ${esperado.tipo}`);
  if ('concepto' in esperado && r.concepto !== esperado.concepto) errores.push(`concepto "${r.concepto}" ≠ "${esperado.concepto}"`);
  if ('fecha' in esperado && r.fecha !== esperado.fecha) errores.push(`fecha ${r.fecha} ≠ ${esperado.fecha}`);
  if ('confianza' in esperado && r.confianza !== esperado.confianza) errores.push(`confianza ${r.confianza} ≠ ${esperado.confianza}`);
  if (errores.length) { fallas++; console.log('FALLA', nombre, '→', errores.join('; '), '| otros', r.otros); }
  else { ok++; }
}

caso('factura plaza', `PLAZA DE MERCADO
NIT 900.123.456-7
FACTURA POS No. 1234
14/12/2026 10:15
TOMATE 4.200
PAPA 6.800
BANANO 3.100
AGUACATE X2 7.000
CEBOLLA 3.400
LIMON 2.800
SUBTOTAL 27.300
IVA 0
TOTAL 27.300
EFECTIVO 30.000
CAMBIO 2.700`, { monto: 27300, tipo: 'compra', concepto: 'Plaza de mercado', fecha: '2026-12-14', confianza: 'alta' });

caso('factura con OCR sucio', `PLAZA DE MERCAD0
NlT 900.123.456-7
14/12/2026
TOMATE 4.2O0
PAPA 6.8O0
SUBT0TAL 27.3O0
T0TAL 27.3O0
EFECTlVO 3O.000
CAMBlO 2.7O0`, { monto: 27300, tipo: 'compra' });

caso('supermercado total a pagar con descuento', `ALMACENES EXITO S.A.
NIT 890.900.608-9
FACTURA ELECTRONICA DE VENTA
LECHE ENTERA 1L        4.950
PAN TAJADO             6.300
HUEVOS X30            18.900
ARROZ 5KG             21.400
TOTAL ITEMS 4
SUBTOTAL              51.550
DESCUENTO             -3.000
IVA                    1.120
TOTAL A PAGAR $       48.550
TARJETA DEBITO        48.550`, { monto: 48550, tipo: 'compra', concepto: 'Éxito' });

caso('datáfono', `REDEBAN
DROGUERIA LA ECONOMIA
COMPRA
TARJETA DEBITO **** 1234
APROBACION 654321
RECIBO 000123
TOTAL $ 38.900`, { monto: 38900, tipo: 'compra', concepto: 'Droguería' });

caso('nequi', `Envío realizado
Para
JUAN PEREZ
¿Cuánto?
$ 150.000,00
Número Nequi
300 123 4567
Fecha
5 de diciembre de 2026 a las 10:32 a. m.
Referencia
M12345678
¿De dónde salió la plata?
Disponible`, { monto: 150000, tipo: 'abono', concepto: 'Transferencia Nequi', fecha: '2026-12-05', confianza: 'alta' });

caso('bancolombia', `¡Transferencia exitosa!
Comprobante No. 0000012345
05 dic 2026 - 10:32 a. m.
Producto origen
Ahorros
*1234
Producto destino
Ahorros Bancolombia
*5678
Valor de la transferencia
$ 150.000,00
Costo de la transferencia
$ 0,00`, { monto: 150000, tipo: 'abono', concepto: 'Transferencia Bancolombia', fecha: '2026-12-05' });

caso('bancolombia costo con valor', `Transferencia exitosa
Valor enviado $ 80.000,00
Costo de la transferencia $ 7.300,00
Saldo disponible $ 1.250.000,00`, { monto: 80000, tipo: 'abono' });

caso('daviplata', `¡Listo! Pasaste plata
$150.000
a 300 123 4567
Daviplata
Costo $0`, { monto: 150000, tipo: 'abono', concepto: 'Transferencia Daviplata' });

caso('bre-b', `Transferencia Bre-B
Enviaste
$ 200.000
Llave @mama
Fecha 10/12/2026`, { monto: 200000, tipo: 'abono', concepto: 'Transferencia Bre-B', fecha: '2026-12-10' });

caso('pantallazo correo banco', `Bancolombia le informa compra por $96.500 en ARA el 02/12/2026`, { monto: 96500, tipo: 'compra', concepto: 'Ara' });

caso('sin total, solo precios', `TIENDA DONDE PEPE
arroz 3.500
panela 2.800
aceite 12.400`, { monto: 12400, confianza: 'media' });

caso('total en la línea de abajo', `TOTAL
27.300`, { monto: 27300 });

caso('nada legible', `l1l1 ...
~~~`, { monto: null, confianza: 'ninguna' });

caso('formato americano', `TOTAL 27,300.00`, { monto: 27300 });

caso('signo pegado', `TOTAL $27.300`, { monto: 27300 });

caso('nit no es monto', `NIT 901234567
TOTAL 12.000`, { monto: 12000 });

// letras
const L2 = L.enLetras;
const letras = [[27300, 'Veintisiete mil trescientos pesos'], [150000, 'Ciento cincuenta mil pesos'], [125000, 'Ciento veinticinco mil pesos'],
  [1000, 'Mil pesos'], [21000, 'Veintiún mil pesos'], [1, 'Un peso'], [21, 'Veintiún pesos'], [100, 'Cien pesos'], [101, 'Ciento un pesos'],
  [1000000, 'Un millón de pesos'], [2000000, 'Dos millones de pesos'], [1500000, 'Un millón quinientos mil pesos'], [31000, 'Treinta y un mil pesos'],
  [96500, 'Noventa y seis mil quinientos pesos'], [200100, 'Doscientos mil cien pesos'], [0, 'Cero pesos']];
for (const [n, t] of letras) { if (L2(n) !== t) { fallas++; console.log('FALLA letras', n, '→', L2(n), '≠', t); } else ok++; }
for (const [n, t] of [[27300, '27.300'], [1250000, '1.250.000'], [500, '500'], [-14600, '14.600']]) { if (L.fmt(n) !== t) { fallas++; console.log('FALLA fmt', n, L.fmt(n)); } else ok++; }
console.log(`${ok} bien, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
