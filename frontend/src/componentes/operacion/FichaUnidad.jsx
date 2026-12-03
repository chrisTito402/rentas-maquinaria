import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { trabajoAbierto } from '@compartido/operacion/taller.js';

import SeguimientoUnidad from './SeguimientoUnidad.jsx';
import EquipmentCalendar from './EquipmentCalendar.jsx';
import './fichaUnidad.css';

const acciones = { programar: 'Programar preventivo', ingresar: 'Registrar ingreso a taller', trabajo: 'Registrar trabajo', liberar: 'Liberar equipo', baja: 'Registrar baja de la unidad' };

function FormularioTaller({ unidad, guardar }) {
  const abierta = trabajoAbierto(unidad);
  const [accion, setAccion] = useState('');
  const [error, setError] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const permitidas = abierta ? ['trabajo', 'liberar', 'programar'] : ['ingresar', 'programar', 'baja'];
  async function enviar(e) {
    e.preventDefault();
    const campos = Object.fromEntries(new FormData(e.currentTarget));
    setError(''); setEnCurso(true);
    try { await guardar(unidad.id, accion, campos); setAccion(''); }
    catch (fallo) { setError(fallo.message); }
    finally { setEnCurso(false); }
  }
  return <section className="panel ficha-taller"><h2>Taller y preventivos</h2>
    <label className="field">Movimiento<select value={accion} disabled={enCurso} onChange={e => { setAccion(e.target.value); setError(''); }}>
      <option value="">Elige una opción</option>{permitidas.map(a => <option key={a} value={a}>{acciones[a]}</option>)}</select></label>
    {accion && <form className="form-grid" key={accion} onSubmit={enviar}>
      <label className="field">Fecha<input name="date" required type="date" defaultValue={new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Hermosillo' })} /></label>
      {accion === 'ingresar' && <label className="field">Preventivo relacionado<select name="plan"><option value="">Ingreso sin cita</option>{unidad.taller?.filter(o => o.estado === 'Programado').map(o => <option key={o.at} value={o.at}>{o.fecha} · {o.detalle}</option>)}</select></label>}
      <label className="field ficha-motivo">{accion === 'liberar' ? 'Revisión final' : accion === 'trabajo' ? 'Trabajo realizado' : 'Motivo'}<textarea name="notes" maxLength={2000} required /></label>
      {['trabajo','liberar'].includes(accion) && <label className="field">Mecánico<input name="mechanic" required maxLength={100} /></label>}
      {accion === 'baja' && <><label className="field">Revisión del mecánico<textarea name="mechanic" required maxLength={2000} /></label><label className="field">Autorización de Gerencia<input name="authorization" required maxLength={2000} /></label></>}
      {accion === 'trabajo' && <label className="field">Resultado<input name="result" required maxLength={2000} /></label>}
      <div className="ficha-guardar"><button type="submit" className="button dark" disabled={enCurso}>{enCurso ? 'Guardando…' : 'Guardar movimiento'}</button></div>
    </form>}{error && <p role="alert">{error}</p>}
  </section>;
}

export default function FichaUnidad({ unidad, rentas, guardar }) {
  const navigate = useNavigate();
  const inventario = '/comercial/inventario' + useLocation().search;
  if (!unidad) return <section className="panel"><h1>No encontramos la unidad</h1><Link to={inventario}>Volver al inventario</Link></section>;
  const movimientos = rentas.flatMap(r => (r.events ?? []).map(ev => ({ ...ev, renta: r.id })));
  for (const orden of unidad.taller ?? []) {
    for (const registro of [orden, orden.ingreso, ...(orden.trabajos ?? []), orden.salida].filter(Boolean)) {
      if (registro === orden && orden.ingreso?.at === orden.at) continue;
      movimientos.push({ ...registro, text: registro.detalle });
    }
  }
  if (unidad.baja) movimientos.push({ ...unidad.baja, text: 'Baja · ' + unidad.baja.detalle + ' · ' + unidad.baja.revision + ' · Autorizó ' + unidad.baja.autorizacion });
  movimientos.sort((a, b) => b.at.localeCompare(a.at));
  return <div className="detalle-unidad"><Link to={inventario}>← Volver al inventario</Link>
    <header className="page-heading"><div><h1>{unidad.name || unidad.id}</h1><p>Unidad {unidad.id}{unidad.model && <> · {unidad.model}</>}{unidad.serial && <> · Serie {unidad.serial}</>}</p></div></header>
    <div className="ficha-columnas"><aside className="panel ficha-agenda"><EquipmentCalendar unit={unidad} rentals={rentas} onOpenRental={id => navigate('/comercial/rentas/' + encodeURIComponent(id))} /></aside><div className="ficha-registros">
    <SeguimientoUnidad unidad={unidad} rentas={rentas} />
    {guardar && !unidad.baja && <FormularioTaller unidad={unidad} guardar={guardar} />}
    <section className="panel"><h2>Movimientos de la unidad</h2>
      {!movimientos.length && <p>Sin movimientos registrados</p>}
      <ol>{movimientos.map((m, i) => <li key={m.at + i}>{new Date(m.at).toLocaleString('es-MX')} · {m.text} · {m.by || 'Sin registrar'} {m.renta && <Link to={'/comercial/rentas/' + encodeURIComponent(m.renta)}>{m.renta}</Link>}</li>)}</ol>
    </section>
    <section className="panel"><h2>Historial de taller</h2>
      {!unidad.taller?.length && <p>Sin registros de taller</p>}
      {unidad.taller?.slice().reverse().map(o => <article key={o.at}><h3>{o.estado} · {o.fecha}</h3><p>{o.detalle} · {o.by}</p>
        {o.ingreso && <p>Ingreso {o.ingreso.fecha} · {o.ingreso.detalle} · {o.ingreso.by}</p>}
        {o.trabajos.map(t => <p key={t.at}>{t.fecha} · {t.mecanico} · {t.detalle} · {t.resultado}</p>)}
        {o.salida && <p>Salida {o.salida.fecha} · {o.salida.detalle} · {o.salida.mecanico}</p>}</article>)}
    </section><section className="panel"><h2>Rentas de la unidad</h2>
      {!rentas.length && <p>Sin rentas registradas</p>}
      {rentas.map(r => <p key={r.id}><Link to={'/comercial/rentas/' + encodeURIComponent(r.id)}>{r.id} · {r.client} · {r.status}</Link></p>)}</section></div></div></div>;
}
