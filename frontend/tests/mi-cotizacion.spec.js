// HU-14b · Editar «Mi cotización» (Chris). Las líneas se siembran en el navegador como las deja la ficha.
import { test, expect } from '@playwright/test';

const LINEAS = [
  { equipoId: 3, nombre: 'Excavadora', foto: '', tarifaDia: 2000, cantidad: 1, fechaInicio: '2027-06-01', fechaFin: '2027-06-03' },
  { equipoId: 1, nombre: 'Montacargas', foto: '', tarifaDia: 1000, cantidad: 1, fechaInicio: '2027-06-01', fechaFin: '2027-06-02' },
];

async function preparar(page) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'Ruta no encontrada' } }));
  // Solo la primera carga siembra «Mi cotización»; al recargar se ve lo que quedó guardado.
  await page.addInitScript((lineas) => {
    if (sessionStorage.getItem('sembrado')) return;
    localStorage.setItem('mi-cotizacion', JSON.stringify(lineas));
    localStorage.setItem('municipio-entrega', 'Cajeme');
    sessionStorage.setItem('sembrado', '1');
  }, LINEAS);
}

const importe = (page, nombre) => page.locator('.linea-equipo', { hasText: nombre }).locator('.linea-equipo__lado strong');
const total = (page) => page.locator('.solicitud-resumen').getByText(/^\$[\d,]+\.\d{2}$/).last();

for (const [nombre, ancho, alto] of [['escritorio', 1280, 900], ['celular', 375, 812]]) {
  test(`HU-14b · cambiar cantidad y fechas, quitar equipos y recalcular el total (${nombre})`, async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: ancho, height: alto });
    await page.goto('/mi-cotizacion');
    await expect(importe(page, 'Excavadora')).toHaveText('$6,000');           // 1 × 3 días × $2,000
    const totalInicial = await total(page).textContent();

    // Cantidad: sube a 2 y no baja de 1
    await page.getByRole('button', { name: 'Agregar una unidad de Excavadora' }).click();
    await expect(importe(page, 'Excavadora')).toHaveText('$12,000');
    await expect(total(page)).not.toHaveText(totalInicial);
    await expect(page.getByRole('button', { name: 'Quitar una unidad de Montacargas' })).toBeDisabled();

    // Fechas: del 10 al 14 de junio (5 días)
    await page.getByRole('button', { name: 'Cambiar fechas de Excavadora' }).click();
    const calendario = page.locator('.linea-equipo__calendario');
    await calendario.locator('.calendario__dia', { hasText: /^10$/ }).click();
    await expect(importe(page, 'Excavadora')).toHaveText('$12,000');          // a medias no cambia nada
    await calendario.locator('.calendario__dia', { hasText: /^14$/ }).click();
    await expect(calendario).toHaveCount(0);
    await expect(importe(page, 'Excavadora')).toHaveText('$20,000');          // 2 × 5 días × $2,000
    await expect(page.locator('.linea-equipo', { hasText: 'Excavadora' })).toContainText('5 días');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/mi-cotizacion-${nombre}.png`, fullPage: true });

    // Quitar uno: desaparece; al recargar los cambios siguen ahí
    await page.getByRole('button', { name: 'Quitar Montacargas' }).click();
    await expect(page.locator('.linea-equipo')).toHaveCount(1);
    await page.reload();
    await expect(importe(page, 'Excavadora')).toHaveText('$20,000');
    await expect(page.locator('.linea-equipo')).toHaveCount(1);

    // Quitar todos: estado «E1 · Cotización vacía» y no hay cómo enviar
    await page.getByRole('button', { name: 'Quitar Excavadora' }).click();
    await expect(page.getByRole('heading', { name: 'Tu cotización está vacía' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Enviar solicitud/ })).toHaveCount(0);
  });
}

test('HU-14b · se envían la cantidad y las fechas ya corregidas', async ({ page }) => {
  await preparar(page);
  let enviado;
  await page.route('**/api/cotizaciones/web', (route) => {
    enviado = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { id: 9, folio: 'COT-0009', total: 1 } });
  });
  await page.goto('/mi-cotizacion');
  await page.getByRole('button', { name: 'Agregar una unidad de Montacargas' }).click();
  await page.getByRole('button', { name: 'Quitar Excavadora' }).click();
  await page.getByLabel('Nombre completo').fill('Ana López');
  await page.getByLabel('Teléfono (WhatsApp)').fill('6441234567');
  await page.getByLabel('Correo electrónico').fill('ana@correo.com');
  await page.getByLabel('Código postal').fill('85000');
  await page.getByLabel('Colonia').fill('Centro');
  await page.getByLabel('Calle y número').fill('Calle 1');
  await page.getByRole('button', { name: /Enviar solicitud/ }).click();
  await expect(page.getByText('COT-0009')).toBeVisible();
  expect(enviado.lineas).toEqual([{ equipoId: 1, cantidad: 2, fechaInicio: '2027-06-01', fechaFin: '2027-06-02' }]);
});
