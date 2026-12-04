import { test, expect } from '@playwright/test';
import { hoyMx } from '../../compartido/fechas.js';

const foto = '/img/equipos/montacargas-toyota.png';
const equipos = [
  { id: 1, nombre: 'Montacargas Toyota', tipo: 'Montacargas', modelo: '8FG25', caracteristicas: '', tarifaDia: 1200, foto, disponible: true },
  { id: 2, nombre: 'Montacargas Hyster', tipo: 'Montacargas', modelo: 'H50XT', caracteristicas: '', tarifaDia: 1000, foto, disponible: true },
  { id: 3, nombre: 'Excavadora Caterpillar', tipo: 'Excavadora', modelo: '320D', caracteristicas: '', tarifaDia: 5000, foto, disponible: false },
];

function proximosDias() {
  const fecha = new Date(`${hoyMx()}T12:00:00Z`);
  const mesActual = fecha.getUTCDate() < 27;
  if (mesActual) fecha.setUTCDate(fecha.getUTCDate() + 1);
  else fecha.setUTCMonth(fecha.getUTCMonth() + 1, 1);
  const inicio = fecha.toISOString().slice(0, 10);
  fecha.setUTCDate(fecha.getUTCDate() + 1);
  return { inicio, fin: fecha.toISOString().slice(0, 10), mesActual };
}

test.beforeEach(async ({ page }) => {
  const { inicio, fin } = proximosDias();
  const filtrar = (route, interno) => {
    const filtros = new URL(route.request().url()).searchParams;
    const encontrados = equipos.filter((equipo) => (
      (!filtros.has('q') || `${equipo.nombre} ${equipo.modelo}`.toLowerCase().includes(filtros.get('q').toLowerCase()))
      && (!filtros.has('tipo') || equipo.tipo === filtros.get('tipo'))
      && (!interno || !filtros.has('disponibles') || equipo.disponible)
      && (!interno || !filtros.has('desde') || equipo.id !== 1
        || filtros.get('hasta') < inicio || filtros.get('desde') > fin)
    ));
    return route.fulfill({
      json: interno ? encontrados : encontrados.map(({ disponible, ...publico }) => publico),
    });
  };
  await page.route(/\/api\/equipos(?:\?.*)?$/, (route) => filtrar(route, false));
  await page.route(/\/api\/interno\/equipos(?:\?.*)?$/, (route) => filtrar(route, true));
});

test('HU-03 · búsqueda pública sin mayúsculas, tipo, vacío y limpiar a 1280 px', async ({ page }) => {
  await page.route('**/api/auth/sesion', (route) => route.fulfill({ status: 401, json: { error: 'Sin sesión' } }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const tarjetas = page.locator('.equipo-tarjeta');
  await expect(tarjetas).toHaveCount(3);
  await expect(page.getByLabel('Solo disponibles')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Fechas libres/ })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Buscar equipo' }).fill('tOyOtA');
  await expect(tarjetas).toHaveCount(1);
  await page.getByLabel('Tipo de maquinaria').selectOption('Montacargas');
  await expect(tarjetas).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Buscar equipo' }).fill('no-existe');
  await expect(page.getByRole('heading', { name: 'No hay equipos con esos filtros' })).toBeVisible();
  await page.screenshot({ path: 'test-results/catalogo-publico-escritorio.png', fullPage: true });
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(tarjetas).toHaveCount(3);
  await expect(page.getByRole('searchbox', { name: 'Buscar equipo' })).toHaveValue('');
});

test('HU-03 y HU-02b · catálogo interno filtra fechas/disponibilidad a 375 px', async ({ page }) => {
  const { inicio, fin, mesActual } = proximosDias();
  await page.route('**/api/auth/sesion', (route) => route.fulfill({
    json: { usuario: { id: 1, nombre: 'Personal de prueba', rol: 'auxiliar' } },
  }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/comercial/catalogo');
  const tarjetas = page.locator('.equipo-tarjeta');
  await expect(tarjetas).toHaveCount(3);
  await page.getByLabel('Solo disponibles').check();
  await expect(tarjetas).toHaveCount(2);
  await page.getByLabel('Tipo de maquinaria').selectOption('Montacargas');
  await page.getByRole('button', { name: /Fechas libres/ }).click();
  if (hoyMx().endsWith('-01')) await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.locator('button.calendario__dia--pasado').first()).toBeDisabled();
  if (hoyMx().endsWith('-01')) await page.getByRole('button', { name: 'Mes siguiente' }).click();
  if (!mesActual) await page.getByRole('button', { name: 'Mes siguiente' }).click();
  const dia = (iso) => page.locator('button.calendario__dia')
    .filter({ hasText: new RegExp(`^${Number(iso.slice(-2))}$`) });
  await dia(inicio).click();
  await dia(fin).click();
  await expect(tarjetas).toHaveCount(1);
  await expect(tarjetas.first()).toContainText('Hyster');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/catalogo-interno-movil.png', fullPage: true });
});
