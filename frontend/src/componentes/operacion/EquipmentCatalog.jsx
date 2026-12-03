import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useState } from 'react';

import EquipmentCalendar from './EquipmentCalendar.jsx';

const buscar = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
import { resumirCatalogo } from '@compartido/operacion/catalogo.js';

const tonos = {
  Disponible: 'green', Apartado: 'blue', 'En preparación': 'amber', 'En renta': 'green',
  'En revisión': 'amber', 'En mantenimiento': 'red', 'Fuera de servicio': 'red',
};

function Unidad({ unidad, pendiente = false }) {
  const { search } = useLocation();
  const estado = pendiente && unidad.state === 'Disponible' ? 'Sin asignar' : unidad.state;
  return (
    <div className="catalog-meta">
      <Link className="catalog-code" to={'/comercial/inventario/' + encodeURIComponent(unidad.id) + search}>{unidad.id}</Link>
      <span className={'badge ' + (tonos[estado] ?? 'muted')}><i />{estado}</span>
    </div>
  );
}

function RegistroUnidad({ equipo, onRegister }) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function registrar(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (guardando) return;
    setGuardando(true);
    setError('');
    try {
      await onRegister(equipo.id, new FormData(form).get('unidad'));
      form.reset();
    } catch (fallo) {
      setError(fallo.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <details className="additional-details">
      <summary>Registrar unidad física</summary>
      <form className="additional-body" onSubmit={registrar}>
        <label className="field">
          <span>Identificador físico</span>
          <input name="unidad" required maxLength={64} />
        </label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button type="submit" className="button soft compact" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar unidad'}
        </button>
      </form>
    </details>
  );
}

export default function EquipmentCatalog({ units, catalogo, reservaciones, rentals, onRegister }) {
  const navigate = useNavigate();
  const [unidadId, setUnidadId] = useState('');
  const unidadAgenda = units.find(u => u.id === unidadId) ?? units[0];
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const soloDisponibles = params.get('libres') === '1';
  function filtro(clave, valor) {
    setParams(actual => { const p = new URLSearchParams(actual); if (valor) p.set(clave, valor); else p.delete(clave); return p; }, { replace: true });
  }
  const setSoloDisponibles = activo => filtro('libres', activo ? '1' : '');
  const coincide = (...valores) => valores.some(v => buscar(v).includes(buscar(query.trim())));
  const { modelos, sinModelo } = resumirCatalogo(catalogo, units, reservaciones, rentals);
  const tipo = params.get("tipo") || "";
  const estado = params.get("estado") || "";
  const acepta = u => (!tipo || u.type === tipo) && (!estado || u.state === estado) && (!soloDisponibles || u.state === "Disponible");
  const modelosFiltrados = modelos.map(e => ({ ...e, unidades: e.unidades.filter(u => acepta({ ...u, type: u.type || e.tipo })) })).filter(e => (!tipo && !estado) || e.unidades.length);
  const visibles = modelosFiltrados.filter(e => (!soloDisponibles || e.disponibles > 0) && (coincide(e.nombre, e.modelo) || e.unidades.some(u => (!soloDisponibles || u.state === 'Disponible') && coincide(u.id, u.serial, u.model))));
  const sueltas = sinModelo.filter(u => acepta(u) && (!soloDisponibles || u.state === 'Disponible') && coincide(u.id, u.serial, u.name, u.model));

  return (
    <>
      <header className="page-heading">
        <div><p className="eyebrow">MODELOS Y UNIDADES FÍSICAS</p><h1>Inventario</h1>
          <p>Consulta la disponibilidad y registra unidades. Para asignarlas a una cotización, entra a Operación → Por asignar.</p>
        </div>
      </header>
      {unidadAgenda && <section className="panel"><h2>Agenda por unidad</h2>
        <label className="field">Equipo<select value={unidadAgenda.id} onChange={e => setUnidadId(e.target.value)}>{units.map(u => <option key={u.id} value={u.id}>{u.id} · {u.name}</option>)}</select></label>
        <EquipmentCalendar unit={unidadAgenda} rentals={rentals} onOpenRental={id => navigate("/comercial/rentas/" + encodeURIComponent(id))} />
      </section>}
      <label className="field">Buscar por unidad o modelo<input type="search" value={query} onChange={e => filtro('q', e.target.value)} /></label>
      <label className="field">Tipo<select value={tipo} onChange={e => filtro("tipo", e.target.value)}><option value="">Todos los tipos</option>{[...new Set([...units.map(u => u.type), ...modelos.map(m => m.tipo)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es-MX')).map(t => <option key={t}>{t}</option>)}</select></label>
      <label className="field">Estado<select value={estado} onChange={e => filtro("estado", e.target.value)}><option value="">Todos los estados</option>{Object.keys(tonos).map(t => <option key={t}>{t}</option>)}</select></label>
      <button type="button" className="button plain" onClick={() => setParams({}, { replace: true })}>Limpiar filtros</button>
      <div className="tabs">
        <button className={soloDisponibles ? '' : 'selected'} aria-pressed={!soloDisponibles}
          onClick={() => setSoloDisponibles(false)}>Todos</button>
        <button className={soloDisponibles ? 'selected' : ''} aria-pressed={soloDisponibles}
          onClick={() => setSoloDisponibles(true)}>Disponibles</button>
      </div>
      <div className="catalog-grid">
        {visibles.map(equipo => (
          <article className="panel catalog-card" key={equipo.id}>
            <div className="catalog-photo">
              {equipo.foto ? <img src={equipo.foto} alt={equipo.nombre} /> : <span>{equipo.tipo}</span>}
            </div>
            <div className="catalog-card-body">
              <div className="catalog-meta">
                <span className="catalog-code">{equipo.tipo}</span>
                <span className={'badge ' + (equipo.disponibles ? 'green' : 'muted')}>
                  <i />{equipo.disponibles} disponibles
                </span>
              </div>
              <h2>{equipo.nombre}</h2>
              <p className="catalog-model">{equipo.modelo}</p>
                  {equipo.pendientes > 0 && <p>{equipo.pendientes} solicitadas en reservaciones por asignar.</p>}
                  {equipo.unidades.length ? equipo.unidades.filter(u => (!soloDisponibles || u.state === 'Disponible') && (coincide(equipo.nombre, equipo.modelo) || coincide(u.id, u.serial, u.model))).map(unidad => (
                    <Unidad key={unidad.id} unidad={unidad} pendiente={equipo.pendientes > 0} />
                  )) : <p>Sin unidades físicas registradas.</p>}
                  {onRegister && <RegistroUnidad equipo={equipo} onRegister={onRegister} />}
            </div>
          </article>
        ))}
      </div>
      {!visibles.length && !sueltas.length && (
        <section className="panel empty">
          <h3>{query || tipo || estado ? 'Sin coincidencias' : soloDisponibles ? 'No hay equipos disponibles' : 'El catálogo está vacío'}</h3>
        </section>
      )}
      {sueltas.length > 0 && (
        <section className="panel">
          <div className="panel-heading"><h2>Unidades sin modelo vinculado</h2></div>
          {sueltas.map(unidad => <Unidad key={unidad.id} unidad={unidad} />)}
        </section>
      )}
    </>
  );
}
