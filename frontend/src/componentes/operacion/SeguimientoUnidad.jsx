import { Link } from 'react-router-dom';
import { trabajoAbierto } from '@compartido/operacion/taller.js';

const fecha = dia => dia ? new Date(dia + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin registrar';
const tonos = { Disponible: 'libre', Apartado: 'reserva', 'En preparación': 'pendiente', 'En renta': 'cliente', 'En revisión': 'pendiente', 'En mantenimiento': 'taller', 'Fuera de servicio': 'urgente' };

export default function SeguimientoUnidad({ unidad, rentas }) {
  const entregas = rentas.filter(r => r.delivery && !r.return && r.status === 'En renta');
  const devueltas = rentas.filter(r => r.return?.date).sort((a,b) => b.return.date.localeCompare(a.return.date));
  const vigentes = rentas.filter(r => !['Cerrada', 'Cancelada'].includes(r.status));
  const mostrar = vigentes.length ? vigentes : devueltas.slice(0, 1);
  let ubicacion = 'Sin ubicación física registrada';
  if (trabajoAbierto(unidad)) ubicacion = 'En taller · ingreso registrado';
  else if (entregas.length === 1) ubicacion = [entregas[0].client, entregas[0].address || entregas[0].site].filter(Boolean).join(' · ') || 'Con el cliente';
  else if (entregas.length > 1) ubicacion = 'Confirmar ubicación: hay varias entregas abiertas';
  else if (devueltas.length) ubicacion = 'Último regreso registrado el ' + fecha(devueltas[0].return.date);
  return <section className="panel seguimiento-unidad"><h2>Seguimiento del equipo</h2>
    <p><span className={'marca-estado ' + (tonos[unidad.state] || '')}>{unidad.state}</span></p>
    <strong>Última ubicación registrada</strong><p>{ubicacion}</p>
    {mostrar.map(r => <div className="seguimiento-renta" key={r.id}>
      <Link to={'/comercial/rentas/' + encodeURIComponent(r.id)}>{r.commercial || r.id} · {r.client}</Link>
      <dl><div><dt>Devolución prevista</dt><dd>{fecha(r.end)}</dd></div>
        <div><dt>Recolección acordada</dt><dd>{r.collection ? [fecha(r.collection.date), r.collection.time].filter(Boolean).join(' · ') : 'Sin programar'}</dd></div>
        <div><dt>Devolución registrada</dt><dd>{r.return ? fecha(r.return.date) : 'Pendiente'}</dd></div></dl>
    </div>)}
  </section>;
}
