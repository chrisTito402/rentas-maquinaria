// Dueña: Katia · HU-12 Enviar rentas aceptadas a operativa (KAN-20)
// Diseño: frame «3d · Aceptada: enviar a operativa».
// Las notas van en la columna izquierda y el botón en la derecha; el textarea se une al formulario con form="form-operativa".
import { useRef, useState } from 'react';
import { api } from '../api.js';
import './enviarOperativa.css';

const MAX_NOTAS = 500;

export function NotasOperativa({ cotizacion }) {
  if (cotizacion.estado !== 'Aceptada') return null;
  const enviada = Boolean(cotizacion.enviadaOperativaEn);
  if (enviada && !cotizacion.notasEntrega) return null;
  return (
    <section className="f-tarjeta detalle-bloque" aria-labelledby="titulo-notas-operativa">
      <h2 className="detalle-bloque__titulo" id="titulo-notas-operativa">Notas de entrega para operativa</h2>
      {enviada ? (
        <p className="detalle-notas">{cotizacion.notasEntrega}</p>
      ) : (
        <div className="f-campo">
          <textarea name="notasEntrega" form="form-operativa" maxLength={MAX_NOTAS} aria-labelledby="titulo-notas-operativa"
            placeholder="Ej. Acceso por la puerta 3, se requiere operador certificado" />
        </div>
      )}
    </section>
  );
}

export default function EnviarOperativa({ cotizacion, onEnviada }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enCurso = useRef(false);

  if (cotizacion.estado !== 'Aceptada' || cotizacion.enviadaOperativaEn) return null;

  async function enviar(e) {
    e.preventDefault();
    if (enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError('');
    try {
      const notasEntrega = new FormData(e.currentTarget).get('notasEntrega') ?? '';
      const r = await api.post(`/cotizaciones/${cotizacion.id}/operativa`, { notasEntrega });
      if (onEnviada) onEnviada(r);
    } catch (fallo) {
      setError(fallo.message || 'No se pudo enviar a operativa.');
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  }

  return (
    <form id="form-operativa" className="enviar-operativa" onSubmit={(e) => void enviar(e)}>
      <button className="f-btn f-btn--primario" type="submit" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Enviar a operativa'}
      </button>
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}
      <p className="enviar-operativa__ayuda">
        Se envían cliente, equipos, fechas, municipio, dirección y notas de entrega al área operativa.
      </p>
    </form>
  );
}
