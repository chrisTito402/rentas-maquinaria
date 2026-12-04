// Dueño: Héctor · HU-01a Ver catálogo de equipos (KAN-6) y HU-04 Ver detalle del equipo (KAN-8)
import { Router } from 'express';
import { query } from '../db.js';
import { listarEquipos } from '../catalogo.js';
import { errorHttp } from '../errores.js';
import { contarDias } from '../../../compartido/costos.js';
import { esPasada } from '../../../compartido/fechas.js';

const r = Router();

// HU-03: búsqueda y tipo públicos; fechas y disponibilidad solo en /api/interno/equipos.
r.get('/', async (req, res) => {
  if (!req.usuario && ['desde', 'hasta', 'disponibles'].some((campo) => req.query[campo] != null)) {
    throw errorHttp(403, 'Los filtros de disponibilidad requieren sesión de personal.');
  }
  const texto = (valor, nombre, maximo) => {
    if (valor == null) return '';
    if (typeof valor !== 'string' || valor.length > maximo) throw errorHttp(400, `Filtro ${nombre} no válido.`);
    return valor.trim();
  };
  const q = texto(req.query.q, 'q', 100);
  const tipo = texto(req.query.tipo, 'tipo', 50);
  const desde = texto(req.query.desde, 'desde', 10);
  const hasta = texto(req.query.hasta, 'hasta', 10);
  const disponibles = req.query.disponibles;
  if (disponibles != null && !['', '0', '1'].includes(disponibles)) throw errorHttp(400, 'Filtro disponibles no válido.');
  if (Boolean(desde) !== Boolean(hasta) || (desde && (contarDias(desde, hasta) === 0 || esPasada(desde)))) {
    throw errorHttp(400, 'Elige un rango de fechas válido desde hoy.');
  }
  const equipos = await listarEquipos({ query }, { q, tipo, desde, hasta, soloDisponibles: disponibles === '1' });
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
