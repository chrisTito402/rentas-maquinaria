// Dueño: Chris · HU-09 Modificar cotización (KAN-14)
import { Router } from 'express';
import { errorHttp } from '../errores.js';
import { actualizarCotizacion } from '../cotizacion.js';

const r = Router();

// PUT /api/cotizaciones/:id  (requiere sesión y perfil que capture cotizaciones; mismo cuerpo que /panel)
// regresa 200: { id, folio, total } · 400 datos inválidos · 404 no existe · 409 no está Pendiente o fechas ocupadas
r.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw errorHttp(404, 'Cotización no encontrada');
  res.json(await actualizarCotizacion(id, req.body));
});

export default r;
