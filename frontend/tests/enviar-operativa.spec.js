// Dueña: Katia · HU-12 Enviar rentas aceptadas a operativa (KAN-20)
import { test, expect } from '@playwright/test';

const cotizacion = {
  id: 48, folio: 'COT-0048', origen: 'Panel', estado: 'Aceptada',
  creadaEn: '2026-10-05T10:00:00.000Z', respondidaEn: '2026-10-09T16:00:00.000Z',
  enviadaOperativaEn: null, notasEntrega: null, notas: '',
  subtotal: 31500, envio: 1000, iva: 5200, total: 37700,
  cliente: {
    nombre: 'Luis Fernando Soto', empresa: 'Constructora Valle del Yaqui',
    telefono: '6440000000', correo: 'contacto@example.com', municipio: 'Cajeme',
    direccion: 'Calle Industrial 120, Parque Industrial',
  },
  lineas: [{
    id: 1, equipoId: 1, equipo: 'Montacargas Toyota 8FG25', cantidad: 1,
    fechaInicio: '2026-10-12', fechaFin: '2026-10-16', dias: 5, tarifaDia: 1200, importe: 6000,
  }],
};

async function preparar(page, { rol = 'admin', falla = false, firmadoContrato = true, datosContrato = {
  nombreFiscal: 'Constructora Valle del Yaqui', rfc: 'CVY010101AB1',
  domicilio: 'Calle Fiscal 100, Cajeme', firmante: 'Representante de Prueba',
} } = {}) {
  const enviadas = [];
  let enviadaOperativaEn = null;
  let notasEntrega = null;
  let firmado = firmadoContrato ? { registradoEn: '2026-10-10T10:00:00Z' } : null;
  await page.route('**/api/auth/sesion', route => route.fulfill({
    json: { usuario: { id: 1, nombre: 'Personal', rol } },
  }));
  await page.route('**/api/operacion', route => route.fulfill({ json: { rentals: [], units: [], reservaciones: [], catalogo: [] } }));
  await page.route('**/api/cotizaciones/48', route => route.fulfill({
    json: { ...cotizacion, enviadaOperativaEn, notasEntrega },
  }));
  await page.route('**/api/cotizaciones/48/contrato/estado', route => route.fulfill({
    json: { datos: datosContrato, arrendadoraLista: true, firmado },
  }));
  await page.route('**/api/cotizaciones/48/contrato/datos', route => {
    datosContrato = route.request().postDataJSON();
    return route.fulfill({ json: { datos: datosContrato } });
  });
  await page.route('**/api/cotizaciones/48/operativa', route => {
    const cuerpo = route.request().postDataJSON();
    enviadas.push(cuerpo);
    if (!firmado) return route.fulfill({ status: 409, json: { error: 'Adjunta la copia firmada antes de enviar.' } });
    if (falla) return route.fulfill({ status: 409, json: { error: 'Esta cotización ya se envió a operativa.' } });
    enviadaOperativaEn = '2026-10-10T17:00:00.000Z';
    notasEntrega = cuerpo.notasEntrega.trim() || null;
    return route.fulfill({ json: { id: 48, folio: cotizacion.folio, enviadaEn: enviadaOperativaEn, notasEntrega } });
  });
  return { enviadas, registrarFirma: (valor) => { firmado = valor; } };
}

