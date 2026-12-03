import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOperation } from '../../compartido/operacion/operaciones.js';
import { etapas, etapaRenta, rentasEnEtapa } from '../../frontend/src/logica/flujo.js';
import { asignada, preparar } from './soporte/datos.mjs';

test('OP-02 | asignar varias unidades conserva folio, cantidades y cliente', () => {
  const data = asignada();
  assert.equal(data.rentals.length, 2);
  assert.equal(new Set(data.rentals.map(r => r.unit)).size, 2);
  assert.ok(data.rentals.every(r => r.cotizacionId === 1 && r.commercial === 'COT-0001'));
  assert.ok(data.rentals.every(r => r.status === 'Apartado' && r.client === 'Constructora del Norte'));
  assert.deepEqual(data.rentals.map(r => [r.start, r.end]), Array(2).fill(['2026-11-09', '2026-11-15']));
  assert.ok(data.units.every(u => u.state === 'Apartado'));
});

test('OP-03 | el avance de una unidad no modifica la segunda ni los datos de entrada', () => {
  const inicial = asignada();
  const copia = structuredClone(inicial);
  const listo = preparar(inicial);
  assert.deepEqual(inicial, copia);
  assert.deepEqual(listo.rentals[1], inicial.rentals[1]);
  assert.deepEqual(listo.units[1], inicial.units[1]);
  assert.equal(listo.rentals[1].ready, false);
  assert.equal(rentasEnEtapa(listo, 'preparacion').length, 1);
  assert.equal(rentasEnEtapa(listo, 'listos').length, 1);
});

test('OP-04 | cada renta pertenece a una sola etapa, incluyendo mantenimiento e historial', () => {
  const data = { rentals: [
    { status: 'Apartado' }, { status: 'En preparación', ready: false },
    { status: 'En preparación', ready: true }, { status: 'En renta' },
    { status: 'En revisión' }, { status: 'En mantenimiento' }, { status: 'Cerrada' },
  ] };
  const grupos = [...etapas.map(e => rentasEnEtapa(data, e.id)), rentasEnEtapa(data, 'historial')].flat();
  assert.equal(grupos.length, data.rentals.length);
  assert.equal(new Set(grupos).size, data.rentals.length);
  assert.deepEqual(data.rentals.map(r => etapaRenta(r).id), ['preparacion', 'preparacion', 'listos', 'rentas', 'revision', 'mantenimiento', 'historial']);
});

test('OP-05 | bloquear entrega antes de confirmar preparación sin alterar datos', () => {
  const data = asignada();
  const copia = structuredClone(data);
  assert.throws(() => applyOperation(data, 'R-001', 'deliver', { date: '2026-11-09', receiver: 'Cliente' }));
  assert.deepEqual(data, copia);
  const enProceso = preparar(data, 'progress');
  assert.throws(() => applyOperation(enProceso, 'R-001', 'deliver', { date: '2026-11-09', receiver: 'Cliente' }), /listo/);
  assert.equal(enProceso.rentals[0].status, 'En preparación');
});

test('OP-06 | confirmar preparación habilita la entrega sin efectuarla automáticamente', () => {
  const data = preparar(asignada());
  assert.equal(data.rentals[0].ready, true);
  assert.equal(data.rentals[0].status, 'En preparación');
  assert.equal(data.units[0].state, 'En preparación');
  assert.equal(etapaRenta(data.rentals[0]).id, 'listos');
  assert.equal(data.rentals[0].delivery, undefined);
  const entregada = applyOperation(data, 'R-001', 'deliver', { date: '2026-11-09', receiver: 'Cliente' });
  assert.equal(etapaRenta(entregada.rentals[0]).id, 'rentas');
});

