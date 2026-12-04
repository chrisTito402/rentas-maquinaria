import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import Layout from './componentes/Layout.jsx';
import Catalogo from './paginas/Catalogo.jsx';
import DetalleEquipo from './paginas/DetalleEquipo.jsx';
import MiCotizacion from './paginas/MiCotizacion.jsx';
import Operacion from './paginas/operacion/FlujoOperacion.jsx';
import PanelLayout from './paginas/comercial/PanelLayout.jsx';
import CotizacionesComercial from './paginas/comercial/Cotizaciones.jsx';
import DetalleCotizacionComercial from './paginas/comercial/DetalleCotizacion.jsx';
import NuevaCotizacion from './paginas/comercial/NuevaCotizacion.jsx';
import EditarCotizacion from './paginas/comercial/EditarCotizacion.jsx';   // HU-09 · Chris
import Cuentas from './auth/Cuentas.jsx';
import Login from './auth/Login.jsx';
import { RequiereSesion } from './auth/Sesion.jsx';

// Enlaces anteriores: /admin/... y /panel/cotizaciones/... llevan al panel comercial.
function RutaAnterior({ comercial = false }) {
  const { seccion, id } = useParams();
  const destino = comercial ? `cotizaciones${id ? '/' + id : ''}`
    : ({ inicio: 'inicio', equipos: 'inventario', registros: 'historial', historial: 'historial', apartados: 'operacion/por-asignar' }[seccion] || (['preparacion', 'rentas', 'revision', 'mantenimiento'].includes(seccion) ? 'operacion/' + seccion : 'inicio'));
  return <Navigate to={'/comercial/' + destino} replace />;
}

// El panel de Gestión se integró en /comercial: /gestion/x/y pasa a /comercial/x/y.
function RutaGestion() {
  const { pathname, search } = useLocation();
  return <Navigate to={pathname.replace(/^\/gestion/, '/comercial') + search} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequiereSesion />}>
      <Route path="/comercial" element={<PanelLayout />}>
        <Route index element={<Navigate to="inicio" replace />} />
        <Route path="cuentas" element={<Cuentas />} />
        <Route path="inicio" element={<Operacion vista="inicio" />} />
        <Route path="catalogo" element={<Catalogo interno />} />
        <Route path="cotizaciones" element={<CotizacionesComercial />} />
        <Route path="cotizaciones/nueva" element={<NuevaCotizacion />} />
        <Route path="cotizaciones/:id/editar" element={<EditarCotizacion />} />
        <Route path="cotizaciones/:id" element={<DetalleCotizacionComercial />} />
        <Route path="operacion" element={<Navigate to="por-asignar" replace />} />
        <Route path="operacion/:seccion" element={<Operacion />} />
        <Route path="rentas/:rentaId" element={<Operacion vista="detalle" />} />
        <Route path="inventario/:unidadId" element={<Operacion vista="unidad" />} />
        <Route path="inventario" element={<Operacion vista="equipos" />} />
        <Route path="historial" element={<Operacion vista="historial" />} />
        <Route path="*" element={<Navigate to="/comercial/inicio" replace />} />
      </Route>
      </Route>
      <Route path="/gestion/*" element={<RutaGestion />} />
      <Route path="/admin/:seccion?" element={<RutaAnterior />} />
      <Route path="/panel/cotizaciones/:id?" element={<RutaAnterior comercial />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Catalogo />} />
        <Route path="/equipos/:id" element={<DetalleEquipo />} />
        <Route path="/mi-cotizacion" element={<MiCotizacion />} />
        <Route path="*" element={<p>Página no encontrada.</p>} />
      </Route>
    </Routes>
  );
}
