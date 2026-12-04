import { test, expect } from '@playwright/test';

test('el auxiliar consulta la agenda desde la ficha de cada unidad', async ({ page }) => {
  const fecha = '2027-02-10';
  await page.clock.setFixedTime(new Date(fecha + 'T12:00:00'));
  const units = ['EQ-010', 'EQ-011'].map(id => ({ id, name: 'Montacargas', state: 'Disponible' }));
  const rentals = [{ id: 'R-010', unit: units[0].id, start: fecha, end: fecha, commercial: 'COT-0100', client: 'Cliente de prueba', status: 'Apartado' }];
  await page.route('**/api/auth/sesion', route => route.fulfill({ json: { usuario: { id: 1, nombre: 'auxiliar', rol: 'auxiliar' } } }));
  await page.route('**/api/operacion', route => route.fulfill({ json: { units, rentals, reservaciones: [], catalogo: [] } }));
  await page.goto('/comercial/inventario');
  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
  await expect(page.locator('.equipment-calendar')).toHaveCount(0);
  await page.getByRole('link', { name: 'EQ-010', exact: true }).click();
  await expect(page.getByText(/COT-0100/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /10 de febrero.*Comprometido/i })).toBeVisible();
  await page.getByRole('link', { name: /Volver al inventario/ }).click();
  await page.getByRole('link', { name: 'EQ-011', exact: true }).click();
  await expect(page.getByRole('heading', { name: /10 de febrero.*Disponible según la agenda/i })).toBeVisible();
  await expect(page.getByText(/COT-0100/)).toHaveCount(0);
});

test('el cliente escoge fechas sin consultar ocupación', async ({ page }) => {
  const consultas = [];
  page.on('request', req => {
    const ruta = new URL(req.url()).pathname;
    if (ruta.startsWith('/api/') && ruta.endsWith('/ocupadas')) consultas.push(req.url());
  });
  await page.route('**/api/equipos/1', route => route.fulfill({ json: { id: 1, nombre: 'Montacargas', tipo: 'Carga', tarifaDia: 100, modelo: 'M1', caracteristicas: '' } }));
  await page.goto('/equipos/1');
  await expect(page.getByRole('heading', { name: 'Montacargas' })).toBeVisible();
  await expect(page.getByText(/confirmará tu solicitud/)).toBeVisible();
  await expect(page.getByText(/^(No disponible|Disponible|Ocupado)$/)).toHaveCount(0);
  expect(consultas).toEqual([]);
});