test('OP-07 | mantenimiento bloquea entrega y permite retomar preparación con nueva revisión', () => {
  let data = preparar(asignada(), 'maintenance');
  assert.equal(etapaRenta(data.rentals[0]).id, 'mantenimiento');
  assert.throws(() => applyOperation(data, 'R-001', 'deliver', { date: '2026-11-09', receiver: 'Cliente' }));
  assert.throws(() => applyOperation(data, 'R-001', 'prepare', { result: 'ready' }));
  data = preparar(data, 'progress');
  assert.equal(etapaRenta(data.rentals[0]).id, 'preparacion');
  assert.equal(data.units[0].state, 'En preparación');
  assert.equal(data.rentals[0].ready, false);
  assert.equal(data.rentals[0].delivery, undefined);
});

test('OP-11 | rechazar devolución anterior a entrega y aceptar devolución el mismo día', () => {
  const data = applyOperation(preparar(asignada()), 'R-001', 'deliver', { date: '2026-11-10', receiver: 'Cliente' });
  const copia = structuredClone(data);
  assert.throws(() => applyOperation(data, 'R-001', 'return', { date: '2026-11-09', receiver: 'Almacén' }), /anterior/);
  assert.deepEqual(data, copia);
  const devuelta = applyOperation(data, 'R-001', 'return', { date: '2026-11-10', receiver: 'Almacén' });
  assert.equal(devuelta.rentals[0].status, 'En revisión');
  assert.equal(devuelta.units[0].state, 'En revisión');
});

test('agenda por unidad con límites inclusivos, cancelaciones y preventivos', async () => {
  const { equipmentSchedule, eventsForDay, disponibilidadDiaria } = await import('../../compartido/operacion/calendario.js');
  const unit = { id: 'EQ-10', state: 'Disponible', taller: [{ estado: 'Programado', fecha: '2027-01-14' }] };
  const rental = { unit: unit.id, status: 'Apartado', start: '2027-01-10', end: '2027-01-12' };
  const schedule = equipmentSchedule([rental, { ...rental, status: 'Cancelada' }, { ...rental, unit: 'EQ-11' }], unit.id);
  for (const day of ['2027-01-10', '2027-01-12']) assert.deepEqual(eventsForDay(schedule, day).map(e => e.rental), [rental]);
  const state = day => disponibilidadDiaria(unit, eventsForDay(schedule, day), day, '2027-01-01', schedule);
  assert.equal(state('2027-01-11'), 'Comprometido');
  assert.equal(state('2027-01-13'), 'Disponible según la agenda');
  assert.equal(state('2027-01-14'), 'En taller o preventivo');
});

test('el reemplazo reserva otra unidad de la misma renta y conserva el original', () => {
  const base = { units: [{ id: 'A', type: 'Carga', state: 'En renta' }, { id: 'B', type: 'Carga', state: 'Disponible' }],
    rentals: [{ id: 'R-001', unit: 'A', status: 'En renta', start: '2026-12-01', end: '2026-12-05', issues: [{ estado: 'Pendiente' }], events: [] }] };
  const campos = { unit: 'B', date: '2026-12-02', agreement: 'Confirmado por teléfono', notes: 'Falla en elevación' };
  const siguiente = applyOperation(base, 'R-001', 'replace', campos);
  assert.equal(siguiente.rentals[0].unit, 'A');
  assert.equal(siguiente.rentals[1].contrato, 'R-001');
  assert.equal(siguiente.rentals[1].unit, 'B');
  assert.equal(siguiente.units[1].state, 'Apartado');
  assert.throws(() => applyOperation(siguiente, 'R-001', 'replace', campos));
  assert.throws(() => applyOperation(base, 'R-001', 'replace', { ...campos, unit: 'A' }));
});

