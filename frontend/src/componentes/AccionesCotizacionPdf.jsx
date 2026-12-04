import { useState } from 'react';
import { enlaceWhatsApp } from '../logica/enlaceWhatsApp.js';
import { descargarPdf } from '../logica/descargarPdf.js';
import './accionesCotizacionPdf.css';

export default function AccionesCotizacionPdf({ cotizacion }) {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState('');
  if (!['Aprobada', 'Aceptada'].includes(cotizacion.estado)) return null;
  // Frame 3d: ya aceptada solo se descarga; WhatsApp es para mandarla al cliente cuando está Aprobada.
  const paraEnviar = cotizacion.estado === 'Aprobada';

  const whatsapp = enlaceWhatsApp(cotizacion);

  async function descargar() {
    if (descargando) return;
    setDescargando(true);
    setError('');
    try {
      await descargarPdf(`/api/cotizaciones/${cotizacion.id}/pdf`, cotizacion.folio);
    } catch (fallo) {
      setError(fallo.message || 'No se pudo generar el PDF.');
    } finally {
      setDescargando(false);
    }
  }

  return (
    <div className="acciones-pdf">
      <button className="f-btn f-btn--secundario" type="button" onClick={descargar} disabled={descargando}>
        {descargando ? 'Preparando PDF…' : 'Descargar PDF'}
      </button>
      {paraEnviar && (whatsapp ? (
        <a className="f-btn f-btn--primario" href={whatsapp} target="_blank" rel="noopener noreferrer">
          Enviar por WhatsApp
        </a>
      ) : (
        <span className="f-alerta f-alerta--error">Falta un teléfono válido para abrir WhatsApp.</span>
      ))}
      {paraEnviar && <p>Descarga el PDF y adjúntalo manualmente en el chat. No se envía al aprobar la cotización.</p>}
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}
    </div>
  );
}
