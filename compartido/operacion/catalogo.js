import { rentaVigente, trabajoAbierto } from './taller.js';

const normalizar = valor => String(valor ?? '').trim().toUpperCase();

export function coincideModelo(unidad, equipo) {
  if (unidad.catalogoId != null) return Number(unidad.catalogoId) === equipo.id;
  return normalizar(unidad.model) === normalizar(equipo.modelo)
    && normalizar(unidad.type) === normalizar(equipo.tipo);
}

export function unidadesConEstado(unidades, rentas) {
  const activas = new Map(rentas.filter(rentaVigente).map(r => [r.unit, r.status]));
  return unidades.map(unidad => {
    let estado = unidad.state;
    if (unidad.baja) estado = 'Fuera de servicio';
    else if (trabajoAbierto(unidad) && estado !== 'Fuera de servicio') estado = 'En mantenimiento';
    else if (estado === 'Disponible') estado = activas.get(unidad.id) || estado;
    return estado === unidad.state ? unidad : { ...unidad, state: estado };
  });
}

export function resumirCatalogo(catalogo, unidades, reservaciones) {
  const modelos = new Map(catalogo.map(equipo => [
    equipo.id, { ...equipo, unidades: [], pendientes: 0, disponibles: 0 },
  ]));
  const sinModelo = [];
  for (const unidad of unidades) {
    const coincidencias = catalogo.filter(equipo => coincideModelo(unidad, equipo));
    if (coincidencias.length === 1) modelos.get(coincidencias[0].id).unidades.push(unidad);
    else sinModelo.push(unidad);
  }
  for (const reservacion of reservaciones) {
    for (const linea of reservacion.lineas) {
      const modelo = modelos.get(linea.equipoId);
      if (modelo) modelo.pendientes += linea.cantidad;
    }
  }
  for (const modelo of modelos.values()) {
    const libres = modelo.unidades.filter(unidad => unidad.state === 'Disponible').length;
    modelo.disponibles = libres;
  }
  return { modelos: [...modelos.values()], sinModelo };
}
