// Dueña: Katia · HU-11 Generar contrato de renta (Sprint 3)
// Contrato en PDF de una cotización Aceptada: folio, datos del cliente, equipos, fechas,
// municipio y dirección de entrega, total con IVA, cláusulas y firmas.
// Usa las mismas piezas que el PDF de la cotización (pdf-cotizacion.js).
import { dinero } from '../../compartido/formato.js';
import {
  COLOR, MARGEN, texto, diaLargo, membrete, tablaEquipos, totales, asegurarEspacio, generarPdf,
} from './pdf-cotizacion.js';

// COT-0048 -> CTR-0048
export const folioContrato = (folio) => texto(folio).replace(/^COT-/, 'CTR-');

export function clausulas(cotizacion) {
  return [
    ['Objeto', 'El ARRENDADOR da en renta al ARRENDATARIO los equipos de la tabla anterior, por las fechas indicadas en cada uno, para usarse en la dirección de entrega.'],
    ['Precio', `El ARRENDATARIO pagará ${dinero(cotizacion.total)} con IVA incluido, que incluye la renta y el envío según la cotización ${texto(cotizacion.folio)}.`],
    ['Entrega y devolución', 'El ARRENDADOR entrega los equipos en la dirección indicada y los recoge al terminar cada periodo. Si se necesitan más días, se cotizan aparte.'],
    ['Uso del equipo', 'Los equipos se usan solo en la obra indicada y por personal capacitado. No se pueden mover a otro lugar ni subarrendar sin permiso del ARRENDADOR.'],
    ['Daños', 'Los daños por mal uso o negligencia los cubre el ARRENDATARIO. Las fallas por desgaste normal las atiende el ARRENDADOR.'],
    ['Carta responsiva', 'Al recibir cada equipo, el ARRENDATARIO firma la carta responsiva con el estado en que lo recibe.'],
  ];
}

function camposParte(parte) {
  return [
    ['Nombre o razón social', parte.nombreFiscal],
    ['RFC', parte.rfc],
    ['Domicilio para el contrato', parte.domicilio],
    ['Quien firma', parte.firmante],
  ];
}

function alturaTarjeta(doc, parte, ancho) {
  doc.font('Helvetica').fontSize(9);
  return 47 + camposParte(parte).reduce(
    (alto, [, valor]) => alto + 14 + doc.heightOfString(texto(valor), { width: ancho - 26, lineGap: 2 }) + 6, 0,
  );
}

function tarjetaParte(doc, rotulo, parte, x, y, ancho, alto) {
  doc.roundedRect(x, y, ancho, alto, 9).fill(COLOR.fondo);
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR.naranja)
    .text(rotulo, x + 13, y + 13, { width: ancho - 26 });
  let actual = y + 37;
  for (const [etiqueta, valor] of camposParte(parte)) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR.tenue)
      .text(etiqueta.toUpperCase(), x + 13, actual, { width: ancho - 26 });
    actual += 14;
    doc.font('Helvetica').fontSize(9).fillColor(COLOR.tinta)
      .text(texto(valor), x + 13, actual, { width: ancho - 26, lineGap: 2 });
    actual += doc.heightOfString(texto(valor), { width: ancho - 26, lineGap: 2 }) + 6;
  }
}

function dibujar(doc, cotizacion, partes, logoPng, hoy) {
  const folio = folioContrato(cotizacion.folio);
  const titulo = `Contrato ${folio}`;
  const cliente = cotizacion.cliente;
  const ancho = 249;

  membrete(doc, logoPng, 'CONTRATO DE RENTA', folio);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(COLOR.tinta)
    .text('Contrato de renta de maquinaria', MARGEN, 119, { width: 511 });
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.secundario)
    .text(`Cotización ${texto(cotizacion.folio)} · Aceptada por el cliente · Emitido para firma el ${diaLargo(hoy)}`,
      MARGEN, 150, { width: 511 });
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.tinta)
    .text(`Lo celebran ${partes.arrendadora.nombreFiscal} (el ARRENDADOR) y ${partes.cliente.nombreFiscal} (el ARRENDATARIO).`,
      MARGEN, doc.y + 10, { width: 511, lineGap: 2 });

  const alto = Math.max(alturaTarjeta(doc, partes.arrendadora, ancho), alturaTarjeta(doc, partes.cliente, ancho));
  let y = asegurarEspacio(doc, doc.y + 14, alto, titulo);
  tarjetaParte(doc, 'ARRENDADOR', partes.arrendadora, MARGEN, y, ancho, alto);
  tarjetaParte(doc, 'ARRENDATARIO', partes.cliente, MARGEN + 262, y, ancho, alto);
  y += alto + 12;
  const destino = [
    cliente.direccion, cliente.colonia && `Col. ${cliente.colonia}`,
    `${cliente.municipio}, Sonora`, cliente.codigoPostal && `C.P. ${cliente.codigoPostal}`,
  ].filter(Boolean).join(' · ');
  doc.font('Helvetica').fontSize(9);
  y = asegurarEspacio(doc, y, doc.heightOfString(destino, { width: 511 }) + 42, titulo);
  doc.font('Helvetica-Bold').fillColor(COLOR.secundario).text('LUGAR DE ENTREGA DEL EQUIPO', MARGEN, y, { width: 511 });
  doc.font('Helvetica').fillColor(COLOR.tinta).text(destino, MARGEN, y + 15, { width: 511 });
  y = doc.y + 4;
  y = tablaEquipos(doc, y + 24, cotizacion.lineas, titulo, 'EQUIPOS EN RENTA');
  y = totales(doc, y, cotizacion, titulo);

  // el título de las cláusulas nunca queda solo al final de una página
  y = asegurarEspacio(doc, y + 24, 100, titulo);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR.tinta).text('CLÁUSULAS', MARGEN, y, { width: 511 });
  y += 22;
  clausulas(cotizacion).forEach(([nombre, contenido], i) => {
    doc.font('Helvetica').fontSize(10);
    const alto = doc.heightOfString(contenido, { width: 511, lineGap: 2 }) + 22;
    y = asegurarEspacio(doc, y, alto, titulo);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR.tinta).text(`${i + 1}. ${nombre}`, MARGEN, y, { width: 511 });
    doc.font('Helvetica').fontSize(10).fillColor(COLOR.secundario).text(contenido, MARGEN, y + 14, { width: 511, lineGap: 2 });
    y += alto;
  });

  y = asegurarEspacio(doc, y + 35, 106, titulo);
  doc.font('Helvetica').fontSize(9).fillColor(COLOR.secundario)
    .text('Lugar y fecha de firma: ______________________________________________', MARGEN, y, { width: 511 });
  for (const [x, quien, parte] of [
    [MARGEN, 'EL ARRENDADOR', partes.arrendadora], [318, 'EL ARRENDATARIO', partes.cliente],
  ]) {
    doc.moveTo(x, y + 48).lineTo(x + 235, y + 48).strokeColor(COLOR.tinta).stroke();
    doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR.tinta).text(quien, x, y + 55, { width: 235, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor(COLOR.secundario)
      .text(`${parte.firmante}\n${parte.nombreFiscal}`, x, y + 69, { width: 235, align: 'center' });
  }
}

export function generarContrato(cotizacion, partes, hoy = new Date()) {
  return generarPdf(
    { Title: `Contrato ${folioContrato(cotizacion.folio)}`, Subject: 'Contrato de renta de maquinaria para firma' },
    (doc, logoPng) => dibujar(doc, cotizacion, partes, logoPng, hoy),
  );
}
