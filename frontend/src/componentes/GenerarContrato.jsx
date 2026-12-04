// Dueña: Katia · HU-11 Generar contrato de renta (Sprint 3)
// Botón «Generar contrato» en el detalle de una cotización Aceptada; baja el PDF CTR-xxxx.
// Uso: <GenerarContrato cotizacion={{ id, folio, estado }} />
import { useState } from 'react';
import { descargarPdf } from '../logica/descargarPdf.js';
import './accionesCotizacionPdf.css';

export default function GenerarContrato({ cotizacion }) {
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState('');
  if (cotizacion.estado !== 'Aceptada') return null;

  async function generar() {
    if (generando) return;
    setGenerando(true);
    setError('');
    try {
      await descargarPdf(`/api/cotizaciones/${cotizacion.id}/contrato`, String(cotizacion.folio).replace(/^COT-/, 'CTR-'));
    } catch (fallo) {
      setError(fallo.message || 'No se pudo generar el contrato.');
    } finally {
      setGenerando(false);
    }
  }

  return (
    <div className="acciones-pdf">
      <button className="f-btn f-btn--secundario" type="button" onClick={() => void generar()} disabled={generando}>
        {generando ? 'Generando contrato…' : 'Generar contrato'}
      </button>
      <p>Imprímelo para que el cliente lo firme al recibir el equipo.</p>
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}
    </div>
  );
}
