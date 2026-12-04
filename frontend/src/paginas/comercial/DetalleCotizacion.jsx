// Dueños: Katia · HU-10 Consultar cotizaciones (KAN-19) · Héctor · HU-15a Aprobar cotización (KAN-15)
// Diseño: frames «2 · Detalle de solicitud», «3a · Confirmación: aprobada» y «3c · Aprobada: PDF y respuesta del cliente».
// Katia · HU-08: respuesta del cliente (RespuestaCliente). HU-15b: rechazo con motivo; PDF HU-07.
// Katia · HU-12: frame «3d · Aceptada: enviar a operativa» (EnviarOperativa).
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import BotonAprobar from '../../componentes/BotonAprobar.jsx';
import BotonRechazar from '../../componentes/BotonRechazar.jsx';
import { useSesion } from '../../auth/Sesion.jsx';
import IconoCheck from '../../componentes/IconoCheck.jsx';
import { EstadoCotizacion } from './Cotizaciones.jsx';
import AccionesCotizacionPdf from '../../componentes/AccionesCotizacionPdf.jsx';
import RespuestaCliente from '../../componentes/RespuestaCliente.jsx';
import EnviarOperativa, { NotasOperativa } from '../../componentes/EnviarOperativa.jsx';
import GenerarContrato from '../../componentes/GenerarContrato.jsx';
import { cargarOperacion } from '../../servicios/operacion.js';
import { etapaRenta } from '../../logica/flujo.js';
import { dinero } from '@compartido/formato.js';
import { DIAS_VIGENCIA, fechaVigencia, inicioVigencia as desdeCuando } from '@compartido/vigencia.js';
import { puedeCapturarCotizacion } from '@compartido/perfiles.js';

