// Dueño: Chris · HU-09 Modificar cotización (KAN-14)
// Diseño: frame «5 · Editar cotización (panel)» del Figma.
// Reutiliza FormCotizacion y guarda con PUT /api/cotizaciones/:id (mismas validaciones que al crear).
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useSesion } from '../../auth/Sesion.jsx';
import { puedeCapturarCotizacion } from '@compartido/perfiles.js';
import FormCotizacion from './FormCotizacion.jsx';

// La cotización como la regresa GET /api/cotizaciones/:id → lo que espera el formulario.
export function aFormulario(cot) {
  const c = cot.cliente;
  return {
    cliente: {
      nombre: c.nombre ?? '', telefono: (c.telefono ?? '').trim(), correo: c.correo ?? '', empresa: c.empresa ?? '',
      codigoPostal: c.codigoPostal ?? '', municipio: c.municipio ?? '', colonia: c.colonia ?? '', direccion: c.direccion ?? '',
    },
    notas: cot.notas ?? '',
    lineas: cot.lineas.map((l) => ({
      equipoId: String(l.equipoId), cantidad: l.cantidad,
      fechaInicio: String(l.fechaInicio).slice(0, 10), fechaFin: String(l.fechaFin).slice(0, 10),
    })),
  };
}

export default function EditarCotizacion() {
  const { usuario } = useSesion();
  return puedeCapturarCotizacion(usuario.rol) ? <Edicion /> : <Navigate to="/comercial/cotizaciones" replace />;
}

function Edicion() {
  const { id } = useParams();
  const navegar = useNavigate();
  const [cot, setCot] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    setCot(null); setError('');
    api.get(`/cotizaciones/${id}`).then((c) => { if (vigente) setCot(c); }).catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [id]);

  if (error) return (
    <div className="f-tarjeta confirmacion">
      <h1>No encontramos la cotización</h1>
      <p>{error}</p>
      <Link className="f-btn f-btn--primario" to="/comercial/cotizaciones">Volver a cotizaciones</Link>
    </div>
  );
  if (!cot) return <p className="f-cargando" role="status">Cargando cotización…</p>;

  if (cot.estado !== 'Pendiente') return (
    <div className="f-tarjeta confirmacion">
      <h1>No se puede editar</h1>
      <p>La cotización {cot.folio} está {cot.estado}: solo se editan las cotizaciones Pendientes.</p>
      <Link className="f-btn f-btn--primario" to={`/comercial/cotizaciones/${cot.id}`}>Volver a la cotización</Link>
    </div>
  );

  return (
    <FormCotizacion
      key={cot.id}
      inicial={aFormulario(cot)}
      titulo={`Editar cotización ${cot.folio}`}
      descripcion="Ajusta los equipos, las fechas o los datos del cliente. Se conservan el folio, el origen y la fecha de creación."
      textoBoton="Guardar cambios"
      volverA={`/comercial/cotizaciones/${cot.id}`}
      textoVolver="← Volver a la cotización"
      nota="El total se recalcula al guardar. La cotización sigue Pendiente y no aparta equipos hasta que se apruebe."
      onGuardar={async (datos) => {
        await api.put(`/cotizaciones/${cot.id}`, datos);
        navegar(`/comercial/cotizaciones/${cot.id}`, { state: { editada: cot.folio } });
      }}
    />
  );
}
