// Dueña: Katia · HU-11 Generar contrato de renta (Sprint 3)
// Contrato en PDF de una cotización Aceptada: folio, datos del cliente, equipos, fechas,
// municipio y dirección de entrega, total con IVA, cláusulas y firmas.
// Usa las mismas piezas que el PDF de la cotización (pdf-cotizacion.js).
import { dinero } from '../../compartido/formato.js';
import {
  COLOR, MARGEN, texto, diaLargo, membrete, bloqueCliente, tablaEquipos, totales, asegurarEspacio, generarPdf,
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

function dibujar(doc, cotizacion, logoPng, hoy) {
  const folio = folioContrato(cotizacion.folio);
  const titulo = `Contrato ${folio}`;
  const cliente = cotizacion.cliente;
  const arrendatario = cliente.empresa ? `${cliente.empresa} (representada por ${cliente.nombre})` : cliente.nombre;

  membrete(doc, logoPng, 'CONTRATO DE RENTA', folio);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(COLOR.tinta)
    .text('Contrato de renta de maquinaria', MARGEN, 119, { width: 511 });
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.secundario)
    .text(`Cotización ${texto(cotizacion.folio)} · Aceptada el ${diaLargo(cotizacion.respondidaEn ?? cotizacion.creadaEn)} · Firmado en Cd. Obregón, Sonora, el ${diaLargo(hoy)}`,
      MARGEN, 150, { width: 511 });
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.tinta)
    .text(`Lo celebran Renta de Maquinaria, de Cd. Obregón, Sonora (el ARRENDADOR), y ${arrendatario} (el ARRENDATARIO).`,
      MARGEN, doc.y + 10, { width: 511, lineGap: 2 });

  let y = bloqueCliente(doc, cliente, doc.y + 12, 'DATOS DEL ARRENDATARIO');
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

  y = asegurarEspacio(doc, y + 40, 70, titulo);
  for (const [x, quien, nombre] of [[MARGEN, 'EL ARRENDADOR', 'Renta de Maquinaria'], [318, 'EL ARRENDATARIO', cliente.nombre]]) {
    doc.moveTo(x, y + 36).lineTo(x + 235, y + 36).strokeColor(COLOR.tinta).stroke();
    doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR.tinta).text(quien, x, y + 44, { width: 235, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor(COLOR.secundario).text(`Nombre y firma · ${texto(nombre)}`, x, y + 57, { width: 235, align: 'center' });
  }
}

export function generarContrato(cotizacion, hoy = new Date()) {
  return generarPdf(
    { Title: `Contrato ${folioContrato(cotizacion.folio)}`, Subject: 'Contrato de renta de maquinaria' },
    (doc, logoPng) => dibujar(doc, cotizacion, logoPng, hoy),
  );
}