const corta = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const recibida = (iso) => new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function DetalleCotizacion() {
  const { id } = useParams();
  const { usuario } = useSesion();
  const editada = useLocation().state?.editada;   // HU-09: viene de guardar cambios
  const [cot, setCot] = useState(null);
  const [error, setError] = useState('');
  const [aprobadaAhora, setAprobadaAhora] = useState(false);
  const [seguimiento, setSeguimiento] = useState(null);
  const [falloSeguimiento, setFalloSeguimiento] = useState(false);
  const [intento, setIntento] = useState(0);
  const [avisoRespuesta, setAvisoRespuesta] = useState('');
  const [contratoFirmado, setContratoFirmado] = useState(false);

  useEffect(() => {
    let vigente = true;
    setCot(null); setError(''); setAprobadaAhora(false); setAvisoRespuesta('');
    setContratoFirmado(false);
    api.get(`/cotizaciones/${id}`).then((c) => { if (vigente) setCot(c); }).catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [id]);
  // Ya aprobada (o aceptada y enviada, HU-12): consulta en Operación si sus unidades ya se asignaron.
  const enOperacion = cot?.estado === 'Aceptada' && Boolean(cot?.enviadaOperativaEn);
  useEffect(() => {
    let vigente = true;
    setSeguimiento(null); setFalloSeguimiento(false);
    if (enOperacion) cargarOperacion()
      .then((data) => { if (vigente) setSeguimiento(data.rentals.filter((r) => String(r.cotizacionId) === id)); })
      .catch(() => { if (vigente) setFalloSeguimiento(true); });
    return () => { vigente = false; };
  }, [enOperacion, id, intento]);

  if (error) return (
    <div className="f-tarjeta confirmacion">
      <h1>No encontramos la cotización</h1>
      <p>{error}</p>
      <Link className="f-btn f-btn--primario" to="/comercial/cotizaciones">Volver a cotizaciones</Link>
    </div>
  );
  if (!cot) return <p className="f-cargando" role="status">Cargando cotización…</p>;
  const c = cot.cliente;
  // HU-07: el servidor solo entrega el PDF al personal comercial (pdf.rutas.js).
  const puedeDescargarPdf = ['admin', 'auxiliar'].includes(usuario?.rol);
  // R1: los 15 días cuentan desde la aprobación; si no se ha aprobado, desde que se pidió
  // o desde que el cliente pidió cambios (la fecha más reciente).
  const inicioVigencia = desdeCuando(cot);
  const motivoVigencia = inicioVigencia === cot.aprobadaEn ? 'desde que se aprobó'
    : inicioVigencia === cot.respondidaEn ? 'desde que el cliente pidió cambios' : 'desde que se pidió';

  // HU-08: después de registrar la respuesta, el detalle se actualiza sin recargar.
  function alResponder(r) {
    setCot((actual) => ({ ...actual, estado: r.estado, respondidaEn: r.respondidaEn }));
    setAvisoRespuesta({
      Aceptada: `Listo: el cliente aceptó la cotización ${r.folio}. Completa el contrato y adjunta su copia firmada antes de enviarla a operativa.`,
      'No aceptada': `La cotización ${r.folio} quedó como No aceptada y las fechas de sus equipos quedaron libres.`,
      Cambios: `La cotización ${r.folio} regresó a Pendiente y sus fechas quedaron libres. Edítala con lo que pidió el cliente y apruébala de nuevo.`,
    }[r.respuesta]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // HU-12: al enviarla, Operación ya la ve en «Por asignar».
  function alEnviar(r) {
    setCot((actual) => ({ ...actual, enviadaOperativaEn: r.enviadaEn, notasEntrega: r.notasEntrega }));
    setAvisoRespuesta(`Listo: la cotización ${r.folio} se envió a operativa. Ya aparece en Por asignar para que elijan las unidades.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (aprobadaAhora) return (
    <div className="detalle-aprobada">
      <section className="f-tarjeta confirmacion" role="status">
        <div className="confirmacion__icono"><IconoCheck /></div>
        <h1>Cotización aprobada</h1>
        <p>La cotización {cot.folio} quedó aprobada y su estado ya se actualizó en la lista.</p>
        <p className="f-alerta f-alerta--exito">Contacta al cliente por WhatsApp al {c.telefono} para darle seguimiento.</p>
        {puedeDescargarPdf && <AccionesCotizacionPdf cotizacion={cot} />}
        <p>El siguiente paso es registrar qué respondió el cliente. Si acepta, prepara el contrato y adjunta la copia firmada antes de enviar la cotización a Operación.</p>
        <div className="confirmacion__acciones">
          <button className="f-btn f-btn--primario" type="button" onClick={() => setAprobadaAhora(false)}>Registrar respuesta del cliente →</button>
          <Link className="f-btn f-btn--secundario" to="/comercial/cotizaciones">Volver a cotizaciones</Link>
        </div>
      </section>
      <span className="lista-preview__titulo">Así queda en la lista</span>
      <div className="f-tarjeta lista-preview">
        <strong>{cot.folio}</strong>
        <strong>{c.empresa || c.nombre}</strong>
        <EstadoCotizacion valor={cot.estado} />
      </div>
    </div>
  );

  return (
    <>
      <Link className="f-volver" to="/comercial/cotizaciones">← Volver a cotizaciones</Link>
      <header className="comercial-encabezado" style={{ marginTop: 12 }}>
        <div>
          <h1>Cotización {cot.folio} <EstadoCotizacion valor={cot.estado} /></h1>
          <p>Recibida el {recibida(cot.creadaEn)} desde {cot.origen === 'Web' ? 'el formulario web' : 'el panel'}
            {['Pendiente', 'Aprobada'].includes(cot.estado) && ` · Válida hasta el ${fechaVigencia(inicioVigencia)}`}
            {cot.estado === 'Aceptada' && cot.respondidaEn && ` · Aceptada por el cliente el ${recibida(cot.respondidaEn)}`}
            {cot.estado === 'Aceptada' && cot.enviadaOperativaEn && ` · Enviada a operativa el ${recibida(cot.enviadaOperativaEn)}`}
            {cot.estado === 'No aceptada' && cot.respondidaEn && ` · El cliente no la aceptó (${recibida(cot.respondidaEn)})`}</p>
        </div>
      </header>

      {editada === cot.folio && cot.estado === 'Pendiente' && (
        <p className="f-alerta f-alerta--exito" role="status" style={{ marginBottom: 16 }}>
          Se guardaron los cambios de {cot.folio}. El total ya se recalculó.
        </p>
      )}
      {avisoRespuesta && <p className="f-alerta f-alerta--exito" role="status" style={{ marginBottom: 16 }}>{avisoRespuesta}</p>}
      {cot.estado === 'Rechazada' && cot.motivoRechazo && (
        <section className="f-alerta detalle-rechazo" aria-label="Motivo de rechazo">
          <strong>Cotización rechazada</strong>
          <p>Motivo: {cot.motivoRechazo}</p>
        </section>
      )}
      {cot.estado === 'Aprobada' && (
        <p className="f-alerta" role="status" style={{ marginBottom: 16 }}>
          Esperando respuesta del cliente. Si acepta, registra su respuesta y prepara el contrato antes de enviarlo a Operación.
        </p>
      )}

      {/* A1: a los 15 días naturales el sistema la pasa a Vencida y libera sus fechas */}
      {cot.estado === 'Vencida' && (
        <p className="f-alerta" role="status" style={{ marginBottom: 16 }}>
          Esta cotización venció el {fechaVigencia(inicioVigencia)}: pasaron {DIAS_VIGENCIA} días {motivoVigencia} sin que se confirmara.
          Sus fechas quedaron libres. Si el cliente todavía la quiere, captura una nueva.
        </p>
      )}

      {enOperacion && (
        <section className="f-tarjeta detalle-bloque seguimiento" role="status" aria-labelledby="titulo-seguimiento">
          <h2 className="detalle-bloque__titulo" id="titulo-seguimiento">Seguimiento en Operación</h2>
          {falloSeguimiento ? (
            <><p>No se pudo consultar la asignación de unidades.</p><button className="f-btn f-btn--secundario" type="button" onClick={() => setIntento((n) => n + 1)}>Volver a intentar</button></>
          ) : seguimiento === null ? (
            <p className="f-cargando">Consultando el siguiente paso…</p>
          ) : seguimiento.length ? (
            <>
              <p>Las unidades ya están asignadas. Cada una avanza a su propio ritmo; abre su detalle para continuar.</p>
              <div className="seguimiento__unidades">
                {seguimiento.map((r) => <Link className="f-btn f-btn--secundario" key={r.id} to={`/comercial/rentas/${r.id}`}>{r.unit} · {etapaRenta(r).titulo} →</Link>)}
              </div>
            </>
          ) : (
            <>
              <p>La revisión comercial terminó. El siguiente paso es elegir las unidades físicas; todavía no se ha entregado ningún equipo.</p>
              <Link className="f-btn f-btn--primario" to={`/comercial/operacion/por-asignar?cotizacion=${cot.id}`}>Continuar a asignación →</Link>
            </>
          )}
        </section>
      )}

      <div className="detalle">
        <div className="detalle__columna">
          <section className="f-tarjeta detalle-bloque" aria-labelledby="titulo-cliente">
            <h2 className="detalle-bloque__titulo" id="titulo-cliente">Datos del cliente</h2>
            <div className="datos-cliente">
              <div><span>Empresa</span><strong>{c.empresa || 'Sin empresa'}</strong></div>
              <div><span>Contacto</span><strong>{c.nombre}</strong></div>
              <div><span>WhatsApp</span><strong>{c.telefono}</strong></div>
              <div><span>Correo</span><strong>{c.correo}</strong></div>
              <div className="ancho"><span>Dirección de entrega del equipo</span>
                <strong>{c.direccion}{c.colonia ? `, Col. ${c.colonia}` : ''} · {c.municipio}, Sonora{c.codigoPostal ? ` · C.P. ${c.codigoPostal}` : ''}</strong></div>
            </div>
          </section>

          <section className="f-tarjeta detalle-equipos" aria-labelledby="titulo-equipos">
            <h2 className="detalle-bloque__titulo" id="titulo-equipos">Equipos solicitados</h2>
            <table className="tabla-f">
              <thead><tr><th>Equipo</th><th>Fechas</th><th className="num">Días</th><th className="num">Tarifa/día</th><th className="num">Subtotal</th></tr></thead>
              <tbody>
                {cot.lineas.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.equipo}</strong>{l.cantidad > 1 && <span className="tabla-f__secundario">{l.cantidad} unidades</span>}</td>
                    <td>{corta(l.fechaInicio)} – {corta(l.fechaFin)}</td>
                    <td className="num">{l.dias}</td>
                    <td className="num">{dinero(l.tarifaDia)}</td>
                    <td className="num"><strong>{dinero(l.importe)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {cot.notas && (
            <section className="f-tarjeta detalle-bloque">
              <h2 className="detalle-bloque__titulo">Notas de entrega</h2>
              <p className="detalle-notas">{cot.notas}</p>
            </section>
          )}

          {/* HU-08: el administrador y el auxiliar registran lo que respondió el cliente */}
          {puedeDescargarPdf && <RespuestaCliente key={cot.id} cotizacion={cot} onRespondida={alResponder} />}
          {/* HU-12: notas para quien entrega el equipo */}
          {puedeDescargarPdf && <NotasOperativa key={`notas-${cot.id}`} cotizacion={cot} />}
        </div>

        <div className="detalle__columna">
          <section className="f-tarjeta detalle-bloque" aria-labelledby="titulo-costos">
            <h2 className="detalle-bloque__titulo" id="titulo-costos">Desglose de costos</h2>
            <div className="f-desglose">
              <div className="f-desglose__fila"><span>Subtotal de renta</span><strong>{dinero(cot.subtotal)}</strong></div>
              {/* HU-13b (Chris): envío por unidad al municipio de entrega */}
              <div className="f-desglose__fila"><span>Envío a {cot.cliente.municipio}</span><strong>{dinero(cot.envio ?? 0)}</strong></div>
              <div className="f-desglose__fila"><span>IVA 16 %</span><strong>{dinero(cot.iva)}</strong></div>
              <div className="f-desglose__total"><span>Total</span><strong style={{ color: 'var(--f-texto)' }}>{dinero(cot.total)}</strong></div>
            </div>
          </section>
          {/* HU-09 (Chris): solo se editan las Pendientes */}
          {cot.estado === 'Pendiente' && puedeCapturarCotizacion(usuario?.rol) && (
            <Link className="f-btn f-btn--secundario detalle-editar" to={`/comercial/cotizaciones/${cot.id}/editar`}>Editar cotización</Link>
          )}
          {/* Roles: solo el administrador aprueba; el auxiliar ve un aviso en lugar del botón */}
          {cot.estado === 'Pendiente' && usuario?.rol === 'admin' && (
            <div className="detalle-acciones">
              <BotonAprobar key={cot.id} cotizacion={cot} onAprobada={(r) => { setCot((actual) => ({ ...actual, estado: r.estado, aprobadaEn: r.aprobadaEn })); setAprobadaAhora(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
              <BotonRechazar key={`rechazar-${cot.id}`} cotizacion={cot} onRechazada={(r) => {
                setCot((actual) => ({ ...actual, estado: r.estado, motivoRechazo: r.motivoRechazo }));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }} />
            </div>
          )}
          {cot.estado === 'Pendiente' && usuario?.rol !== 'admin' && (
            <p className="f-alerta detalle-solo-admin">Solo el administrador puede aprobar esta cotización.</p>
          )}
          {cot.estado === 'Aprobada' && puedeDescargarPdf && <AccionesCotizacionPdf cotizacion={cot} />}
          {/* La Aceptada también descarga su cotización PDF. */}
          {cot.estado === 'Aceptada' && puedeDescargarPdf && <AccionesCotizacionPdf cotizacion={cot} />}
          {/* HU-11: contrato de la renta aceptada */}
          {puedeDescargarPdf && <GenerarContrato cotizacion={cot} onFirmado={setContratoFirmado} />}
          {puedeDescargarPdf && <EnviarOperativa key={`operativa-${cot.id}`} cotizacion={cot} contratoFirmado={contratoFirmado} onEnviada={alEnviar} />}
        </div>
      </div>
    </>
  );
}
