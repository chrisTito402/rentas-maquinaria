// HU-11 (Katia): conserva GET /:id/contrato como descarga del PDF.
// Complemento comercial: datos de las partes y custodia privada de la copia firmada.
import { createHash } from 'node:crypto';
import express, { Router } from 'express';
import { pool, query } from '../db.js';
import { datosArrendadora, validarDatosContrato } from '../datos-contrato.js';
import { errorHttp } from '../errores.js';
import { generarContrato, folioContrato } from '../contrato.js';
import { leerParaPdf, enviarPdf } from './pdf.rutas.js';

const r = Router();
const MAX_PDF = 5 * 1024 * 1024;

function idCotizacion(req) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw errorHttp(400, 'Id de cotización inválido');
  return id;
}

function personalComercial(req) {
  if (!['admin', 'auxiliar'].includes(req.usuario?.rol)) {
    throw errorHttp(403, 'Solo el personal comercial puede consultar contratos.');
  }
}

async function aceptada(db, id, bloquear = false) {
  const { rows: [cotizacion] } = await db.query(
    `SELECT estado FROM cotizaciones WHERE id = $1${bloquear ? ' FOR UPDATE' : ''}`, [id],
  );
  if (!cotizacion) throw errorHttp(404, 'Cotización no encontrada');
  if (cotizacion.estado !== 'Aceptada') {
    throw errorHttp(409, 'Solo se prepara el contrato de cotizaciones que el cliente aceptó.');
  }
}

async function leerDatos(db, id) {
  const { rows: [datos] } = await db.query(
    `SELECT nombre_fiscal AS "nombreFiscal", rfc, domicilio, firmante
       FROM contratos_datos WHERE cotizacion_id = $1`, [id],
  );
  return datos || null;
}

function exigirArrendadora() {
  const arrendadora = datosArrendadora();
  if (!arrendadora) throw errorHttp(409, 'Configura los datos de la arrendadora antes de generar el contrato.');
  return arrendadora;
}

// Los metadatos no contienen el PDF ni exponen información a visitantes.
r.get('/:id/contrato/estado', async (req, res) => {
  personalComercial(req);
  const id = idCotizacion(req);
  await aceptada({ query }, id);
  const { rows: [firmado] } = await query(
    `SELECT registrado_en AS "registradoEn" FROM contratos_firmados WHERE cotizacion_id = $1`, [id],
  );
  res.json({ datos: await leerDatos({ query }, id), arrendadoraLista: Boolean(datosArrendadora()), firmado: firmado || null });
});

// La dirección de entrega no se reutiliza automáticamente como domicilio contractual.
r.patch('/:id/contrato/datos', async (req, res) => {
  personalComercial(req);
  const id = idCotizacion(req);
  const datos = validarDatosContrato(req.body);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await aceptada(db, id, true);
    const { rowCount } = await db.query('SELECT 1 FROM contratos_firmados WHERE cotizacion_id = $1', [id]);
    if (rowCount) throw errorHttp(409, 'La copia firmada ya está registrada; no se pueden cambiar los datos del contrato.');
    await db.query(
      `INSERT INTO contratos_datos (cotizacion_id, nombre_fiscal, rfc, domicilio, firmante)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (cotizacion_id) DO UPDATE SET
         nombre_fiscal = EXCLUDED.nombre_fiscal, rfc = EXCLUDED.rfc,
         domicilio = EXCLUDED.domicilio, firmante = EXCLUDED.firmante, actualizado_en = NOW()`,
      [id, datos.nombreFiscal, datos.rfc, datos.domicilio, datos.firmante],
    );
    await db.query('COMMIT');
    res.json({ datos });
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
});

r.get('/:id/contrato', async (req, res) => {
  const cotizacion = await leerParaPdf(req, ['Aceptada'],
    'Solo se genera el contrato de cotizaciones que el cliente aceptó.');
  const datos = await leerDatos({ query }, idCotizacion(req));
  if (!datos) throw errorHttp(409, 'Completa los datos de ambas partes antes de descargar el contrato.');
  enviarPdf(res, folioContrato(cotizacion.folio),
    await generarContrato(cotizacion, { arrendadora: exigirArrendadora(), cliente: datos }));
});

// El PDF firmado nunca se escribe en una carpeta pública del servidor.
r.post('/:id/contrato/firmado', express.raw({ type: 'application/pdf', limit: MAX_PDF }), async (req, res) => {
  personalComercial(req);
  const id = idCotizacion(req);
  const archivo = req.body;
  if (!req.is('application/pdf')) throw errorHttp(415, 'Adjunta un archivo PDF.');
  if (!Buffer.isBuffer(archivo) || archivo.length < 10 || archivo.length > MAX_PDF
    || !/^%PDF-(?:1\.[0-7]|2\.0)\s/.test(archivo.subarray(0, 12).toString('latin1'))
    || !/startxref\s+\d+\s+%%EOF\s*$/.test(archivo.subarray(-1024).toString('latin1'))) {
    throw errorHttp(400, 'Adjunta un PDF válido de máximo 5 MB.');
  }
  const sha256 = createHash('sha256').update(archivo).digest('hex');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await aceptada(db, id, true);
    if (!await leerDatos(db, id)) throw errorHttp(409, 'Completa los datos del contrato antes de adjuntar su copia firmada.');
    exigirArrendadora();
    const { rows: [firmado] } = await db.query(
      `INSERT INTO contratos_firmados (cotizacion_id, archivo, sha256, usuario_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT (cotizacion_id) DO NOTHING
       RETURNING registrado_en AS "registradoEn"`,
      [id, archivo, sha256, req.usuario.id],
    );
    if (!firmado) throw errorHttp(409, 'Ya hay una copia firmada. No se puede sustituir automáticamente.');
    await db.query('COMMIT');
    res.status(201).json({ firmado });
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
});

r.get('/:id/contrato/firmado', async (req, res) => {
  personalComercial(req);
  const id = idCotizacion(req);
  await aceptada({ query }, id);
  const { rows: [firmado] } = await query(
    `SELECT f.archivo, f.sha256, c.folio FROM contratos_firmados f
       JOIN cotizaciones c ON c.id = f.cotizacion_id WHERE f.cotizacion_id = $1`, [id],
  );
  if (!firmado) throw errorHttp(404, 'Todavía no hay una copia firmada.');
  if (createHash('sha256').update(firmado.archivo).digest('hex') !== firmado.sha256.trim()) {
    throw errorHttp(500, 'La copia firmada no pasó la verificación de integridad.');
  }
  enviarPdf(res, `${folioContrato(firmado.folio)}-firmado`, firmado.archivo);
});

export default r;
