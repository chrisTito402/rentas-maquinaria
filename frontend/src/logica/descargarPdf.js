// Descarga un PDF del servidor (cotización HU-07 o contrato HU-11) con el nombre indicado.
// Fetch (en el mismo origen) incluye la cookie y permite mostrar un error si la sesión caducó.
// descargarPdf('/api/cotizaciones/48/pdf', 'COT-0048') -> baja «COT-0048.pdf» o lanza un Error con el mensaje
export async function descargarPdf(ruta, nombre) {
  const respuesta = await fetch(ruta, { credentials: 'same-origin' });
  if (!respuesta.ok) {
    if (respuesta.status === 401) window.dispatchEvent(new Event('sesion-expirada'));
    const datos = await respuesta.json().catch(() => ({}));
    throw new Error(datos.error || 'No se pudo generar el PDF.');
  }
  if (!respuesta.headers.get('content-type')?.includes('application/pdf')) {
    throw new Error('El servidor no devolvió un PDF.');
  }
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${String(nombre).replace(/[^A-Za-z0-9-]/g, '')}.pdf`;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
