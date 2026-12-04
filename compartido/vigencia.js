// Dueña: Katia · A1 Vigencia de la cotización (ajuste de la re-presentación del Sprint 1)
// R1 (Review del Sprint 2): los precios se respetan 15 días naturales desde que se aprueba la cotización.
// Mientras no se aprueba, cuenta desde que se pidió; si el cliente pidió cambios, desde su respuesta.
// En los tres casos es la fecha más reciente de las tres (backend/src/vigencia.js usa la misma regla).

export const DIAS_VIGENCIA = 15;

// Desde cuándo cuentan los 15 días: { creadaEn, respondidaEn, aprobadaEn } -> la más reciente.
export function inicioVigencia({ creadaEn, respondidaEn, aprobadaEn }) {
  // Parte de la solicitud (siempre existe) y se queda con la fecha más reciente.
  return [respondidaEn, aprobadaEn].filter(Boolean)
    .reduce((ultima, f) => (new Date(f) > new Date(ultima) ? f : ultima), creadaEn);
}

// Fecha en que vence la cotización.
export function venceEl(inicio) {
  const fecha = new Date(inicio);
  fecha.setDate(fecha.getDate() + DIAS_VIGENCIA);
  return fecha;
}

// «5 de diciembre de 2026»
export const fechaVigencia = (inicio) =>
  venceEl(inicio).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
