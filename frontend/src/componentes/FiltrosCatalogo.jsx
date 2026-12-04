import { useState } from 'react';
import CalendarioRango from './CalendarioRango.jsx';

const fechaCorta = (iso) => iso.split('-').reverse().join('/');

export default function FiltrosCatalogo({ filtros, tipos, onCambio, interno = false }) {
  const [calendarioAbierto, setCalendarioAbierto] = useState(false);
  const { q, tipo, desde, hasta, soloDisponibles } = filtros;
  const cambiar = (campos) => onCambio((actuales) => ({ ...actuales, ...campos }));
  const rango = desde
    ? hasta ? `${fechaCorta(desde)} – ${fechaCorta(hasta)}` : `Desde ${fechaCorta(desde)}`
    : 'Elegir fechas';

  return (
    <section className={`f-tarjeta catalogo-filtros${interno ? ' catalogo-filtros--interno' : ''}`} aria-label="Filtros del catálogo">
      <div className="f-campo catalogo-filtros__buscar">
        <label htmlFor="buscar-equipo">Buscar equipo</label>
        <input id="buscar-equipo" type="search" value={q} maxLength={100} placeholder="Nombre o modelo"
          onChange={(e) => cambiar({ q: e.target.value })} />
      </div>
      <div className="f-campo">
        <label htmlFor="tipo-equipo">Tipo de maquinaria</label>
        <select id="tipo-equipo" value={tipo} onChange={(e) => cambiar({ tipo: e.target.value })}>
          <option value="">Todos los tipos</option>
          {tipos.map((nombre) => <option key={nombre} value={nombre}>{nombre}</option>)}
        </select>
      </div>
      {interno && (
        <>
          <div className="f-campo catalogo-filtros__fechas">
            <span id="etiqueta-fechas" className="catalogo-filtros__etiqueta">Fechas libres</span>
            <button type="button" className="catalogo-filtros__boton-fechas"
              aria-labelledby="etiqueta-fechas texto-fechas" aria-expanded={calendarioAbierto}
              onClick={() => setCalendarioAbierto((abierto) => !abierto)}>
              <span id="texto-fechas">{rango}</span><span aria-hidden="true">▾</span>
            </button>
            {calendarioAbierto && (
              <div className="catalogo-filtros__calendario">
                <CalendarioRango inicio={desde} fin={hasta}
                  onCambio={(inicio, fin) => {
                    cambiar({ desde: inicio, hasta: fin });
                    if (fin) setCalendarioAbierto(false);
                  }} />
                {desde && <button type="button" className="f-enlace"
                  onClick={() => cambiar({ desde: '', hasta: '' })}>Quitar fechas</button>}
              </div>
            )}
          </div>
          <label className="catalogo-filtros__disponibles">
            <input type="checkbox" checked={soloDisponibles}
              onChange={(e) => cambiar({ soloDisponibles: e.target.checked })} />
            Solo disponibles
          </label>
        </>
      )}
    </section>
  );
}
