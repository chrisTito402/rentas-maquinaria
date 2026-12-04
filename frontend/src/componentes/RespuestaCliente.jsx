// Dueña: Katia · HU-08 Registrar respuesta del cliente (KAN-18)
// Diseño: tarjeta «Respuesta del cliente» del frame «3c · Aprobada: PDF y respuesta del cliente».
// Uso: <RespuestaCliente cotizacion={{ id, folio, estado }} onRespondida={(r) => ...} />
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import './respuestaCliente.css';

// «No aceptada» y «Pide cambios» liberan las fechas, por eso piden confirmar.
const OPCIONES = [
  { valor: 'Aceptada', texto: 'Aceptada' },
  { valor: 'No aceptada', texto: 'No aceptada', titulo: '¿El cliente no aceptó?',
    aviso: 'La cotización quedará como No aceptada y las fechas de sus equipos quedarán libres para otros clientes.' },
  { valor: 'Cambios', texto: 'Pide cambios', titulo: '¿El cliente pidió cambios?',
    aviso: 'La cotización regresará a Pendiente para que la edites y la apruebes de nuevo. Mientras tanto, las fechas de sus equipos quedan libres.' },
];

export default function RespuestaCliente({ cotizacion, onRespondida }) {
  const [porConfirmar, setPorConfirmar] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const enCurso = useRef(false);
  const dialogo = useRef(null);

  useEffect(() => {
    if (!porConfirmar) return undefined;
    dialogo.current?.querySelector('button')?.focus();
    const alTeclear = (e) => { if (e.key === 'Escape' && !enCurso.current) setPorConfirmar(null); };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [porConfirmar]);

  if (cotizacion.estado !== 'Aprobada') return null;

  async function registrar(respuesta) {
    if (enCurso.current) return;
    enCurso.current = true;
    setGuardando(true);
    setError('');
    try {
      const r = await api.post(`/cotizaciones/${cotizacion.id}/respuesta`, { respuesta });
      setPorConfirmar(null);
      if (onRespondida) onRespondida({ ...r, respuesta });
    } catch (fallo) {
      setPorConfirmar(null);
      setError(fallo.message || 'No se pudo registrar la respuesta.');
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  function elegir(opcion) {
    if (opcion.aviso) setPorConfirmar(opcion);
    else registrar(opcion.valor);
  }

  return (
    <section className="f-tarjeta detalle-bloque respuesta-cliente" aria-labelledby="titulo-respuesta">
      <h2 className="detalle-bloque__titulo" id="titulo-respuesta">Respuesta del cliente</h2>
      <fieldset className="respuesta-cliente__opciones" disabled={guardando}>
        <legend>¿Qué respondió el cliente por WhatsApp?</legend>
        <div className="respuesta-cliente__botones">
          {OPCIONES.map((o) => (
            <button key={o.valor} className="f-btn f-btn--secundario" type="button" onClick={() => elegir(o)}>
              {guardando && !porConfirmar && o.valor === 'Aceptada' ? 'Guardando…' : o.texto}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="respuesta-cliente__ayuda">
        Elige la respuesta del cliente. "No aceptada" y "Pide cambios" liberan las fechas: te pediremos confirmar.
      </p>
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}

      {porConfirmar && (
        <div className="dialogo-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget && !guardando) setPorConfirmar(null); }}>
          <div ref={dialogo} className="dialogo" role="alertdialog" aria-modal="true"
            aria-labelledby="titulo-confirmar-respuesta" aria-describedby="aviso-confirmar-respuesta">
            <span className="dialogo__asa" aria-hidden="true" />
            <h2 id="titulo-confirmar-respuesta">{porConfirmar.titulo}</h2>
            <p id="aviso-confirmar-respuesta">{porConfirmar.aviso}</p>
            <div className="dialogo__acciones">
              <button className="f-btn f-btn--secundario" type="button" onClick={() => setPorConfirmar(null)} disabled={guardando}>
                Cancelar
              </button>
              <button className="f-btn f-btn--primario" type="button" onClick={() => registrar(porConfirmar.valor)} disabled={guardando}>
                {guardando ? 'Guardando…' : `Sí, ${porConfirmar.texto.toLowerCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
