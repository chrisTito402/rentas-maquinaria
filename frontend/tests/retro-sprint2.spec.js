// Dueña: Katia · Retro del Sprint 2: entrega solo en municipios con servicio, teléfono si queda lejos y ordenar la lista.
import { test, expect } from '@playwright/test';

test('Retro Sprint 2 · solo se eligen municipios con entrega y un C.P. lejano ofrece el teléfono', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'Ruta no encontrada' } }));
  await page.route('**/api/codigos-postales/83000', (route) => route.fulfill({
    json: { codigoPostal: '83000', municipio: 'Hermosillo', estado: 'Sonora', colonias: ['Centro'] },
  }));
  await page.addInitScript(() => {
    localStorage.setItem('mi-cotizacion', JSON.stringify([{ equipoId: 3, nombre: 'Excavadora', foto: '', tarifaDia: 2000, cantidad: 1, fechaInicio: '2027-06-01', fechaFin: '2027-06-03' }]));
    localStorage.setItem('municipio-entrega', 'Cajeme');
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/mi-cotizacion');

  const municipio = page.getByLabel('Municipio', { exact: true });
  await expect(municipio.locator('option', { hasText: 'Cajeme' })).toHaveCount(1);
  await expect(municipio.locator('option', { hasText: 'Hermosillo' })).toHaveCount(0);

  await page.getByLabel('Código postal').fill('83000');
  await expect(page.getByText('Es de Hermosillo: todavía no entregamos ahí.')).toBeVisible();
  await expect(page.getByRole('link', { name: '644 123 4567' })).toHaveAttribute('href', 'tel:+526441234567');
  await expect(municipio).toHaveValue('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/retro-cp-lejano.png', fullPage: true });
});

test('Retro Sprint 2 · el diálogo «¿A dónde llevamos el equipo?» no ofrece municipios sin entrega', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'Ruta no encontrada' } }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/mi-cotizacion');
  await page.getByRole('button', { name: /municipio de entrega/i }).click();
  const dialogo = page.getByRole('dialog', { name: '¿A dónde llevamos el equipo?' });
  await expect(dialogo.getByRole('radio', { name: /Cajeme/ })).toHaveCount(1);
  await expect(dialogo.getByRole('radio', { name: /Hermosillo/ })).toHaveCount(0);
  await expect(dialogo.getByText('¿No ves tu municipio?')).toBeVisible();
  await expect(dialogo.getByRole('link', { name: '644 123 4567' })).toBeVisible();
  await page.screenshot({ path: 'test-results/retro-dialogo-municipio.png', fullPage: true });
});

test('Retro Sprint 2 · la lista de cotizaciones se puede ordenar', async ({ page }) => {
  const pedidas = [];
  await page.route('**/api/auth/sesion', (route) => route.fulfill({ json: { usuario: { id: 1, nombre: 'Personal', rol: 'admin' } } }));
  await page.route('**/api/cotizaciones?*', (route) => {
    pedidas.push(new URL(route.request().url()).searchParams.get('orden'));
    return route.fulfill({ json: [
      { id: 2, folio: 'COT-0002', cliente: 'Ana', empresa: '', origen: 'Web', estado: 'Pendiente', total: 9000, creadaEn: '2026-12-02T10:00:00Z', fechaInicio: '2026-12-10', fechaFin: '2026-12-12', primerEquipo: 'Excavadora', numEquipos: 1 },
      { id: 1, folio: 'COT-0001', cliente: 'Beto', empresa: '', origen: 'Panel', estado: 'Aprobada', total: 4000, creadaEn: '2026-12-01T10:00:00Z', fechaInicio: '2026-12-05', fechaFin: '2026-12-06', primerEquipo: 'Montacargas', numEquipos: 1 },
    ] });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/comercial/cotizaciones');
  await expect(page.getByText('2 cotizaciones · de la más reciente a la más antigua')).toBeVisible();

  await page.getByLabel('Ordenar por').selectOption('total');
  await expect(page.getByText('2 cotizaciones · del total más alto al más bajo')).toBeVisible();
  await expect.poll(() => pedidas.at(-1)).toBe('total');   // la lista se pide 300 ms después
  await page.screenshot({ path: 'test-results/retro-ordenar.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
