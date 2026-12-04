// Complementa el PDF HU-11 de Katia sin modificar la respuesta del cliente (HU-08).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { descargarPdf } from '../logica/descargarPdf.js';
import './generarContrato.css';

const MAX_PDF = 5 * 1024 * 1024;

function datosIniciales(cliente) {
  return { nombreFiscal: cliente.empresa || cliente.nombre, rfc: '', domicilio: '', firmante: '' };
}

function direccionEntrega(cliente) {
  return [
    cliente.direccion, cliente.colonia && `Col. ${cliente.colonia}`,
    `${cliente.municipio}, Sonora`, cliente.codigoPostal && `C.P. ${cliente.codigoPostal}`,
  ].filter(Boolean).join(', ');
}

export default function GenerarContrato({ cotizacion, onFirmado }) {
  const [datos, setDatos] = useState(null);
  const [guardados, setGuardados] = useState(null);
  const [arrendadoraLista, setArrendadoraLista] = useState(false);
  const [firmado, setFirmado] = useState(null);
  const [editando, setEditando] = useState(false);
  const [copiarEntrega, setCopiarEntrega] = useState(false);
  const [archivo, setArchivo] = useState(null);
  const [confirmado, setConfirmado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    if (cotizacion.estado !== 'Aceptada') return undefined;
    let vigente = true;
    const inicial = datosIniciales(cotizacion.cliente);
    setCargando(true);
    setError('');
    api.get(`/cotizaciones/${cotizacion.id}/contrato/estado`)
      .then((estado) => {
        if (!vigente) return;
        setGuardados(estado.datos);
        setDatos(estado.datos || inicial);
        setEditando(!estado.datos);
        setFirmado(estado.firmado);
        onFirmado?.(Boolean(estado.firmado));
        setArrendadoraLista(estado.arrendadoraLista);
      })
      .catch((fallo) => { if (vigente) setError(fallo.message); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [cotizacion.id, cotizacion.estado]);

  if (cotizacion.estado !== 'Aceptada') return null;
  const ruta = `/cotizaciones/${cotizacion.id}/contrato`;
  const folio = String(cotizacion.folio).replace(/^COT-/, 'CTR-');

  async function ejecutar(accion) {
    if (ocupado) return;
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      await accion();
    } catch (fallo) {
      setError(fallo.message || 'No se pudo completar la acción.');
    } finally {
      setOcupado(false);
    }
  }

  function cambiar(campo, valor) {
    setDatos((actual) => ({ ...actual, [campo]: valor }));
  }

  function usarDireccion(marcado) {
    setCopiarEntrega(marcado);
    cambiar('domicilio', marcado ? direccionEntrega(cotizacion.cliente) : '');
  }

  function guardar(evento) {
    evento.preventDefault();
    void ejecutar(async () => {
      const respuesta = await api.patch(`${ruta}/datos`, datos);
      setDatos(respuesta.datos);
      setGuardados(respuesta.datos);
      setEditando(false);
      setCopiarEntrega(false);
      setAviso('Datos del contrato guardados. Revisa el PDF antes de pedir las firmas.');
    });
  }

  function seleccionarArchivo(evento) {
    setError('');
    setArchivo(evento.target.files?.[0] || null);
    setConfirmado(false);
  }

  function subir(evento) {
    evento.preventDefault();
    if (!archivo || !confirmado) return;
    void ejecutar(async () => {
      if (archivo.size > MAX_PDF || !/\.pdf$/i.test(archivo.name)) {
        throw new Error('Adjunta un PDF de máximo 5 MB.');
      }
      const respuesta = await fetch(`/api${ruta}/firmado`, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/pdf' }, body: archivo,
      });
      const resultado = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        if (respuesta.status === 401) window.dispatchEvent(new Event('sesion-expirada'));
        throw new Error(resultado.error || 'No se pudo adjuntar la copia firmada.');
      }
      setFirmado(resultado.firmado);
      onFirmado?.(true);
      setArchivo(null);
      setConfirmado(false);
      setAviso('Copia firmada registrada. Puedes descargarla cuando la necesites.');
    });
  }

  return (
    <section className="f-tarjeta contrato-panel" aria-labelledby="titulo-contrato">
      <div className="contrato-panel__encabezado">
        <h2 id="titulo-contrato">Contrato de renta</h2>
        {!cargando && <span className="f-chip f-chip--sutil">{firmado ? 'Copia firmada adjunta' : guardados ? 'Listo para firma' : 'Datos pendientes'}</span>}
      </div>
      <p>Completa los datos de las partes después de la aceptación. La dirección de entrega no es necesariamente el domicilio del contrato.</p>

      {cargando && <p role="status">Consultando contrato…</p>}
      {!cargando && !arrendadoraLista && (
        <p className="f-alerta contrato-panel__aviso">Falta configurar nombre, RFC, domicilio y firmante de la arrendadora en el servidor. Puedes guardar los datos del cliente, pero aún no generar el PDF para firma.</p>
      )}

      {!cargando && !firmado && editando && datos && (
        <form className="contrato-panel__form" onSubmit={guardar}>
          <h3>Datos de quien contrata</h3>
          <p>El nombre del contacto no implica que tenga facultades para firmar por una empresa.</p>
          <div className="f-campo">
            <label htmlFor="contrato-nombre">Nombre completo o razón social</label>
            <input id="contrato-nombre" value={datos.nombreFiscal} onChange={(e) => cambiar('nombreFiscal', e.target.value)} maxLength={150} required />
          </div>
          <div className="f-campo">
            <label htmlFor="contrato-rfc">RFC</label>
            <input id="contrato-rfc" value={datos.rfc} onChange={(e) => cambiar('rfc', e.target.value.toUpperCase())} maxLength={13} autoCapitalize="characters" placeholder="12 o 13 caracteres" required />
          </div>
          <div className="f-campo">
            <label htmlFor="contrato-firmante">Nombre de quien firma por el cliente</label>
            <input id="contrato-firmante" value={datos.firmante} onChange={(e) => cambiar('firmante', e.target.value)} maxLength={150} required />
          </div>
          <label className="contrato-panel__casilla">
            <input type="checkbox" checked={copiarEntrega} onChange={(e) => usarDireccion(e.target.checked)} />
            El cliente confirmó que la dirección de entrega también es su domicilio para este contrato
          </label>
          <div className="f-campo">
            <label htmlFor="contrato-domicilio">Domicilio para el contrato</label>
            <textarea id="contrato-domicilio" value={datos.domicilio} onChange={(e) => { setCopiarEntrega(false); cambiar('domicilio', e.target.value); }} maxLength={250} required />
          </div>
          <div className="contrato-panel__acciones">
            <button className="f-btn f-btn--primario" type="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar datos'}</button>
            {guardados && <button className="f-btn f-btn--secundario" type="button" disabled={ocupado} onClick={() => { setDatos(guardados); setEditando(false); setCopiarEntrega(false); setError(''); }}>Cancelar</button>}
          </div>
        </form>
      )}

      {!cargando && guardados && !editando && (
        <div className="contrato-panel__resumen">
          <strong>{guardados.nombreFiscal}</strong>
          <span>RFC: {guardados.rfc}</span>
          <span>Firmante: {guardados.firmante}</span>
          <span>Domicilio: {guardados.domicilio}</span>
          {!firmado && <button className="f-btn f-btn--secundario" type="button" disabled={ocupado} onClick={() => { setDatos(guardados); setEditando(true); setAviso(''); }}>Editar datos</button>}
        </div>
      )}

      {!cargando && guardados && arrendadoraLista && !editando && !firmado && (
        <>
          <button className="f-btn f-btn--secundario" type="button" disabled={ocupado}
            onClick={() => void ejecutar(() => descargarPdf(`/api${ruta}`, folio))}>
            Descargar contrato para firma
          </button>
          <form className="contrato-panel__form" onSubmit={subir}>
            <h3>Adjuntar copia firmada</h3>
            <p>Revisa que sea el contrato de esta cotización y que ambas partes lo hayan firmado. No se podrá sustituir automáticamente.</p>
            <div className="f-campo">
              <label htmlFor="contrato-archivo">PDF firmado (máximo 5 MB)</label>
              <input id="contrato-archivo" type="file" accept="application/pdf,.pdf" onChange={seleccionarArchivo} required />
            </div>
            <label className="contrato-panel__casilla">
              <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} required />
              Confirmo que revisé las firmas antes de adjuntar la copia
            </label>
            <button className="f-btn f-btn--primario" type="submit" disabled={ocupado || !archivo || !confirmado}>{ocupado ? 'Guardando…' : 'Guardar copia firmada'}</button>
          </form>
        </>
      )}

      {!cargando && firmado && (
        <div className="contrato-panel__firmado">
          <p>La copia firmada quedó guardada de forma privada; los datos ya no se pueden modificar.</p>
          <button className="f-btn f-btn--secundario" type="button" disabled={ocupado}
            onClick={() => void ejecutar(() => descargarPdf(`/api${ruta}/firmado`, `${folio}-firmado`))}>
            Descargar copia firmada
          </button>
        </div>
      )}
      {aviso && <p className="f-alerta f-alerta--exito" role="status">{aviso}</p>}
      {error && <p className="f-alerta f-alerta--error" role="alert">{error}</p>}
    </section>
  );
}
