// Dueña: Katia · HU-12 Enviar rentas aceptadas a operativa (KAN-20) (Sprint 3)
// Diseño: frame «3d · Aceptada: enviar a operativa».
import { Router } from 'express';
import { pool } from '../db.js';
import { errorHttp } from '../errores.js';

const r = Router();
const MAX_NOTAS = 500;

// POST /api/cotizaciones/:id/operativa  { notasEntrega?: string }
// La envían el administrador y el auxiliar (accesoComercial en app.js).
// Desde aquí la cotización aparece en «Por asignar» de Operación (reservaciones.js).
// regresa 200: { id, folio, enviadaEn, notasEntrega }
// 400 notas no válidas · 404 no existe · 409 no está Aceptada o ya se envió
r.post('/:id/operativa', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw errorHttp(404, 'Cotización no encontrada');
  const notas = req.body?.notasEntrega ?? '';
  if (typeof notas !== 'string') throw errorHttp(400, 'Las notas de entrega deben ser texto.');
  if (notas.trim().length > MAX_NOTAS) throw errorHttp(400, `Las notas de entrega admiten hasta ${MAX_NOTAS} caracteres.`);
  const notasEntrega = notas.trim() || null;

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Mismo candado que usa Operación al asignar unidades, para no cruzarnos con una asignación.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('rentas-maquinaria.operacion'))");
    const { rows: [cotizacion] } = await db.query(
      'SELECT estado, enviada_operativa_en FROM cotizaciones WHERE id = $1 FOR UPDATE', [id]);
    if (!cotizacion) throw errorHttp(404, 'Cotización no encontrada');
    if (cotizacion.estado !== 'Aceptada') throw errorHttp(409, 'Solo se envían a operativa las cotizaciones que el cliente aceptó.');
    if (cotizacion.enviada_operativa_en) throw errorHttp(409, 'Esta cotización ya se envió a operativa.');
    const { rowCount: firmado } = await db.query(
      'SELECT 1 FROM contratos_firmados WHERE cotizacion_id = $1', [id]);
    if (!firmado) throw errorHttp(409, 'Adjunta la copia firmada del contrato antes de enviar la cotización a operativa.');

    const { rows: [enviada] } = await db.query(
      `UPDATE cotizaciones SET enviada_operativa_en = NOW(), notas_entrega = $2
        WHERE id = $1
        RETURNING id, folio, enviada_operativa_en AS "enviadaEn", notas_entrega AS "notasEntrega"`,
      [id, notasEntrega],
    );
    // Si Operación ya había asignado unidades cuando estaba Aprobada, las notas también llegan a esas rentas.
    if (notasEntrega) {
      await db.query(
        `UPDATE operacion_rentas SET datos = jsonb_set(datos, '{deliveryNotes}', to_jsonb($2::text))
          WHERE datos ->> 'cotizacionId' = $1::text`,
        [id, notasEntrega],
      );
    }
    await db.query('COMMIT');
    res.json(enviada);
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
});

export default r;
