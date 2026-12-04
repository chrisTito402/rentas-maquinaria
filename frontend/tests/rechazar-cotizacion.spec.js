import { test, expect } from '@playwright/test';

const cotizacion = (estado, motivoRechazo = null) => ({
  id: 48, folio: 'COT-0048', origen: 'Panel', estado, motivoRechazo,
  creadaEn: '2026-12-03T10:00:00.000Z', notas: '', subtotal: 7200, envio: 1000, iva: 1312, total: 9512,
  cliente: { nombre: 'Ana Valenzuela', empresa: 'Constructora Valle', telefono: '6441234567',
    correo: 'ana@example.com', municipio: 'Cajeme', direccion: 'Calle 5 de Febrero 120' },
  lineas: [{ id: 1, equipo: 'Montacargas Toyota', cantidad: 2, fechaInicio: '2027-01-25',
    fechaFin: '2027-01-27', dias: 3, tarifaDia: 1200, importe: 7200 }],
});

async function preparar(page, rol = 'admin', inicial = 'Pendiente') {
  let estado = inicial;
  let motivo = null;
  const solicitudes = [];
  await page.route('**/api/auth/sesion', route => route.fulfill({ json: { usuario: { id: 1, nombre: 'Personal', rol } } }));
  await page.route('**/api/cotizaciones/48', route => route.fulfill({ json: cotizacion(estado, motivo) }));
  await page.route('**/api/cotizaciones/48/rechazar', route => {
    const datos = route.request().postDataJSON();
    solicitudes.push(datos);
    estado = 'Rechazada';
    motivo = datos.motivo;
    return route.fulfill({ json: { id: 48, folio: 'COT-0048', estado, motivoRechazo: motivo } });
  });
  return solicitudes;
}

test('HU-15b · el administrador confirma el motivo y ve el rechazo al recargar (1280 px)', async ({ page }) => {
  const solicitudes = await preparar(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/comercial/cotizaciones/48');
  await page.getByRole('button', { name: 'Rechazar cotización' }).click();
  const formulario = page.getByRole('form', { name: 'Rechazar cotización' });
  await expect(formulario.getByRole('button', { name: 'Confirmar rechazo' })).toBeDisabled();
  await formulario.getByLabel('Motivo del rechazo').fill('  No hay unidades para estas fechas.  ');
  await formulario.getByRole('button', { name: 'Cancelar' }).click();
  expect(solicitudes).toHaveLength(0);
  await page.getByRole('button', { name: 'Rechazar cotización' }).click();
  await formulario.getByRole('button', { name: 'Confirmar rechazo' }).click();
  await expect(page.getByRole('region', { name: 'Motivo de rechazo' })).toContainText('No hay unidades para estas fechas.');
  await expect(page.getByRole('button', { name: 'Aprobar cotización' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Editar cotización' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/rechazo-escritorio.png', fullPage: true });
  expect(solicitudes).toEqual([{ motivo: 'No hay unidades para estas fechas.' }]);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Motivo de rechazo' })).toContainText('No hay unidades para estas fechas.');
});

test('HU-15b · auxiliar y Aprobada no muestran rechazo; formulario cabe en móvil (375 px)', async ({ page }) => {
  await preparar(page, 'auxiliar');
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('button', { name: 'Rechazar cotización' })).toHaveCount(0);
  await preparar(page, 'admin', 'Aprobada');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Rechazar cotización' })).toHaveCount(0);
  await preparar(page, 'admin');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await page.getByRole('button', { name: 'Rechazar cotización' }).click();
  await expect(page.getByRole('form', { name: 'Rechazar cotización' })).toBeVisible();
  await page.screenshot({ path: 'test-results/rechazo-movil.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
