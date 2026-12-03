// Dueño: Héctor · HU-01a Ver catálogo de equipos (KAN-6) y HU-04 Ver detalle del equipo (KAN-8)
import { Router } from 'express';
import { query } from '../db.js';
import { listarEquipos } from '../catalogo.js';
import { errorHttp } from '../errores.js';

const r = Router();

// HU-01a y HU-01b · GET /api/equipos -> [{ id, nombre, tipo, modelo, tarifaDia, foto, disponible }]
r.get('/', async (req, res) => {
  const equipos = await listarEquipos({ query });
  res.json(req.usuario ? equipos : equipos.map(({ disponible, ...ficha }) => ficha));
});

// HU-04 y HU-01b · GET /api/equipos/:id -> { id, nombre, tipo, modelo, caracteristicas, tarifaDia, foto, disponible } · 404
r.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw errorHttp(404, 'Equipo no encontrado');
  const { rows } = await query(
    'SELECT id, nombre, tipo, modelo, caracteristicas, tarifa_dia AS "tarifaDia", foto, disponible FROM equipos WHERE id = $1',
    [id],
  );
  if (rows.length === 0) throw errorHttp(404, 'Equipo no encontrado');
  const { disponible, ...ficha } = rows[0];
  res.json(req.usuario ? rows[0] : ficha);
});

export default r;