test('la baja exige revisión y autorización y conserva la máquina', async () => {
  const { aplicarTaller } = await import('../../compartido/operacion/taller.js');
  const base = { units: [{ id: 'A', state: 'Disponible' }], rentals: [] };
  const datos = { date: '2026-01-01', notes: 'Fin de vida útil', mechanic: 'Revisión final', authorization: 'Gerencia' };
  const nueva = aplicarTaller(base, 'A', 'baja', datos, { by: 'Operaciones' });
  assert.equal(nueva.units[0].state, 'Fuera de servicio');
  assert.equal(nueva.units[0].baja.autorizacion, 'Gerencia');
  assert.throws(() => aplicarTaller(base, 'A', 'baja', { ...datos, authorization: '' }, {}));
  assert.throws(() => aplicarTaller({ ...base, rentals: [{ unit: 'A', status: 'En renta' }] }, 'A', 'baja', datos, {}));
});

test('un apartado vencido o sin rango vinculado requiere confirmar la disponibilidad', async () => {
  const { disponibilidadDiaria } = await import('../../compartido/operacion/calendario.js');
  const unit = { state: 'Apartado' };
  const dia = '2026-12-02';
  const compromiso = { rental: { status: 'Apartado' }, start: '2026-11-25', end: '2026-11-28' };
  for (const schedule of [[], [compromiso]]) {
    assert.equal(disponibilidadDiaria(unit, [], dia, dia, schedule), 'Disponibilidad por confirmar · Apartado');
  }
  const futuro = { ...compromiso, start: '2026-12-05', end: '2026-12-08' };
  assert.equal(disponibilidadDiaria(unit, [], dia, dia, [futuro]), 'Disponible según la agenda');
});

test('una solicitud sin unidad asignada no ocupa máquinas y el taller abierto se respeta', async () => {
  const { unidadesConEstado, resumirCatalogo } = await import('../../compartido/operacion/catalogo.js');
  const base = ['A', 'B', 'C'].map(id => ({ id, catalogoId: 1, state: 'Disponible' }));
  base[2].taller = [{ estado: 'En taller' }];
  const unidades = unidadesConEstado(base, [{ unit: 'B', status: 'En renta' }]);
  assert.deepEqual(unidades.map(u => u.state), ['Disponible', 'En renta', 'En mantenimiento']);
  const { modelos } = resumirCatalogo([{ id: 1 }], unidades, [{ lineas: [{ equipoId: 1, cantidad: 2 }] }]);
  assert.equal(modelos[0].pendientes, 2);
  assert.equal(modelos[0].disponibles, 1);
});

test('reprogramar recolección cambia el aviso y al devolver desaparecen los vencimientos', async () => {
  const { buildAlerts } = await import('../../compartido/operacion/alertas.js');
  const { equipmentSchedule, eventsForDay } = await import('../../compartido/operacion/calendario.js');
  const now = new Date('2026-12-03T12:00:00-07:00');
  const base = { units: [{ id: 'A', state: 'En renta' }], rentals: [{ id: 'R-01', unit: 'A', status: 'En renta', delivery: { date: '2026-12-01' }, end: '2026-12-02', events: [] }] };
  const campos = { date: '2026-12-03', time: '10:00', contact: 'Cliente' };
  const agendada = applyOperation(base, 'R-01', 'collection', campos);
  const pendientes = data => buildAlerts(data, now).filter(a => ['rentas','recolecciones'].includes(a.kind));
  assert.equal(pendientes(agendada).filter(a => a.priority === 'alta').length, 2);
  const cambio = applyOperation(agendada, 'R-01', 'collection', { ...campos, date: '2026-12-06' });
  assert.equal(pendientes(cambio).length, 1);
  assert.equal(eventsForDay(equipmentSchedule(cambio.rentals, 'A', now), '2026-12-05').length, 1);
  const devuelta = applyOperation(cambio, 'R-01', 'return', { date: '2026-12-03', receiver: 'Ana' });
  assert.equal(pendientes(devuelta).length, 0);
  assert.equal(eventsForDay(equipmentSchedule(devuelta.rentals, 'A', now), '2026-12-06').length, 0);
  assert.throws(() => applyOperation(devuelta, 'R-01', 'collection', campos));
});
