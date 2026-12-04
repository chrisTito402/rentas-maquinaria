import test from 'node:test';
import assert from 'node:assert/strict';
import { generarPdfCotizacion, lineaEstado } from '../backend/src/pdf-cotizacion.js';
import { generarContrato, folioContrato, clausulas } from '../backend/src/contrato.js';

const ejemplo = {
  folio: 'COT-0048', estado: 'Aprobada', origen: 'Panel',
  creadaEn: '2026-11-20T10:00:00.000Z', subtotal: 7200, envio: 1000, iva: 1312, total: 9512,
  cliente: {
    nombre: 'Ana Valenzuela Ochoa', empresa: 'Constructora Valle del Yaqui',
    telefono: '6441234567', correo: 'ana@example.com', municipio: 'Cajeme',
    direccion: 'Calle 5 de Febrero 120, Col. Centro',
  },
  lineas: [{
    equipo: 'Montacargas Toyota 8FG25', cantidad: 2,
    fechaInicio: '2026-11-25', fechaFin: '2026-11-27',
    dias: 3, tarifaDia: 1200, importe: 7200,
  }],
};

const paginas = (buffer) => (buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;

test('HU-07 · genera un PDF válido de una página para la cotización aprobada', async () => {
  const pdf = await generarPdfCotizacion(ejemplo);
  assert.ok(pdf.subarray(0, 8).toString().startsWith('%PDF-'));
  assert.equal(paginas(pdf), 1);
  assert.ok(pdf.length > 3000);
});

test('HU-07 · muchas líneas caben en varias páginas, sin páginas vacías al final', async () => {
  const pdf = await generarPdfCotizacion({
    ...ejemplo, notas: 'Revisar acceso y horario antes de llevar los equipos. '.repeat(8),
    lineas: Array.from({ length: 26 }, (_, i) => ({
      ...ejemplo.lineas[0], equipo: `Equipo especial ${i + 1} con descripción más larga`,
    })),
  });
  assert.ok(paginas(pdf) >= 2);
  assert.ok(paginas(pdf) <= 4);
});

test('A1 · el PDF cuenta los 15 días desde la respuesta si el cliente pidió cambios', () => {
  assert.match(lineaEstado(ejemplo), /^Aprobada · Recibida el 20 de noviembre de 2026 · Válida hasta el 05 de diciembre de 2026/);
  const reaprobada = lineaEstado({ ...ejemplo, respondidaEn: '2026-11-28T18:00:00.000Z' });
  assert.match(reaprobada, /Recibida el 20 de noviembre de 2026 · Válida hasta el 13 de diciembre de 2026/);
});

test('Frame 3d · el PDF de una Aceptada dice cuándo la aceptó en lugar de la vigencia', async () => {
  const aceptada = { ...ejemplo, estado: 'Aceptada', respondidaEn: '2026-11-22T18:00:00.000Z' };
  const linea = lineaEstado(aceptada);
  assert.match(linea, /^Aceptada · Recibida el 20 de noviembre de 2026 · Aceptada por el cliente el 22 de noviembre de 2026/);
  assert.doesNotMatch(linea, /Válida hasta/);
  assert.ok((await generarPdfCotizacion(aceptada)).subarray(0, 5).toString() === '%PDF-');
});

test('R1 · en el PDF de una Aprobada los 15 días cuentan desde que se aprobó', () => {
  const linea = lineaEstado({ ...ejemplo, aprobadaEn: '2026-11-24T18:00:00.000Z' });
  assert.match(linea, /Recibida el 20 de noviembre de 2026 · Válida hasta el 09 de diciembre de 2026/);
});

// HU-11 · Contrato de renta
test('HU-11 · el contrato usa el folio CTR, lleva el total con IVA y genera un PDF', async () => {
  const aceptada = { ...ejemplo, estado: 'Aceptada', respondidaEn: '2026-11-22T18:00:00.000Z' };
  const partes = {
    arrendadora: { nombreFiscal: 'Rentas del Sur S.A. de C.V.', rfc: 'RSU010101AB1',
      domicilio: 'Av. Ejemplo 123, Cajeme, Sonora', firmante: 'Representante de prueba' },
    cliente: { nombreFiscal: 'Constructora Valle del Yaqui', rfc: 'CVY010101AB1',
      domicilio: 'Calle Industrial 200, Cajeme, Sonora', firmante: 'Ana Valenzuela Ochoa' },
  };
  assert.equal(folioContrato('COT-0048'), 'CTR-0048');
  const textoClausulas = clausulas(aceptada).map(([, c]) => c).join(' ');
  assert.match(textoClausulas, /\$9,512\.00 con IVA/);
  assert.match(textoClausulas, /COT-0048/);
  const pdf = await generarContrato(aceptada, partes, new Date('2026-11-23T12:00:00Z'));
  assert.ok(pdf.subarray(0, 5).toString() === '%PDF-');
  assert.ok(paginas(pdf) >= 1 && paginas(pdf) <= 2);
});
