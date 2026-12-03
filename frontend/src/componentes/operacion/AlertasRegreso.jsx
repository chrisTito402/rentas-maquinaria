import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildAlerts } from '@compartido/operacion/alertas.js';

export default function AlertasRegreso({ data }) {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(new Date()), 60000);
    return () => clearInterval(reloj);
  }, []);
  const avisos = buildAlerts(data, ahora).filter(a => ['rentas', 'recolecciones', 'revision'].includes(a.kind));
  return <section className="panel alertas-regreso"><h2>Alertas de devolución y recolección</h2>
    {avisos.length ? <ul>{avisos.map(a => <li key={a.id}>
      <span className={'marca-estado ' + (a.priority === 'alta' ? 'urgente' : 'pendiente')}>{a.title}</span>
      <Link to={'/comercial/rentas/' + encodeURIComponent(a.rentalId)}>{a.unitId} · {a.client} · {a.date}</Link>
    </li>)}</ul> : <p>Sin alertas de regreso por atender hoy</p>}
  </section>;
}
