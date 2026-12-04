import { test, expect } from '@playwright/test';

const foto = '/img/equipos/montacargas-toyota.png';
const equipo = {
  id: 1, nombre: 'Montacargas Toyota 8FG25', tipo: 'Montacargas', modelo: '8FG25',
  caracteristicas: 'Gas LP · Elevación máxima 4.80 m', tarifaDia: 1200, foto,
};
const segundo = { ...equipo, id: 2, nombre: 'Montacargas Hyster' };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/sesion', route => route.fulfill({ status: 401, json: { error: 'Sin sesión' } }));
  await page.route('**/api/equipos', route => route.fulfill({ json: [equipo, segundo] }));
  await page.route('**/api/equipos/2', route => route.fulfill({ json: segundo }));
});

test('HU-01b · catálogo con fotos guardadas en escritorio y móvil', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const tarjetas = page.locator('.equipo-tarjeta');
  await expect(tarjetas).toHaveCount(2);
  await expect(tarjetas.nth(1)).toContainText('Hyster');
  await expect(page.getByText(/^(No disponible|Disponible)$/)).toHaveCount(0);
  const imagen = tarjetas.nth(0).locator('.maquina img');
  await expect(imagen).toHaveAttribute('src', foto);
  await expect.poll(() => imagen.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await imagen.evaluate(img => getComputedStyle(img).objectFit)).toBe('contain');
  await page.screenshot({ path: 'test-results/catalogo-fotos-escritorio.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(tarjetas.nth(1)).toContainText('Hyster');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/catalogo-fotos-movil.png', fullPage: true });
  await page.getByRole('link', { name: 'Créditos y licencias' }).click();
  await expect(page.getByRole('heading', { name: 'Créditos de fotografías' })).toBeVisible();
});

test('HU-01b · la ficha muestra la foto de la BD sin exponer disponibilidad al recargar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/equipos/2');
  await expect(page.locator('.ficha-disponibilidad')).toHaveCount(0);
  const imagen = page.locator('.ficha-imagen .maquina img');
  await expect(imagen).toHaveAttribute('src', foto);
  await expect.poll(() => imagen.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.reload();
  await expect(page.locator('.ficha-disponibilidad')).toHaveCount(0);
  await expect.poll(() => imagen.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/ficha-fotos-movil.png', fullPage: true });
});
