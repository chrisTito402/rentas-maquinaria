// Dueña: Katia · HU-08 Registrar respuesta del cliente (KAN-18)
import { test, expect } from '@playwright/test';

const cotizacion = {
  id: 48, folio: 'COT-0048', origen: 'Panel', estado: 'Aprobada',
  creadaEn: '2026-11-20T10:00:00.000Z', respondidaEn: null, notas: '',
  subtotal: 7200, envio: 1000, iva: 1312, total: 9512,
  cliente: {
    nombre: 'Ana Valenzuela Ochoa', empresa: 'Constructora Valle del Yaqui',
    telefono: '6441234567', correo: 'ana@example.com', municipio: 'Cajeme',
    direccion: 'Calle 5 de Febrero 120, Col. Centro',
  },
  lineas: [{
    id: 1, equipoId: 1, equipo: 'Montacargas Toyota 8FG25', cantidad: 2,
    fechaInicio: '2026-11-25', fechaFin: '2026-11-27',
    dias: 3, tarifaDia: 1200, importe: 7200,
  }],
};
const ESTADO = { Aceptada: 'Aceptada', 'No aceptada': 'No aceptada', Cambios: 'Pendiente' };

async function preparar(page, rol = 'admin') {
  const enviadas = [];
  let estado = 'Aprobada';
  let respondidaEn = null;
  await page.route('**/api/auth/sesion', route => route.fulfill({
    json: { usuario: { id: 1, nombre: 'Personal', rol } },
  }));
  await page.route('**/api/operacion', route => route.fulfill({ json: { rentals: [] } }));
  await page.route('**/api/cotizaciones/48', route => route.fulfill({ json: { ...cotizacion, estado, respondidaEn } }));
  await page.route('**/api/cotizaciones/48/respuesta', route => {
    const { respuesta } = route.request().postDataJSON();
    enviadas.push(respuesta);
    estado = ESTADO[respuesta];
    respondidaEn = '2026-11-22T16:00:00.000Z';
    return route.fulfill({ json: { id: 48, folio: cotizacion.folio, estado, respondidaEn } });
  });
  return enviadas;
}

test('HU-08 · «Aceptada» se registra directo y la tarjeta desaparece', async ({ page }) => {
  const enviadas = await preparar(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/comercial/cotizaciones/48');
  const tarjeta = page.getByRole('region', { name: 'Respuesta del cliente' });
  await expect(tarjeta.getByText('¿Qué respondió el cliente por WhatsApp?')).toBeVisible();
  await page.screenshot({ path: 'test-results/respuesta-cliente-escritorio.png', fullPage: true });

  await tarjeta.getByRole('button', { name: 'Aceptada', exact: true }).click();
  await expect(page.getByText('el cliente aceptó la cotización COT-0048')).toBeVisible();
  await expect(page.getByText('Aceptada por el cliente el 22/11/2026')).toBeVisible();
  await expect(tarjeta).toHaveCount(0);
  expect(enviadas).toEqual(['Aceptada']);
});

test('HU-08 · «No aceptada» pide confirmar; Cancelar no cambia nada', async ({ page }) => {
  const enviadas = await preparar(page);
  await page.goto('/comercial/cotizaciones/48');
  await page.getByRole('button', { name: 'No aceptada' }).click();
  const dialogo = page.getByRole('alertdialog', { name: '¿El cliente no aceptó?' });
  await expect(dialogo).toContainText('quedarán libres');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  expect(enviadas).toEqual([]);

  await page.getByRole('button', { name: 'No aceptada' }).click();
  await page.getByRole('button', { name: 'Sí, no aceptada' }).click();
  await expect(page.getByText('quedó como No aceptada y las fechas de sus equipos quedaron libres')).toBeVisible();
  expect(enviadas).toEqual(['No aceptada']);
});

test('HU-08 · «Pide cambios» confirma y la cotización regresa a Pendiente (375 px)', async ({ page }) => {
  const enviadas = await preparar(page, 'auxiliar');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/comercial/cotizaciones/48');
  await page.getByRole('button', { name: 'Pide cambios' }).click();
  await expect(page.getByRole('alertdialog', { name: '¿El cliente pidió cambios?' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/respuesta-cliente-movil-dialogo.png', fullPage: true });
  await page.getByRole('button', { name: 'Sí, pide cambios' }).click();
  await expect(page.getByText('regresó a Pendiente y sus fechas quedaron libres')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Cotización COT-0048/ })).toContainText('Pendiente');
  expect(enviadas).toEqual(['Cambios']);
});

test('HU-08 · el rol de solo consulta no ve la tarjeta', async ({ page }) => {
  await preparar(page, 'consulta');
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('heading', { name: /Cotización COT-0048/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Respuesta del cliente' })).toHaveCount(0);
});
