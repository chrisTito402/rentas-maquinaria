// HU-15b · Rechazar con motivo (KAN-56)
import { Router } from 'express';
import { pool } from '../db.js';
import { errorHttp } from '../errores.js';
import { soloAdmin } from '../auth/roles.js';
import { vencerCotizaciones } from '../vigencia.js';

const r = Router();

// POST /api/cotizaciones/:id/rechazar { motivo }
r.post('/:id/rechazar', soloAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw errorHttp(404, 'Cotización no encontrada');
  const motivo = req.body?.motivo;
  if (typeof motivo !== 'string' || !motivo.trim() || motivo.trim().length > 500) {
    throw errorHttp(400, 'Escribe un motivo de rechazo de hasta 500 caracteres.');
  }

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await vencerCotizaciones(db);
    const { rows: [cotizacion] } = await db.query('SELECT estado FROM cotizaciones WHERE id = $1 FOR UPDATE', [id]);
    if (!cotizacion) throw errorHttp(404, 'Cotización no encontrada');
    if (cotizacion.estado !== 'Pendiente') throw errorHttp(409, 'Solo se rechazan cotizaciones Pendientes.');
    const { rows: [rechazada] } = await db.query(
      `UPDATE cotizaciones SET estado = 'Rechazada', motivo_rechazo = $2 WHERE id = $1
        RETURNING id, folio, estado, motivo_rechazo AS "motivoRechazo"`,
      [id, motivo.trim()],
    );
    await db.query('COMMIT');
    res.json(rechazada);
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
});

export default r;
