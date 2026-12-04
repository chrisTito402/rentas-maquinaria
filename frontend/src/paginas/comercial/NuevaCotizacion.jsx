// Dueño: Katia · HU-05 Crear cotización desde el panel (KAN-13)
// Diseño: frames «4 · Nueva cotización (panel)» y «4b · Nueva cotización: elegir fechas» del Figma.
// El formulario vive en FormCotizacion.jsx para reutilizarlo al editar (HU-09).
import { Navigate, useNavigate } from 'react-router-dom';
import { useSesion } from '../../auth/Sesion.jsx';
import { puedeCapturarCotizacion } from '@compartido/perfiles.js';
import { api } from '../../api.js';
import FormCotizacion from './FormCotizacion.jsx';

export default function NuevaCotizacion() {
  const { usuario } = useSesion();
  const navegar = useNavigate();
  if (!puedeCapturarCotizacion(usuario.rol)) return <Navigate to="/comercial/cotizaciones" replace />;
  return (
    <FormCotizacion
      titulo="Nueva cotización"
      descripcion="Para clientes que piden por teléfono o WhatsApp. Se guarda como Pendiente."
      textoBoton="Guardar cotización"
      // Ajuste A2
      nota="Se guarda con un folio nuevo y estado Pendiente. No compromete al cliente ni a la empresa ni aparta equipos hasta que se apruebe."
      onGuardar={async (datos) => {
        const respuesta = await api.post('/cotizaciones/panel', datos);
        navegar(`/comercial/cotizaciones/${respuesta.id}`);
      }}
    />
  );
}
