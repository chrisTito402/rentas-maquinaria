// Las fechas de renta se comparan con el día de Hermosillo, no con la zona horaria del navegador.
const formatoHoy = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Hermosillo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function hoyMx(ahora = new Date()) {
  const partes = Object.fromEntries(formatoHoy.formatToParts(ahora).map(({ type, value }) => [type, value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export const esPasada = (dia, ahora = new Date()) => dia < hoyMx(ahora);
