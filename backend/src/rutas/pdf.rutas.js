// Dueño: Héctor · HU-07 Generar y enviar cotización en PDF (KAN-16)
// leerParaPdf y enviarPdf también los usa el contrato (HU-11, contrato.rutas.js).
import { Router } from 'express';
import { query } from '../db.js';
import { errorHttp } from '../errores.js';
import { generarPdfCotizacion } from '../pdf-cotizacion.js';

const r = Router();

// Revisa el rol, el id y el estado, y trae la cotización con sus líneas.
// estados: en qué estados se permite el documento; si no, 409 con el mensaje.
export async function leerParaPdf(req, estados, mensaje) {
  if (!['admin', 'auxiliar'].includes(req.usuario?.rol)) {
    throw errorHttp(403, 'Solo el personal comercial puede descargar cotizaciones.');
  }
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw errorHttp(400, 'Id de cotización inválido');
  const { rows: [cotizacion] } = await query(
    `SELECT c.folio, c.estado, c.origen, c.notas, c.subtotal, c.envio, c.iva, c.total,
            c.creada_en AS "creadaEn", c.respondida_en AS "respondidaEn", c.aprobada_en AS "aprobadaEn",
            json_build_object('nombre', cl.nombre, 'telefono', cl.telefono, 'correo', cl.correo,
                              'empresa', cl.empresa, 'municipio', cl.municipio, 'direccion', cl.direccion,
                              'codigoPostal', cl.codigo_postal, 'colonia', cl.colonia) AS cliente
       FROM cotizaciones c
       JOIN clientes cl ON cl.id = c.cliente_id
      WHERE c.id = $1`,
    [id],
  );
  if (!cotizacion) throw errorHttp(404, 'Cotización no encontrada');
  if (!estados.includes(cotizacion.estado)) throw errorHttp(409, mensaje);
  const { rows: lineas } = await query(
    `SELECT e.nombre AS equipo, ce.cantidad, ce.fecha_inicio AS "fechaInicio",
            ce.fecha_fin AS "fechaFin", ce.dias, ce.tarifa_dia AS "tarifaDia", ce.importe
       FROM cotizacion_equipos ce
       JOIN equipos e ON e.id = ce.equipo_id
      WHERE ce.cotizacion_id = $1
      ORDER BY ce.id`,
    [id],
  );
  return { ...cotizacion, lineas };
}

export function enviarPdf(res, folio, pdf) {
  const archivo = `${String(folio).replace(/[^A-Za-z0-9-]/g, '')}.pdf`;
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${archivo}"`,
    'Content-Length': pdf.length,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(pdf);
}

// Ya está detrás de protegerSesion() en app.js; nunca devuelve un PDF de una Pendiente.
// Frame 3d: la Aceptada también se puede descargar.
r.get('/:id/pdf', async (req, res) => {
  const cotizacion = await leerParaPdf(req, ['Aprobada', 'Aceptada'],
    'Solo se genera el PDF de cotizaciones Aprobadas o Aceptadas.');
  enviarPdf(res, cotizacion.folio, await generarPdfCotizacion(cotizacion));
});

export default r;
