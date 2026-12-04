// Dueña: Katia · HU-08 Registrar respuesta del cliente (KAN-18)
// Diseño: frame «3c · Aprobada: PDF y respuesta del cliente».
import { Router } from 'express';
import { pool } from '../db.js';
import { errorHttp } from '../errores.js';
import { vencerCotizaciones } from '../vigencia.js';

const r = Router();

// Lo que manda la pantalla -> estado en que queda la cotización.
// «Cambios» la regresa a Pendiente para que se pueda editar (HU-09) y aprobar otra vez.
// No aceptada y Pendiente no apartan (ESTADOS_QUE_APARTAN), así que sus fechas quedan libres solas.
const NUEVO_ESTADO = { Aceptada: 'Aceptada', 'No aceptada': 'No aceptada', Cambios: 'Pendiente' };

// POST /api/cotizaciones/:id/respuesta  { respuesta: 'Aceptada' | 'No aceptada' | 'Cambios' }
// La pueden registrar el administrador y el auxiliar (accesoComercial en app.js).
// regresa 200: { id, folio, estado, respondidaEn }
// 400 respuesta no válida · 404 no existe · 409 no está Aprobada (o ya venció) o Operación ya asignó unidades
r.post('/:id/respuesta', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw errorHttp(404, 'Cotización no encontrada');
  const respuesta = req.body?.respuesta;
  if (typeof respuesta !== 'string' || !Object.hasOwn(NUEVO_ESTADO, respuesta)) {
    throw errorHttp(400, 'Elige qué respondió el cliente: Aceptada, No aceptada o Cambios.');
  }
  const nuevo = NUEVO_ESTADO[respuesta];

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await vencerCotizaciones(db);   // A1: si ya pasaron sus 15 días, ya no se registra respuesta
    const { rows: [cotizacion] } = await db.query('SELECT estado FROM cotizaciones WHERE id = $1 FOR UPDATE', [id]);
    if (!cotizacion) throw errorHttp(404, 'Cotización no encontrada');
    if (cotizacion.estado === 'Vencida') throw errorHttp(409, 'Esta cotización ya venció: pasaron 15 días sin respuesta del cliente.');
    if (cotizacion.estado !== 'Aprobada') throw errorHttp(409, 'Solo se registra la respuesta de cotizaciones Aprobadas.');

    // Si Operación ya eligió unidades, liberar las fechas aquí dejaría esas unidades apartadas sin cotización.
    if (nuevo !== 'Aceptada') {
      const { rowCount } = await db.query("SELECT 1 FROM operacion_rentas WHERE datos ->> 'cotizacionId' = $1::text LIMIT 1", [id]);
      if (rowCount) throw errorHttp(409, 'Operación ya asignó unidades a esta cotización. Pide que las liberen antes de registrar esta respuesta.');
    }

    const { rows: [actualizada] } = await db.query(
      `UPDATE cotizaciones SET estado = $2, respondida_en = NOW()
        WHERE id = $1
        RETURNING id, folio, estado, respondida_en AS "respondidaEn"`,
      [id, nuevo],
    );
    await db.query('COMMIT');
    res.json(actualizada);
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
});

export default r;
