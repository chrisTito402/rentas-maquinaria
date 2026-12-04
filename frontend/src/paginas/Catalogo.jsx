// Dueño: Héctor · HU-01a Ver catálogo de equipos (KAN-6)
// Diseño: frame «1 · Catálogo de equipos» del Figma.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { dinero } from '@compartido/formato.js';
import Maquina from '../componentes/Maquina.jsx';
import FiltrosCatalogo from '../componentes/FiltrosCatalogo.jsx';
import { partesCaracteristicas } from '../logica/imagenEquipo.js';

const filtrosIniciales = { q: '', tipo: '', desde: '', hasta: '', soloDisponibles: false };

export default function Catalogo({ interno = false }) {
  const [equipos, setEquipos] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [filtros, setFiltros] = useState(filtrosIniciales);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const { q, tipo, desde, hasta, soloDisponibles } = filtros;
  const hayFiltros = Boolean(q.trim() || tipo || (interno && (desde || soloDisponibles)));

  useEffect(() => {
    let vigente = true;
    api.get(`/${interno ? 'interno/' : ''}equipos`)
      .then((datos) => {
        if (vigente) setTipos([...new Set(datos.map((equipo) => equipo.tipo))]
          .sort((a, b) => a.localeCompare(b, 'es')));
      })
      .catch(() => { /* La consulta principal muestra el error si la carga falla. */ });
    return () => { vigente = false; };
  }, [interno]);

  useEffect(() => {
    const parametros = new URLSearchParams();
    if (q.trim()) parametros.set('q', q.trim());
    if (tipo) parametros.set('tipo', tipo);
    if (interno && desde && hasta) {
      parametros.set('desde', desde);
      parametros.set('hasta', hasta);
    }
    if (interno && soloDisponibles) parametros.set('disponibles', '1');
    const consulta = parametros.toString();
    let vigente = true;
    setCargando(true);
    setError('');
    api.get(`/${interno ? 'interno/' : ''}equipos${consulta ? `?${consulta}` : ''}`)
      .then((datos) => {
        if (!vigente) return;
        setEquipos(datos);
      })
      .catch((fallo) => { if (vigente) setError(fallo.message || 'No se pudo cargar el catálogo.'); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [interno, q, tipo, desde, hasta, soloDisponibles]);

  return (
    <>
      <section className="catalogo-intro">
        <span><span className="f-chip f-chip--accion">{interno ? 'Solo personal · consulta de disponibilidad' : 'Sin crear cuenta · cotiza en minutos'}</span></span>
        <h1>{interno ? 'Catálogo interno de equipos' : 'Catálogo de equipos'}</h1>
        <p>{interno ? 'Consulta qué equipos y fechas están disponibles para la renta.' : 'Elige la maquinaria para tu proyecto y pide tu cotización con el costo de la renta.'}</p>
      </section>

      <FiltrosCatalogo filtros={filtros} tipos={tipos} onCambio={setFiltros} interno={interno} />
      {cargando && <p className="f-cargando" role="status">Cargando equipos…</p>}
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}

      {!cargando && !error && (
        <>
          <p className="catalogo-contador">Mostrando <strong>{equipos.length}</strong> {equipos.length === 1 ? 'equipo' : 'equipos'}</p>
          {equipos.length === 0 ? (
            <div className="f-tarjeta catalogo-vacio">
              {hayFiltros ? (
                <>
                  <h2>No hay equipos con esos filtros</h2>
                  <p>Prueba con otra búsqueda, tipo o rango de fechas.</p>
                  <button type="button" className="f-btn f-btn--primario"
                    onClick={() => setFiltros(filtrosIniciales)}>Limpiar filtros</button>
                </>
              ) : <p>Todavía no hay equipos en el catálogo.</p>}
            </div>
          ) : (
            <>
              <p className="catalogo-creditos">Fotografías ilustrativas · <a href="/creditos-fotos.html">Créditos y licencias</a></p>
              <div className="catalogo-rejilla">
                {equipos.map((equipo, indice) => (
                  <Link className="equipo-tarjeta" to={`/equipos/${equipo.id}`} key={equipo.id} style={{ '--i': indice }}>
                    <div className="equipo-tarjeta__media">
                      <Maquina equipo={equipo} indice={indice} />
                    </div>
                    <div className="equipo-tarjeta__body">
                      <div className="equipo-tarjeta__meta">
                        <span className="f-chip f-chip--sutil">{equipo.tipo}</span>
                        <span className="equipo-tarjeta__codigo">{equipo.modelo}</span>
                      </div>
                      <h2>{equipo.nombre}</h2>
                      {equipo.caracteristicas && (
                        <p className="equipo-tarjeta__specs">{partesCaracteristicas(equipo.caracteristicas).slice(0, 2).join(' · ')}</p>
                      )}
                      <div className="equipo-tarjeta__pie">
                        <div>
                          <span className="equipo-precio">{dinero(equipo.tarifaDia).replace('.00', '')}<small>/ día</small></span>
                          <span className="equipo-precio__nota">+ IVA</span>
                        </div>
                        <span className="equipo-tarjeta__accion">Ver fechas <img src="/img/iconos/flecha-derecha.svg" alt="" /></span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