test('HU-12 · envía la cotización aceptada con sus notas de entrega', async ({ page }) => {
  const { enviadas } = await preparar(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/comercial/cotizaciones/48');
  const notas = page.getByRole('textbox', { name: 'Notas de entrega para operativa' });
  await expect(page.getByText('Se envían cliente, equipos, fechas, municipio, dirección y notas de entrega')).toBeVisible();
  await notas.fill('Acceso por la puerta 3, se requiere operador certificado');
  await page.screenshot({ path: 'test-results/enviar-operativa-escritorio.png', fullPage: true });

  await page.getByRole('button', { name: 'Enviar a operativa' }).click();
  await expect(page.getByText('se envió a operativa. Ya aparece en Por asignar')).toBeVisible();
  await expect(page.getByText('Enviada a operativa el 10/10/2026')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toHaveCount(0);
  await expect(notas).toHaveCount(0);
  await expect(page.getByText('Acceso por la puerta 3, se requiere operador certificado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continuar a asignación →' })).toBeVisible();
  expect(enviadas).toEqual([{ notasEntrega: 'Acceso por la puerta 3, se requiere operador certificado' }]);
});

test('HU-12 · si falla el envío muestra el error y deja el botón (375 px)', async ({ page }) => {
  const { enviadas } = await preparar(page, { rol: 'auxiliar', falla: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/comercial/cotizaciones/48');
  await page.getByRole('button', { name: 'Enviar a operativa' }).click();
  await expect(page.getByRole('alert')).toContainText('ya se envió a operativa');
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/enviar-operativa-movil.png', fullPage: true });
  expect(enviadas).toEqual([{ notasEntrega: '' }]);
});

test('HU-12 · sin copia firmada no ofrece enviar a operativa ni seguimiento de asignación', async ({ page }) => {
  const { enviadas } = await preparar(page, { firmadoContrato: false });
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toBeDisabled();
  await expect(page.getByText('Primero adjunta la copia firmada del contrato')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Seguimiento en Operación' })).toHaveCount(0);
  expect(enviadas).toEqual([]);
});

test('HU-12 · el rol de solo consulta no puede enviarla', async ({ page }) => {
  await preparar(page, { rol: 'consulta' });
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('heading', { name: /Cotización COT-0048/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Notas de entrega para operativa' })).toHaveCount(0);
});

test('Frame 3d · la Aceptada también descarga su PDF, sin el botón de WhatsApp', async ({ page }) => {
  await preparar(page);
  await page.route('**/api/cotizaciones/48/pdf', route => route.fulfill({
    contentType: 'application/pdf',
    headers: { 'Content-Disposition': 'attachment; filename="COT-0048.pdf"' },
    body: Buffer.from('%PDF-1.4\n%%EOF'),
  }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/comercial/cotizaciones/48');
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar PDF' }).click();
  expect((await descarga).suggestedFilename()).toBe('COT-0048.pdf');
  await expect(page.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/aceptada-pdf-escritorio.png', fullPage: true });
});

test('HU-11 · la Aceptada genera su contrato CTR en PDF', async ({ page }) => {
  await preparar(page, { firmadoContrato: false });
  await page.route('**/api/cotizaciones/48/contrato', route => route.fulfill({
    contentType: 'application/pdf',
    headers: { 'Content-Disposition': 'attachment; filename="CTR-0048.pdf"' },
    body: Buffer.from('%PDF-1.4\n%%EOF'),
  }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/comercial/cotizaciones/48');
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar contrato para firma' }).click();
  expect((await descarga).suggestedFilename()).toBe('CTR-0048.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/contrato-movil.png', fullPage: true });
});

test('HU-11 · el rol de solo consulta no puede preparar ni descargar el contrato', async ({ page }) => {
  await preparar(page, { rol: 'consulta' });
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('heading', { name: /Cotización COT-0048/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contrato de renta' })).toHaveCount(0);
});

test('Contrato · captura datos y guarda copia firmada en móvil', async ({ page }) => {
  const { registrarFirma } = await preparar(page, { datosContrato: null, firmadoContrato: false });
  await page.route('**/api/cotizaciones/48/contrato', route => route.fulfill({
    contentType: 'application/pdf',
    headers: { 'Content-Disposition': 'attachment; filename="CTR-0048.pdf"' },
    body: Buffer.from('%PDF-1.4\n%%EOF'),
  }));
  await page.route('**/api/cotizaciones/48/contrato/firmado', route => {
    if (route.request().method() === 'POST') {
      const copia = { registradoEn: '2026-12-04T10:00:00Z' };
      registrarFirma(copia);
      return route.fulfill({ status: 201, json: { firmado: copia } });
    }
    return route.fulfill({
      contentType: 'application/pdf',
      headers: { 'Content-Disposition': 'attachment; filename="CTR-0048-firmado.pdf"' },
      body: Buffer.from('%PDF-1.4\n%%EOF'),
    });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/comercial/cotizaciones/48');
  await expect(page.getByRole('heading', { name: 'Contrato de renta' })).toBeVisible();
  await expect(page.getByText('Datos pendientes')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Descargar contrato para firma' })).toHaveCount(0);
  await expect(page.getByLabel('Nombre completo o razón social')).toHaveValue('Constructora Valle del Yaqui');
  await expect(page.getByLabel('Nombre de quien firma por el cliente')).toHaveValue('');
  await page.getByLabel('RFC', { exact: true }).fill('CVY010101AB1');
  await page.getByLabel('Nombre de quien firma por el cliente').fill('Representante de Prueba');
  const domicilio = page.getByLabel('Domicilio para el contrato', { exact: true });
  await expect(domicilio).toHaveValue('');
  await page.getByLabel('El cliente confirmó que la dirección de entrega también es su domicilio para este contrato').check();
  await expect(domicilio).toHaveValue(/Calle Industrial 120/);
  await page.getByLabel('El cliente confirmó que la dirección de entrega también es su domicilio para este contrato').uncheck();
  await expect(domicilio).toHaveValue('');
  await domicilio.fill('Calle Fiscal 100, Cajeme');
  await page.screenshot({ path: 'test-results/contrato-datos-main-movil.png', fullPage: true });
  await page.getByRole('button', { name: 'Guardar datos' }).click();
  await expect(page.getByText('Listo para firma')).toBeVisible();
  await page.getByRole('button', { name: 'Editar datos' }).click();
  await expect(page.getByRole('button', { name: 'Descargar contrato para firma' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar contrato para firma' }).click();
  expect((await descarga).suggestedFilename()).toBe('CTR-0048.pdf');
  await page.getByLabel('PDF firmado (máximo 5 MB)').setInputFiles({
    name: 'contrato-firmado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByLabel('Confirmo que revisé las firmas antes de adjuntar la copia').check();
  await page.getByRole('button', { name: 'Guardar copia firmada' }).click();
  await expect(page.getByText('Copia firmada adjunta')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar a operativa' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Editar datos' })).toHaveCount(0);
  const copia = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar copia firmada' }).click();
  expect((await copia).suggestedFilename()).toBe('CTR-0048-firmado.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
