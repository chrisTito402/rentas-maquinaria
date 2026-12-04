import { ESTADOS_QUE_APARTAN } from '../../compartido/constantes.js';

export async function listarEquipos(db, { q = '', tipo = '', desde = '', hasta = '', soloDisponibles = false } = {}) {
  const condiciones = [];
  const valores = [];
  if (q) {
    valores.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    condiciones.push(`(nombre ILIKE $${valores.length} OR modelo ILIKE $${valores.length})`);
  }
  if (tipo) {
    valores.push(tipo);
    condiciones.push(`tipo = $${valores.length}`);
  }
  if (desde && hasta) {
    valores.push(ESTADOS_QUE_APARTAN, desde, hasta);
    const estados = valores.length - 2;
    condiciones.push(`NOT EXISTS (
      SELECT 1 FROM cotizacion_equipos ce
      JOIN cotizaciones c ON c.id = ce.cotizacion_id
      WHERE ce.equipo_id = equipos.id AND c.estado = ANY($${estados}::text[])
        AND ce.fecha_inicio <= $${estados + 2}::date AND ce.fecha_fin >= $${estados + 1}::date
    )`);
  }
  if (soloDisponibles) condiciones.push('disponible = TRUE');
  const filtro = condiciones.length ? ` WHERE ${condiciones.join(' AND ')}` : '';
  const { rows } = await db.query(
    `SELECT id, nombre, tipo, modelo, caracteristicas, tarifa_dia AS "tarifaDia", foto, disponible FROM equipos${filtro} ORDER BY id`,
    valores,
  );
  return rows;
}

export function nuevaUnidad(equipo, id) {
  return {
    id, catalogoId: equipo.id, modelId: String(equipo.id),
    name: equipo.nombre, model: equipo.modelo, type: equipo.tipo,
    brand: '', serial: '', hours: 0, state: 'Disponible',
  };
}
