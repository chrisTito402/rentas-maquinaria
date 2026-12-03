// HU-09 · Modificar cotización (Chris). La API se simula para probar la pantalla sola.
import { test, expect } from '@playwright/test';

const cotizacion = (estado = 'Pendiente') => ({
  id: 7, folio: 'COT-0007', origen: 'Web', estado, notas: 'Puerta 3',
  subtotal: 6000, envio: 600, iva: 1056, total: 7656, creadaEn: new Date().toISOString(),
  cliente: { nombre: 'Ana López', telefono: '6441234567', correo: 'ana@correo.com', empresa: null,
    municipio: 'Cajeme', direccion: 'Calle 1', codigoPostal: '85000', colonia: 'Centro' },
  lineas: [{ id: 1, equipoId: 3, equipo: 'Excavadora', cantidad: 1, fechaInicio: '2027-06-01', fechaFin: '2027-06-03', dias: 3, tarifaDia: 2000, importe: 6000 }],
});

async function preparar(page, { estado = 'Pendiente', rol = 'admin' } = {}) {
  const enviados = [];
  let actual = cotizacion(estado);
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'Ruta no encontrada' } }));
  await page.route('**/api/auth/sesion', (route) => route.fulfill({ json: { usuario: { id: 1, nombre: 'prueba', rol } } }));
  await page.route('**/api/interno/equipos', (route) => route.fulfill({ json: [
    { id: 1, nombre: 'Montacargas', tarifaDia: 1500, disponible: true },
    { id: 3, nombre: 'Excavadora', tarifaDia: 2000, disponible: true },
  ] }));
  await page.route('**/api/interno/equipos/*/ocupadas', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/cotizaciones?*', (route) => route.fulfill({ json: [
    { id: 7, folio: 'COT-0007', cliente: 'Ana López', empresa: null, origen: 'Web', estado: actual.estado, total: actual.total,
      creadaEn: actual.creadaEn, fechaInicio: '2027-06-01', fechaFin: '2027-06-03', primerEquipo: 'Excavadora', numEquipos: 1 },
    { id: 8, folio: 'COT-0008', cliente: 'Luis', empresa: null, origen: 'Panel', estado: 'Aprobada', total: 1000,
      creadaEn: actual.creadaEn, fechaInicio: '2027-06-01', fechaFin: '2027-06-02', primerEquipo: 'Montacargas', numEquipos: 1 },
  ] }));
  await page.route('**/api/cotizaciones/7', (route) => {
    if (route.request().method() === 'PUT') {
      const cuerpo = route.request().postDataJSON();
      enviados.push(cuerpo);
      actual = { ...actual, total: 9999, notas: cuerpo.notas, lineas: cuerpo.lineas.map((l, i) => ({ ...actual.lineas[0], ...l, id: i + 1 })) };
      return route.fulfill({ json: { id: 7, folio: 'COT-0007', total: 9999 } });
    }
    return route.fulfill({ json: actual });
  });
  return enviados;
}

for (const [nombre, ancho, alto] of [['escritorio', 1280, 900], ['celular', 375, 812]]) {
  test(`HU-09 · editar una Pendiente desde la bandeja y guardar (${nombre})`, async ({ page }) => {
    const enviados = await preparar(page);
    await page.setViewportSize({ width: ancho, height: alto });
    await page.goto('/comercial/cotizaciones');
    await expect(page.getByRole('link', { name: 'Editar COT-0007' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar COT-0008' })).toHaveCount(0);   // Aprobada: no se edita
    await page.getByRole('link', { name: 'Editar COT-0007' }).click();

    await expect(page.getByRole('heading', { name: 'Editar cotización COT-0007' })).toBeVisible();
    await expect(page.getByLabel('Nombre completo')).toHaveValue('Ana López');
    await expect(page.getByLabel('Equipo de la línea 1')).toHaveValue('3');
    await expect(page.getByLabel('Fechas de la línea 1')).toContainText('1 – 3 jun');
    await page.getByLabel('Cantidad de la línea 1').fill('2');
    await page.getByLabel('Notas (opcional)').fill('Puerta 5');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/editar-${nombre}.png`, fullPage: true });

    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Se guardaron los cambios de COT-0007')).toBeVisible();
    expect(enviados).toEqual([{
      cliente: { nombre: 'Ana López', telefono: '6441234567', correo: 'ana@correo.com', empresa: '',
        codigoPostal: '85000', municipio: 'Cajeme', colonia: 'Centro', direccion: 'Calle 1' },
      notas: 'Puerta 5',
      lineas: [{ equipoId: 3, cantidad: 2, fechaInicio: '2027-06-01', fechaFin: '2027-06-03' }],
    }]);
  });
}

test('HU-09 · una cotización que no está Pendiente no se puede editar', async ({ page }) => {
  await preparar(page, { estado: 'Aprobada' });
  await page.goto('/comercial/cotizaciones/7');
  await expect(page.getByRole('link', { name: 'Editar cotización' })).toHaveCount(0);
  await page.goto('/comercial/cotizaciones/7/editar');
  await expect(page.getByRole('heading', { name: 'No se puede editar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0);
});

test('HU-09 · el error del servidor se muestra y no sale de la pantalla', async ({ page }) => {
  await preparar(page);
  await page.route('**/api/cotizaciones/7', (route) => (route.request().method() === 'PUT'
    ? route.fulfill({ status: 409, json: { error: 'Excavadora ya está rentado del 01/06/2027 al 03/06/2027' } })
    : route.fallback()));
  await page.goto('/comercial/cotizaciones/7/editar');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('alert')).toContainText('ya está rentado');
  await expect(page.getByRole('heading', { name: 'Editar cotización COT-0007' })).toBeVisible();
});

test('HU-05 · «Nueva cotización» sigue igual después de sacar FormCotizacion', async ({ page }) => {
  await preparar(page);
  await page.goto('/comercial/cotizaciones/nueva');
  await expect(page.getByRole('heading', { name: 'Nueva cotización' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar cotización' })).toBeVisible();
  await expect(page.getByText('Se guarda con un folio nuevo y estado Pendiente.')).toBeVisible();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('');
});
