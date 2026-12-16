/* Cuentas claras · lector
   Lee el monto, el tipo y la fecha de la foto de una factura o de un comprobante.
   Todo pasa en el teléfono con Tesseract.js (desde jsDelivr): no cuesta nada.
   La primera vez baja el archivo de español (2 MB); después queda guardado en el teléfono. */
(function (root) {
  'use strict';
  var L = {};

  /* ---------- números en pesos ---------- */
  L.fmt = function (n) {
    return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };

  var UNI = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce',
    'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno',
    'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  var DEC = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  var CEN = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos',
    'ochocientos', 'novecientos'];

  // 0..999, con "uno" completo (el apócope se hace al final)
  function hasta999(n) {
    if (n === 100) return 'cien';
    var c = Math.floor(n / 100), r = n % 100, out = [];
    if (c) out.push(CEN[c]);
    if (r) {
      if (r < 30) out.push(UNI[r]);
      else out.push(DEC[Math.floor(r / 10)] + (r % 10 ? ' y ' + UNI[r % 10] : ''));
    }
    return out.join(' ');
  }
  // "uno" -> "un" delante de mil, millón(es) y pesos; "veintiuno" -> "veintiún"
  function apocope(s) {
    return s.replace(/veintiuno$/, 'veintiún').replace(/(^|\s)uno$/, '$1un');
  }

  L.enLetras = function (n) {
    n = Math.round(Math.abs(n));
    if (!n) return 'Cero pesos';
    if (n > 999999999) return '';
    var mill = Math.floor(n / 1e6), miles = Math.floor(n / 1000) % 1000, resto = n % 1000, out = [];
    if (mill) out.push(mill === 1 ? 'un millón' : apocope(hasta999(mill)) + ' millones');
    if (miles) out.push(miles === 1 ? 'mil' : apocope(hasta999(miles)) + ' mil');
    if (resto) out.push(hasta999(resto));
    var txt = apocope(out.join(' '));
    txt += (!miles && !resto) ? ' de pesos' : (n === 1 ? ' peso' : ' pesos');
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  };

  /* ---------- texto ---------- */
  function sinTildes(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  // Confusiones típicas del OCR dentro de una cifra: O→0, I/l→1, S→5, B→8.
  function arreglarCifras(s) {
    return s.replace(/[$\dOoIlSB][$\dOoIlSB.,]{2,}/g, function (tok) {
      var dig = (tok.match(/\d/g) || []).length;
      if (!dig) return tok;
      var fix = tok.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
      var limpio = fix.replace(/^\$/, '');
      var forma = /^\d{1,3}([.,]\d{3})+([.,]\d{2})?[.,]?$/.test(limpio) || (/^\d+$/.test(limpio) && dig >= limpio.length - 1);
      return forma ? fix : tok;
    });
  }
  function normalizar(s) {
    return arreglarCifras(sinTildes(s))
      .replace(/([A-Z])l(?=[A-Z])/g, '$1I')          // EFECTlVO -> EFECTIVO
      .toUpperCase()
      .replace(/([A-Z])0(?=[A-Z]|\b)/g, '$1O')       // MERCAD0 -> MERCADO
      .replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  L.normalizar = normalizar;

  /* ---------- el monto ---------- */
  var RE_MONTO = /(\$|COP)?\s?(\d{1,3}(?:[.,] ?\d{3})+|\d+)(?:[.,](\d{2}))?(?!\d)/g;
  var KW_TOTAL_FUERTE = /\b(TOTAL A PAGAR|VALOR A PAGAR|NETO A PAGAR|TOTAL FACTURA|GRAN TOTAL|VALOR TOTAL|TOTAL VENTA|TOTAL COMPRA|TOTAL PAGADO|TOTAL NETO|A PAGAR)\b/;
  var KW_TOTAL = /\bT[O0]T[A4][L1I]\b/;
  var KW_TRANSF = /\b(VALOR|MONTO|CUANTO|ENVIASTE|TRANSFERISTE|PASASTE|ENVIADO|TRANSFERIDO|IMPORTE|PAGASTE)\b/;
  var KW_FUERA = [
    /\bSUB\s?-?\s?T[O0]T[A4]L/,
    /\bT[O0]T[A4]L\s+(DE\s+)?(IVA|IMPUESTOS?|ITEMS?|ARTICULOS?|UNIDADES|PRODUCTOS|DESCUENTOS?|AHORRO|PUNTOS|LINEAS|REFERENCIAS|CANT|CANTIDAD)\b/,
    /\b(EFECTIVO|CAMBIO|VUELTOS?|VUELTAS|RECIBIDO|RECIBE|PAGO CON|PAGA CON|PAGADO CON)\b/,
    /\b(SALDO|DISPONIBLE|COSTO|COMISION|CUOTA|GMF|4 ?X ?1000|INTERESES?)\b/,
    /\b(DESCUENTOS?|AHORRO|AHORRASTE|DCTO|DTO)\b/,
    /\b(PROPINA|REDONDEO|DONACION|DONASTE|PUNTOS)\b/,
    /\b(BASE|IMPOCONSUMO|ICO)\b/
  ];
  var KW_IVA = /\b(IVA|IMPUESTO|INC)\b/;
  var KW_PAGAR = /\bPAGAR\b/;
  var KW_ID = /\b(NIT|TEL|TELEFONO|CEL|CELULAR|NO|NRO|NUM|NUMERO|REF|REFERENCIA|CUENTA|CTA|AUTORIZACION|APROBACION|RECIBO|FACTURA|RESOLUCION|CODIGO|COD|CC|CEDULA|DOCUMENTO|CAJA|CAJERO|TURNO|PLU|EAN|LLAVE|CONSECUTIVO|TRANSACCION|COMPROBANTE|DIAN|PIN|NEQUI)\b/;

  function marcas(t) {
    var fuera = KW_FUERA.some(function (r) { return r.test(t); });
    return {
      fuerte: KW_TOTAL_FUERTE.test(t),
      total: KW_TOTAL.test(t) || KW_TOTAL_FUERTE.test(t),
      transf: KW_TRANSF.test(t),
      fuera: fuera,
      iva: KW_IVA.test(t) && !KW_PAGAR.test(t),
      id: KW_ID.test(t)
    };
  }

  function montosDe(t) {
    var out = [], m;
    RE_MONTO.lastIndex = 0;
    while ((m = RE_MONTO.exec(t))) {
      var inicio = m.index + m[0].search(/\d/), fin = m.index + m[0].length;
      var antes = t.charAt(inicio - 1), despues = t.charAt(fin);
      var main = m[2], dolar = !!m[1];
      // pegado a letras o cifras (códigos), o parte de una fecha u hora
      if (!dolar && /[A-Z0-9]/.test(antes)) continue;
      if (/[\/:]/.test(antes) || /[\/:]/.test(despues) || (/-/.test(despues) && /\d/.test(t.charAt(fin + 1)))) continue;
      var conPunto = /[.,]/.test(main);
      var digitos = main.replace(/[.,\s]/g, '');
      if (!conPunto && digitos.length > 7) continue;
      if (!conPunto && digitos.length === 4 && /^(19|20)\d\d$/.test(digitos) && !dolar) continue; // años
      var v = parseInt(digitos, 10);
      if (!(v >= 100 && v <= 50000000)) continue;
      out.push({ valor: v, dolar: dolar, conPunto: conPunto, centavos: m[3] != null });
    }
    return out;
  }

  // lineas: textos tal cual los entrega el OCR. Devuelve el mejor monto y su línea.
  L.buscarMonto = function (lineas) {
    var N = lineas.map(normalizar);
    var M = N.map(marcas);
    var C = N.map(montosDe);
    var cands = [];
    N.forEach(function (t, i) {
      var f = M[i], p = i > 0 ? M[i - 1] : null;
      var etiquetaArriba = !f.total && !f.transf && p && (p.total || p.transf) && !p.fuera && C[i - 1].length === 0;
      C[i].forEach(function (c) {
        var s = 0;
        if (!c.conPunto && !c.dolar && !(f.total || f.transf || etiquetaArriba)) return;
        if (c.dolar) s += 3;
        if (c.conPunto) s += 2;
        if (c.centavos) s += 1;
        if (f.fuera) s -= 20;
        else {
          if (f.fuerte) s += 12; else if (f.total) s += 10;
          if (f.transf) s += 9;
          if (f.iva) s -= 20;
          if (f.id && !(f.total || f.transf) && !c.dolar) s -= 8;
          if (etiquetaArriba) s += 7;
        }
        cands.push({ valor: c.valor, linea: i, puntos: s });
      });
    });
    if (!cands.length) return { monto: null, linea: -1, confianza: 'ninguna', otros: [] };
    var max = Math.max.apply(null, cands.map(function (c) { return c.valor; }));
    cands.forEach(function (c) { c.orden = c.puntos + 1.5 * c.valor / max; });
    cands.sort(function (a, b) { return b.orden - a.orden; });
    var mejor = cands[0];
    var confianza = mejor.puntos >= 9 ? 'alta' : mejor.puntos >= 2 ? 'media' : 'baja';
    if (mejor.puntos < 0) return { monto: null, linea: -1, confianza: 'ninguna', otros: [] };
    var vistos = {}, otros = [];
    vistos[mejor.valor] = 1;
    cands.forEach(function (c) {
      if (otros.length < 3 && !vistos[c.valor] && c.puntos > -10 && c.valor >= 500) { vistos[c.valor] = 1; otros.push(c.valor); }
    });
    return { monto: mejor.valor, linea: mejor.linea, confianza: confianza, puntos: mejor.puntos, otros: otros };
  };

  /* ---------- compra o abono ---------- */
  var ABONO = [[/TRANSFERENCIA|TRANSFERISTE|TRANSFERIDO|TRANSFERIR/, 3], [/ENVIO REALIZADO|ENVIASTE|ENVIADO|\bENVIO\b/, 3],
    [/PASASTE/, 3], [/\bNEQUI\b/, 2], [/DAVIPLATA/, 2], [/\bBRE-? ?B\b/, 3], [/\bLLAVE\b/, 2],
    [/DESTINO|DESTINATARIO/, 2], [/EXITOSA|EXITOSO/, 1], [/\bPSE\b/, 2], [/CONSIGNACION/, 3], [/\bPARA\b/, 1],
    [/BANCOLOMBIA|DAVIVIENDA|BBVA|BANCO DE BOGOTA|SCOTIABANK|COLPATRIA|AV VILLAS|CAJA SOCIAL|ITAU|\bLULO\b|\bNU\b/, 1],
    [/COMPROBANTE/, 1]];
  var COMPRA = [[/FACTURA/, 3], [/\bNIT\b/, 2], [/\bIVA\b/, 2], [/SUB ?-?TOTAL/, 3], [/\bCAJER[OA]?\b|\bCAJA\b/, 2],
    [/\bITEMS?\b|\bCANT(IDAD)?\b|\bUND\b|\bUNID\b|\bKG\b|\bLB\b|\bPLU\b|\bGR\b/, 2], [/TIQUETE|TICKET|\bPOS\b/, 2],
    [/\bDIAN\b|RESOLUCION|REGIMEN/, 2], [/EFECTIVO|\bCAMBIO\b/, 2], [/\bCOMPRA\b/, 3],
    [/REDEBAN|CREDIBANCO|DATAFONO|APROBACION/, 2], [/\bVENTA\b/, 1],
    [/DROGUERIA|SUPERMERCADO|MERCADO|TIENDA|ALMACEN|PANADERIA|CARNICERIA|FRUVER|FRUTAS|VERDURAS/, 2], [/\bTOTAL\b/, 1]];

  L.adivinarTipo = function (texto) {
    var t = normalizar(texto), a = 0, c = 0;
    ABONO.forEach(function (k) { if (k[0].test(t)) a += k[1]; });
    COMPRA.forEach(function (k) { if (k[0].test(t)) c += k[1]; });
    return a - c >= 2 ? 'abono' : c - a >= 2 ? 'compra' : null;
  };

  /* ---------- concepto ---------- */
  var TIENDAS = [['PLAZA DE MERCADO', 'Plaza de mercado'], ['D1', 'D1'], ['ARA', 'Ara'], ['EXITO', 'Éxito'],
    ['OLIMPICA', 'Olímpica'], ['CARULLA', 'Carulla'], ['JUMBO', 'Jumbo'], ['METRO', 'Metro'], ['ALKOSTO', 'Alkosto'],
    ['MAKRO', 'Makro'], ['ISIMO', 'Ísimo'], ['OXXO', 'Oxxo'], ['FARMATODO', 'Farmatodo'], ['CRUZ VERDE', 'Cruz Verde'],
    ['LOCATEL', 'Locatel'], ['COLSUBSIDIO', 'Colsubsidio'], ['CAFAM', 'Cafam'], ['SURTIMAX', 'Surtimax'],
    ['SUPER INTER', 'Super Inter'], ['PRICESMART', 'PriceSmart'], ['DOLLARCITY', 'Dollarcity'], ['FRUVER', 'Fruver'],
    ['DROGUERIA', 'Droguería'], ['PANADERIA', 'Panadería'], ['CARNICERIA', 'Carnicería'],
    ['SUPERMERCADO', 'Supermercado'], ['MINIMERCADO', 'Minimercado'], ['MERCADO', 'Mercado']];
  var BANCOS = [['NEQUI', 'Nequi'], ['DAVIPLATA', 'Daviplata'], ['BRE-B', 'Bre-B'], ['BREB', 'Bre-B'],
    ['BANCOLOMBIA', 'Bancolombia'], ['DAVIVIENDA', 'Davivienda'], ['BBVA', 'BBVA'], ['NU', 'Nu']];
  var NO_NOMBRE = /FACTURA|NIT|BIENVENID|GRACIAS|TEL|DIRECCION|CALLE|CARRERA|\bCRA\b|\bCL\b|\bAV\b|REGIMEN|RESOLUCION|FECHA|HORA|CLIENTE|CAJA|VENTA|POS|DIAN|IVA/;

  function titulo(s) {
    return s.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(De|Del|La|Las|Los|El|Y|E)\b/g, function (w) { return w.toLowerCase(); })
      .replace(/^./, function (c) { return c.toUpperCase(); });
  }

  L.adivinarConcepto = function (lineas, tipo) {
    var todo = ' ' + lineas.map(normalizar).join(' \n ') + ' ';
    var hay = function (palabra) { return new RegExp('(^|[^A-Z0-9])' + palabra.replace(/[-]/g, '\\-') + '([^A-Z0-9]|$)').test(todo); };
    var i;
    if (tipo === 'abono') {
      for (i = 0; i < BANCOS.length; i++) if (hay(BANCOS[i][0])) return 'Transferencia ' + BANCOS[i][1];
      return 'Transferencia';
    }
    for (i = 0; i < TIENDAS.length; i++) if (hay(TIENDAS[i][0])) return TIENDAS[i][1];
    var primeras = lineas.slice(0, 4).map(function (l) { return sinTildes(l).trim(); });
    for (i = 0; i < primeras.length; i++) {
      var l = primeras[i], letras = (l.match(/[A-Za-z]/g) || []).length;
      if (letras >= 4 && letras / l.replace(/\s/g, '').length >= 0.75 && !NO_NOMBRE.test(l.toUpperCase())) {
        return titulo(l.replace(/[^A-Za-z ]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 26).trim();
      }
    }
    return 'Compra';
  };

  /* ---------- fecha ---------- */
  var MES = { ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12 };
  function iso(y, m, d) { return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }

  // hoy: 'AAAA-MM-DD' local. Solo acepta fechas de los últimos 120 días.
  L.adivinarFecha = function (texto, hoy) {
    var t = normalizar(texto), hallada = [], m;
    var re1 = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/g;
    while ((m = re1.exec(t))) hallada.push([+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]]);
    var re2 = /\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g;
    while ((m = re2.exec(t))) hallada.push([+m[1], +m[2], +m[3]]);
    var re3 = /\b(\d{1,2})\s*(?:DE\s+)?(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SET|OCT|NOV|DIC)[A-Z]*\.?\s*(?:DE\s+|DEL\s+)?(\d{4})\b/g;
    while ((m = re3.exec(t))) hallada.push([+m[3], MES[m[2]], +m[1]]);
    var h = hoy.split('-').map(Number), fh = new Date(h[0], h[1] - 1, h[2]);
    for (var i = 0; i < hallada.length; i++) {
      var y = hallada[i][0], mm = hallada[i][1], d = hallada[i][2];
      if (mm < 1 || mm > 12 || d < 1 || d > 31) continue;
      var f = new Date(y, mm - 1, d);
      if (f.getMonth() !== mm - 1) continue;
      var dias = (fh - f) / 864e5;
      if (dias >= 0 && dias <= 120) return iso(y, mm, d);
    }
    return null;
  };

  L.analizar = function (lineas, hoy) {
    var texto = lineas.join('\n');
    var r = L.buscarMonto(lineas);
    r.tipo = L.adivinarTipo(texto);
    r.concepto = L.adivinarConcepto(lineas, r.tipo || 'compra');
    r.conceptoAbono = L.adivinarConcepto(lineas, 'abono');
    r.conceptoCompra = L.adivinarConcepto(lineas, 'compra');
    r.fecha = hoy ? L.adivinarFecha(texto, hoy) : null;
    return r;
  };

  /* ---------- la foto (solo en el navegador) ---------- */
  L.cargarImagen = function (archivo) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('imagen')); };
      img.src = url;
    });
  };

  // Media local sobre una copia 4 veces más pequeña: estima el "papel" para quitar sombras.
  function fondoSuave(gris, W, H, radio) {
    var k = 4, w = Math.ceil(W / k), h = Math.ceil(H / k), chico = new Float32Array(w * h), cuenta = new Float32Array(w * h);
    var x, y, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { i = ((y / k) | 0) * w + ((x / k) | 0); chico[i] += gris[y * W + x]; cuenta[i]++; }
    for (i = 0; i < chico.length; i++) chico[i] /= cuenta[i];
    var r = Math.max(2, Math.round(radio / k)), I = new Float64Array((w + 1) * (h + 1));
    for (y = 1; y <= h; y++) { var fila = 0; for (x = 1; x <= w; x++) { fila += chico[(y - 1) * w + x - 1]; I[y * (w + 1) + x] = I[(y - 1) * (w + 1) + x] + fila; } }
    var media = new Float32Array(w * h);
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        media[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      }
    }
    return function (X, Y) { return media[Math.min(h - 1, (Y / k) | 0) * w + Math.min(w - 1, (X / k) | 0)]; };
  }

  // modo 'parejo' quita sombras (fotos de papel); 'gris' solo pasa a gris (pantallazos).
  L.prepararImagen = function (img, modo) {
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, largo = Math.max(W0, H0);
    var k = largo > 2000 ? 2000 / largo : largo < 1100 ? Math.min(2, 1400 / largo) : 1;
    var W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k));
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.drawImage(img, 0, 0, W, H);
    var im = g.getImageData(0, 0, W, H), d = im.data, n = W * H, gris = new Float32Array(n), suma = 0, i, j;
    for (i = 0, j = 0; i < n; i++, j += 4) { gris[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]; suma += gris[i]; }
    if (suma / n < 110) for (i = 0; i < n; i++) gris[i] = 255 - gris[i]; // modo oscuro: letras claras sobre negro
    var fondo = modo === 'parejo' ? fondoSuave(gris, W, H, Math.min(W, H) / 20) : null;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      i = y * W + x; j = i * 4;
      var v = fondo ? gris[i] / Math.max(24, fondo(x, y)) * 240 : gris[i];
      v = v > 255 ? 255 : v < 0 ? 0 : v;
      d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c;
  };

  /* ---------- el motor ---------- */
  // Tesseract.js 7.0.0 (código abierto, Apache-2.0) y su archivo de español se cargan desde jsDelivr.
  // Tesseract guarda el archivo de español en el teléfono (IndexedDB) y no lo vuelve a bajar.
  L.CDN = 'https://cdn.jsdelivr.net/npm/';
  L.IDIOMA = L.CDN + '@tesseract.js-data/spa@1.0.0/4.0.0_best_int';
  // integridad (SRI) de tesseract.js@7.0.0/dist/tesseract.min.js
  L.INTEGRIDAD = 'sha384-2BQ3U3OdKOb0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM';

  var motor = null, oyente = null;
  function avisar(x) { if (oyente) try { oyente(x); } catch (e) { /* nada */ } }

  function cargarScript(src, integridad) {
    return new Promise(function (ok, mal) {
      var s = document.createElement('script');
      if (integridad) { s.integrity = integridad; s.crossOrigin = 'anonymous'; }
      s.src = src; s.onload = ok; s.onerror = function () { s.remove(); mal(new Error('script')); };
      document.head.appendChild(s);
    });
  }

  L.preparar = function () {
    if (motor) return motor;
    motor = (async function () {
      avisar({ etapa: 'motor', p: 0 });
      if (!root.Tesseract) await cargarScript(L.CDN + 'tesseract.js@7.0.0/dist/tesseract.min.js', L.INTEGRIDAD);
      var w = await root.Tesseract.createWorker('spa', 1, {
        workerPath: L.CDN + 'tesseract.js@7.0.0/dist/worker.min.js',
        corePath: L.CDN + 'tesseract.js-core@7.0.0',
        langPath: L.IDIOMA,
        logger: function (m) { if (m && m.status) avisar({ etapa: m.status, p: m.progress }); },
        errorHandler: function (e) { if (root.console) console.warn('lector:', e); }
      });
      await w.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '300' });
      avisar({ etapa: 'listo', p: 1 });
      return w;
    })();
    motor.catch(function () { motor = null; });
    return motor;
  };

  function lineasDe(data) {
    var out = [];
    (data.blocks || []).forEach(function (b) {
      (b.paragraphs || []).forEach(function (p) {
        (p.lines || []).forEach(function (l) { out.push({ texto: String(l.text || '').replace(/\s+$/, ''), caja: l.bbox || null }); });
      });
    });
    if (!out.length && data.text) data.text.split('\n').forEach(function (t) { out.push({ texto: t, caja: null }); });
    return out;
  }

  async function pasada(w, img, modo, hoy) {
    var lienzo = L.prepararImagen(img, modo);
    var res = await w.recognize(lienzo, {}, { text: true, blocks: true });
    var lineas = lineasDe(res.data);
    var r = L.analizar(lineas.map(function (l) { return l.texto; }), hoy);
    var caja = r.linea >= 0 && lineas[r.linea] ? lineas[r.linea].caja : null;
    r.caja = caja ? { x: caja.x0 / lienzo.width, y: caja.y0 / lienzo.height, w: (caja.x1 - caja.x0) / lienzo.width, h: (caja.y1 - caja.y0) / lienzo.height } : null;
    r.texto = res.data.text || '';
    r.modo = modo;
    return r;
  }

  // Lee una foto. prog recibe {etapa, p}. Devuelve {monto, tipo, concepto, fecha, caja, confianza, otros, texto}.
  L.leer = async function (archivo, hoy, prog) {
    oyente = prog || null;
    var img = archivo instanceof Blob ? await L.cargarImagen(archivo) : archivo;
    var w = await L.preparar();
    var pantallazo = /png/i.test(archivo && archivo.type || '');
    var primero = pantallazo ? 'gris' : 'parejo', segundo = pantallazo ? 'parejo' : 'gris';
    avisar({ etapa: 'leyendo', p: 0 });
    var r = await pasada(w, img, primero, hoy);
    if (r.confianza !== 'alta') {
      avisar({ etapa: 'otra', p: 0 });
      var r2 = await pasada(w, img, segundo, hoy);
      var p1 = r.monto == null ? -99 : r.puntos, p2 = r2.monto == null ? -99 : r2.puntos;
      if (p2 > p1) r = r2;
    }
    oyente = null;
    if (img !== archivo && /^blob:/.test(img.src)) URL.revokeObjectURL(img.src);
    return r;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  else root.Lector = L;
})(typeof self !== 'undefined' ? self : this);
