// Dueño: Chris · HU-09 Modificar cotización (KAN-14)
// La ruta /comercial/cotizaciones/:id/editar queda lista desde el PR de BASE.
// En HU-09 esta pantalla reutiliza FormCotizacion (sale de NuevaCotizacion) y guarda con PUT /api/cotizaciones/:id.
import { useParams } from 'react-router-dom';
import ProximoSprint from '../../componentes/ProximoSprint.jsx';

export default function EditarCotizacion() {
  const { id } = useParams();
  return (
    <ProximoSprint sprint={3} hu="HU-09" kan="KAN-14" titulo="Editar cotización" duenio="Chris">
      Aquí se va a editar la cotización {id}: equipos, cantidades, fechas, datos del cliente y notas.
    </ProximoSprint>
  );
}
