export function localDay(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function equipmentSchedule(rentals, unitId, now = new Date()) {
  const today = localDay(now);
  return rentals.filter(rental => rental.unit === unitId && rental.status !== 'Cancelada').map(rental => {
    const start = rental.delivery?.date || rental.start;
    let end = rental.return?.date || rental.end;
    if (!rental.return && rental.collection?.date > end) end = rental.collection.date;
    if (rental.status === 'En renta' && !rental.return && end < today) end = today;
    return { rental, start, end };
  });
}

export function eventsForDay(schedule, date) {
  return schedule.filter(({ rental, start, end }) =>
    (date >= start && date <= end) || (rental.collection?.date === date && (!rental.return || date <= rental.return.date))
  );
}

export function disponibilidadDiaria(unit, events, day, today, schedule = []) {
  const taller = unit.taller?.some(o => o.estado === 'Programado' ? o.fecha === day : o.ingreso?.fecha <= day && (!o.salida || day <= o.salida.fecha));
  if (taller) return 'En taller o preventivo';
  if (day >= today && schedule.some(({ rental }) => rental.status === 'En renta' && !rental.return && rental.end < today)) return 'Retorno por confirmar';
  if (events.length) return 'Comprometido';
  if (day >= today && ['En mantenimiento', 'En revisión', 'Fuera de servicio'].includes(unit.state)) return 'Disponibilidad por confirmar · ' + unit.state;
  if (day >= today && ['Apartado', 'En preparación', 'En renta'].includes(unit.state)) {
    const activos = schedule.filter(({ rental }) => ['Apartado', 'En preparación', 'En renta', 'En mantenimiento'].includes(rental.status));
    if (!activos.length || activos.some(({ start, end }) => !start || !end || end < today)) {
      return 'Disponibilidad por confirmar · ' + unit.state;
    }
  }
  return 'Disponible según la agenda';
}
