import { useRef, useState } from 'react';
import { api } from '../api.js';

export default function BotonRechazar({ cotizacion, onRechazada }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const enCurso = useRef(false);

  if (cotizacion.estado !== 'Pendiente') return null;

  async function rechazar(evento) {
    evento.preventDefault();
    if (enCurso.current) return;
    enCurso.current = true;
    setGuardando(true);
    setError('');
    try {
      const respuesta = await api.post(`/cotizaciones/${cotizacion.id}/rechazar`, { motivo: motivo.trim() });
      onRechazada?.(respuesta);
    } catch (fallo) {
      setError(fallo.message || 'No se pudo rechazar la cotización.');
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  if (!abierto) return (
    <button className="f-btn f-btn--secundario" type="button" onClick={() => setAbierto(true)}>Rechazar cotización</button>
  );

  return (
    <form className="rechazar-cotizacion f-tarjeta" onSubmit={rechazar} aria-label="Rechazar cotización">
      <h3>Rechazar cotización</h3>
      <p>Explica por qué no se puede aprobar. El motivo quedará guardado en esta cotización.</p>
      <div className="f-campo">
        <label htmlFor={`motivo-rechazo-${cotizacion.id}`}>Motivo del rechazo</label>
        <textarea id={`motivo-rechazo-${cotizacion.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)}
          maxLength={500} required rows={3} disabled={guardando} />
      </div>
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}
      <div className="rechazar-cotizacion__acciones">
        <button className="f-btn f-btn--secundario" type="button" onClick={() => { setAbierto(false); setError(''); }} disabled={guardando}>Cancelar</button>
        <button className="f-btn f-btn--primario" type="submit" disabled={guardando || !motivo.trim()}>
          {guardando ? 'Guardando…' : 'Confirmar rechazo'}
        </button>
      </div>
    </form>
  );
}
