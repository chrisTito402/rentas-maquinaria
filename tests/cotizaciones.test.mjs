import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app } from '../backend/src/app.js';
import { query, pool } from '../backend/src/db.js';
import { listarEquipos } from '../backend/src/catalogo.js';
import { rangosOcupados } from '../backend/src/rutas/ocupadas.rutas.js';
import { cotizacionesAprobadas } from '../backend/src/reservaciones.js';
import { crearApartado } from '../backend/src/operacion.js';
import { validarYCalcular, actualizarCotizacion } from '../backend/src/cotizacion.js';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cifrarUsuario, indiceUsuario, hashContrasena } from '../backend/src/auth/credenciales.js';
import { hashToken, nombreCookie } from '../backend/src/auth/sesion.js';
import { hoyMx } from '../compartido/fechas.js';
import { fecha } from '../compartido/formato.js';

// Pruebas de la API comercial: HU-01a, HU-04, HU-14a y HU-15a.
// Las que guardan datos usan la base de backend/.env y borran lo que crean.
let servidor;
let origen;
let hayBase = true;
let cookie = '';
let cuentaId;

test.before(async () => {
  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  origen = `http://127.0.0.1:${servidor.address().port}`;
  try { await query('SELECT 1'); } catch { hayBase = false; }
  if (hayBase) {
    process.env.AUTH_KEY ||= randomBytes(32).toString('hex');
    await query(await readFile(new URL('../backend/db/auth.sql', import.meta.url), 'utf8'));
    const usuario = 'prueba-' + randomBytes(8).toString('hex');
    const { rows } = await query('INSERT INTO auth_usuarios (usuario_cifrado, usuario_indice, contrasena_hash) VALUES ($1, $2, $3) RETURNING id',
      [cifrarUsuario(usuario), indiceUsuario(usuario), await hashContrasena(randomBytes(32).toString('hex'))]);
    cuentaId = rows[0].id;
    const token = randomBytes(32).toString('hex');
    await query("INSERT INTO auth_sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, NOW() + INTERVAL '1 hour')", [hashToken(token), cuentaId]);
    cookie = `${nombreCookie()}=${token}`;
  }
});

test.after(async () => {
  if (cuentaId) await query('DELETE FROM auth_usuarios WHERE id = $1', [cuentaId]);
  await new Promise((listo) => servidor.close(listo));
  await pool.end();
});

const pedir = async (metodo, ruta, cuerpo) => {
  const respuesta = await fetch(origen + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  return { status: respuesta.status, datos: await respuesta.json() };
};

const enDias = (dias) => {
  const dia = new Date(`${hoyMx()}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
};

const solicitud = {
  cliente: {
    nombre: 'Prueba Automática', telefono: '6441234567', correo: 'prueba@correo.com',
    empresa: '', municipio: 'Cajeme', direccion: 'Calle de prueba 1', codigoPostal: '85000', colonia: 'Ciudad Obregón Centro',
  },
  notas: 'Creada por npm test',
  lineas: [{ equipoId: 1, cantidad: 1, fechaInicio: enDias(35), fechaFin: enDias(37) }],
};

// HU-14a · sin base: la solicitud se valida antes de guardar
test('HU-14a · rechaza una solicitud sin equipos', async () => {
  const { status } = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [] });
  assert.equal(status, 400);
});

test('HU-14a · rechaza datos del cliente inválidos y dice qué campo corregir', async () => {
  const { status, datos } = await pedir('POST', '/api/cotizaciones/web', {
    ...solicitud, cliente: { ...solicitud.cliente, telefono: '0123' },
  });
  assert.equal(status, 400);
  assert.ok(datos.errores.telefono);
});

test('HU-14a · rechaza cantidades fuera de 1 a 20, fechas al revés y notas de más de 500', async () => {
  const linea = solicitud.lineas[0];
  const casos = [
    { ...solicitud, lineas: [{ ...linea, cantidad: 21 }] },
    { ...solicitud, lineas: [{ ...linea, fechaInicio: enDias(39), fechaFin: enDias(35) }] },
    { ...solicitud, notas: 'a'.repeat(501) },
  ];
  for (const caso of casos) {
    assert.equal((await pedir('POST', '/api/cotizaciones/web', caso)).status, 400);
  }
});

test('HU-02b · el servidor rechaza una fecha de inicio pasada sin consultar la base', async () => {
  const { status, datos } = await pedir('POST', '/api/cotizaciones/web', {
    ...solicitud, lineas: [{ ...solicitud.lineas[0], fechaInicio: enDias(-1), fechaFin: enDias(2) }],
  });
  assert.equal(status, 400);
  assert.match(datos.error, /fecha de inicio.*ya pasó/i);
});

test('HU-04 y HU-15a · un id inválido responde 404', async () => {
  assert.equal((await pedir('GET', '/api/equipos/abc')).status, 404);
  assert.equal((await pedir('PATCH', '/api/cotizaciones/abc/aprobar')).status, hayBase ? 404 : 401);
});

// Con base de datos
test('HU-01b · el catálogo consulta la foto y disponibilidad guardadas en la BD', async () => {
  const guardado = { id: 1, foto: 'https://ejemplo.org/equipo.jpg', disponible: false };
  const equipos = await listarEquipos({
    async query(sql) {
      assert.match(sql, /foto, disponible FROM equipos/);
      return { rows: [guardado] };
    },
  });
  assert.deepEqual(equipos, [guardado]);
});

test('HU-01a y HU-01b · el catálogo público muestra la foto y reserva la disponibilidad para el personal', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const { status, datos } = await pedir('GET', '/api/equipos');
  assert.equal(status, 200);
  assert.ok(datos.length > 0);
  for (const campo of ['id', 'nombre', 'tipo', 'modelo', 'tarifaDia', 'foto']) assert.ok(campo in datos[0]);
  const { rows: [guardado] } = await query('SELECT foto, disponible FROM equipos WHERE id = $1', [datos[0].id]);
  assert.equal(datos[0].foto, guardado.foto);
  assert.ok(!('disponible' in datos[0]));
});

test('HU-03 · el catálogo interno muestra disponibilidad y admite el filtro combinado', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const { status, datos } = await pedir('GET', `/api/interno/equipos?tipo=Montacargas&desde=${enDias(120)}&hasta=${enDias(121)}&disponibles=1`);
  assert.equal(status, 200);
  assert.ok(Array.isArray(datos));
  assert.ok(datos.every((e) => e.tipo === 'Montacargas' && e.disponible));
});

test('HU-04 · la ficha trae características y un equipo que no existe da 404', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const { status, datos } = await pedir('GET', '/api/equipos/1');
  assert.equal(status, 200);
  assert.ok('caracteristicas' in datos);
  assert.ok(!('disponible' in datos));
  const { rows: [guardado] } = await query('SELECT foto, disponible FROM equipos WHERE id = 1');
  assert.equal(datos.foto, guardado.foto);
  assert.equal((await pedir('GET', '/api/equipos/999999')).status, 404);
});

test('HU-14a y HU-15a · se guarda Pendiente con folio y solo una Pendiente se aprueba', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  assert.equal(creada.status, 201);
  const { id, folio } = creada.datos;
  t.after(async () => {
    const { rows } = await query('DELETE FROM cotizaciones WHERE id = $1 RETURNING cliente_id', [id]);
    if (rows.length) await query('DELETE FROM clientes WHERE id = $1', [rows[0].cliente_id]);
  });
  assert.match(folio, /^COT-\d{4,}$/);

  const { rows } = await query('SELECT origen, estado FROM cotizaciones WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { origen: 'Web', estado: 'Pendiente' });

  const aprobada = await pedir('PATCH', `/api/cotizaciones/${id}/aprobar`);
  assert.equal(aprobada.status, 200);
  assert.equal(aprobada.datos.estado, 'Aprobada');
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${id}/aprobar`)).status, 409);
  assert.equal((await pedir('PATCH', '/api/cotizaciones/999999/aprobar')).status, 404);
});

// HU-13b · Costo de envío por zona
const borrarCotizacion = async (id) => {
  await query('DELETE FROM contratos_firmados WHERE cotizacion_id = $1', [id]);
  await query('DELETE FROM contratos_datos WHERE cotizacion_id = $1', [id]);
  const { rows } = await query('DELETE FROM cotizaciones WHERE id = $1 RETURNING cliente_id', [id]);
  if (rows.length) await query('DELETE FROM clientes WHERE id = $1', [rows[0].cliente_id]);
};

test('HU-13b + R2 · un municipio que no se atiende no se guarda y se marca el municipio', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const { status, datos } = await pedir('POST', '/api/cotizaciones/web', {
    ...solicitud, cliente: { ...solicitud.cliente, municipio: 'Hermosillo', codigoPostal: '83000', colonia: 'Hermosillo Centro' },
  });
  assert.equal(status, 400);
  assert.ok(datos.errores.municipio);
});

test('HU-13b · el servidor guarda el envío por unidad y el IVA sobre renta + envío', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', {
    ...solicitud,
    cliente: { ...solicitud.cliente, municipio: 'Navojoa', codigoPostal: '85800', colonia: 'Navojoa Centro' },
    lineas: [{ ...solicitud.lineas[0], cantidad: 2 }],
  });
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  const { datos } = await pedir('GET', `/api/cotizaciones/${creada.datos.id}`);
  assert.equal(datos.envio, 2400);                                  // 2 unidades × $1,200 (zona 2)
  assert.equal(datos.iva, Math.round((datos.subtotal + datos.envio) * 16) / 100);
  assert.equal(datos.total, datos.subtotal + datos.envio + datos.iva);
});

// HU-02a · Fechas ocupadas
const lineaEn = (fechaInicio, fechaFin) => ({ equipoId: 3, cantidad: 1, fechaInicio, fechaFin });

test('HU-02a · al aprobar se apartan las fechas y el cliente puede solicitar fechas que requieren revisión interna', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const inicio = enDias(90);
  const fin = enDias(92);
  const primera = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(inicio, fin)] });
  assert.equal(primera.status, 201);
  t.after(() => borrarCotizacion(primera.datos.id));

  // Pendiente todavía no aparta
  assert.ok(!(await pedir('GET', '/api/interno/equipos/3/ocupadas')).datos.some((o) => o.inicio === inicio));

  assert.equal((await pedir('PATCH', `/api/cotizaciones/${primera.datos.id}/aprobar`)).status, 200);
  const ocupadas = (await pedir('GET', '/api/interno/equipos/3/ocupadas')).datos;
  assert.ok(ocupadas.some((o) => o.inicio === inicio && o.fin === fin));

  const choca = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(fin, enDias(94))] });
  assert.equal(choca.status, 201);
  t.after(() => borrarCotizacion(choca.datos.id));

  const libre = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(enDias(93), enDias(95))] });
  assert.equal(libre.status, 201);
  t.after(() => borrarCotizacion(libre.datos.id));
});

test('HU-02a · no se aprueba una cotización cuyas fechas ya están apartadas', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const a = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(enDias(110), enDias(112))] });
  const b = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(enDias(112), enDias(114))] });
  t.after(async () => { await borrarCotizacion(a.datos.id); await borrarCotizacion(b.datos.id); });
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${a.datos.id}/aprobar`)).status, 200);
  const segunda = await pedir('PATCH', `/api/cotizaciones/${b.datos.id}/aprobar`);
  assert.equal(segunda.status, 409);
  assert.ok(segunda.datos.error.includes(`ya está rentado del ${fecha(enDias(110))} al ${fecha(enDias(112))}`));
  const { rows } = await query('SELECT estado FROM cotizaciones WHERE id = $1', [b.datos.id]);
  assert.equal(rows[0].estado, 'Pendiente');
});

test('la agenda requiere sesión y no tiene una ruta pública', async () => {
  assert.equal((await pedir('GET', '/api/equipos/1/ocupadas')).status, 404);
  assert.equal((await fetch(origen + '/api/interno/equipos/1/ocupadas')).status, 401);
});

// HU-16 · Filtros por estado y origen
test('HU-16 · un estado u origen que no existe responde 400', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  assert.equal((await pedir('GET', '/api/cotizaciones?estado=Borrada')).status, 400);
  assert.equal((await pedir('GET', '/api/cotizaciones?origen=Fax')).status, 400);
});

test('HU-16 · filtrar por estado y origen solo trae las que coinciden', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  const { status, datos } = await pedir('GET', '/api/cotizaciones?estado=Pendiente&origen=Web');
  assert.equal(status, 200);
  assert.ok(datos.some((c) => c.id === creada.datos.id));
  assert.ok(datos.every((c) => c.estado === 'Pendiente' && c.origen === 'Web'));
  const aprobadas = await pedir('GET', '/api/cotizaciones?estado=Aprobada');
  assert.ok(aprobadas.datos.every((c) => c.estado === 'Aprobada'));
  assert.ok(!aprobadas.datos.some((c) => c.id === creada.datos.id));
});

// HU-05 · Crear cotización desde el panel
test('HU-05 · sin sesión no se puede crear una cotización desde el panel', async () => {
  const respuesta = await fetch(origen + '/api/cotizaciones/panel', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(solicitud),
  });
  assert.equal(respuesta.status, 401);
});

test('HU-05 · la misma cotización por /web y por /panel da el mismo total; la del panel queda Panel y Pendiente', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const web = await pedir('POST', '/api/cotizaciones/web', solicitud);
  const panel = await pedir('POST', '/api/cotizaciones/panel', solicitud);
  assert.equal(web.status, 201);
  assert.equal(panel.status, 201);
  t.after(async () => { await borrarCotizacion(web.datos.id); await borrarCotizacion(panel.datos.id); });
  assert.equal(panel.datos.total, web.datos.total);
  assert.match(panel.datos.folio, /^COT-\d{4,}$/);
  const { rows } = await query('SELECT origen, estado FROM cotizaciones WHERE id = $1', [panel.datos.id]);
  assert.deepEqual(rows[0], { origen: 'Panel', estado: 'Pendiente' });
});

test('HU-07 · sin sesión no se puede descargar ninguna cotización', async () => {
  const respuesta = await fetch(origen + '/api/cotizaciones/1/pdf');
  assert.equal(respuesta.status, 401);
});

test('HU-07 · solo una Aprobada devuelve un PDF descargable', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  const ruta = `/api/cotizaciones/${creada.datos.id}/pdf`;
  const descargar = (url) => fetch(origen + url, { headers: { Cookie: cookie } });

  assert.equal((await descargar('/api/cotizaciones/no/pdf')).status, 400);
  assert.equal((await descargar('/api/cotizaciones/999999/pdf')).status, 404);
  const pendiente = await descargar(ruta);
  assert.equal(pendiente.status, 409);
  assert.match((await pendiente.json()).error, /Aprobadas/);

  assert.equal((await pedir('PATCH', `/api/cotizaciones/${creada.datos.id}/aprobar`)).status, 200);
  const respuesta = await descargar(ruta);
  assert.equal(respuesta.status, 200);
  assert.match(respuesta.headers.get('content-type'), /application\/pdf/);
  assert.match(respuesta.headers.get('content-disposition'), new RegExp(`${creada.datos.folio}\\.pdf`));
  const pdf = Buffer.from(await respuesta.arrayBuffer());
  assert.ok(pdf.subarray(0, 8).toString().startsWith('%PDF-'));
});

// Roles · solo el administrador aprueba (notas de la re-presentación del Sprint 1)
test('Roles · el auxiliar no puede aprobar (403) y la cotización sigue Pendiente', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const usuario = 'auxiliar-' + randomBytes(8).toString('hex');
  const { rows: [cuenta] } = await query(
    "INSERT INTO auth_usuarios (usuario_cifrado, usuario_indice, contrasena_hash, rol) VALUES ($1, $2, $3, 'auxiliar') RETURNING id",
    [cifrarUsuario(usuario), indiceUsuario(usuario), await hashContrasena(randomBytes(32).toString('hex'))]);
  const token = randomBytes(32).toString('hex');
  await query("INSERT INTO auth_sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, NOW() + INTERVAL '1 hour')", [hashToken(token), cuenta.id]);
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(async () => { await borrarCotizacion(creada.datos.id); await query('DELETE FROM auth_usuarios WHERE id = $1', [cuenta.id]); });

  const comoAuxiliar = (metodo, ruta) => fetch(origen + ruta, { method: metodo, headers: { Cookie: `${nombreCookie()}=${token}` } });
  const sesion = await (await comoAuxiliar('GET', '/api/auth/sesion')).json();
  assert.equal(sesion.usuario.rol, 'auxiliar');
  assert.equal((await comoAuxiliar('GET', '/api/cotizaciones')).status, 200);          // sí puede consultar
  assert.equal((await comoAuxiliar('PATCH', `/api/cotizaciones/${creada.datos.id}/aprobar`)).status, 403);
  assert.equal((await comoAuxiliar('POST', `/api/cotizaciones/${creada.datos.id}/rechazar`)).status, 403);
  const { rows } = await query('SELECT estado FROM cotizaciones WHERE id = $1', [creada.datos.id]);
  assert.equal(rows[0].estado, 'Pendiente');
});

test('HU-15b · rechazo requiere sesión, id válido y motivo no vacío', async (t) => {
  const ruta = '/api/cotizaciones/1/rechazar';
  const sinSesion = await fetch(origen + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motivo: 'No procede' }) });
  assert.equal(sinSesion.status, 401);
  if (!hayBase) return t.skip('sin PostgreSQL');
  assert.equal((await pedir('POST', '/api/cotizaciones/abc/rechazar', { motivo: 'No procede' })).status, 404);
  assert.equal((await pedir('POST', '/api/cotizaciones/999999/rechazar', { motivo: 'No procede' })).status, 404);
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(() => borrarCotizacion(creada.datos.id));
  const suRuta = `/api/cotizaciones/${creada.datos.id}/rechazar`;
  for (const motivo of ['', '  ', 'x'.repeat(501), 123]) {
    const respuesta = await pedir('POST', suRuta, { motivo });
    assert.equal(respuesta.status, 400);
  }
  assert.equal((await pedir('GET', `/api/cotizaciones/${creada.datos.id}`)).datos.estado, 'Pendiente');
});

test('HU-15b · rechazar conserva el motivo y no permite aprobar ni rechazar dos veces', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(() => borrarCotizacion(creada.datos.id));
  const ruta = `/api/cotizaciones/${creada.datos.id}`;
  const respuesta = await pedir('POST', `${ruta}/rechazar`, { motivo: '  El equipo solicitado requiere revisión.  ' });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.datos.estado, 'Rechazada');
  assert.equal(respuesta.datos.folio, creada.datos.folio);
  assert.equal(respuesta.datos.motivoRechazo, 'El equipo solicitado requiere revisión.');
  const { datos: detalle } = await pedir('GET', ruta);
  assert.equal(detalle.motivoRechazo, respuesta.datos.motivoRechazo);
  assert.equal(detalle.estado, 'Rechazada');
  assert.equal((await pedir('POST', `${ruta}/rechazar`, { motivo: 'Otro motivo' })).status, 409);
  assert.equal((await pedir('PATCH', `${ruta}/aprobar`)).status, 409);
  const { datos: lista } = await pedir('GET', '/api/cotizaciones?estado=Rechazada');
  assert.ok(lista.some((c) => c.id === creada.datos.id));
});

test('HU-15b · no se rechaza una cotización Aprobada ni una vencida', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(() => borrarCotizacion(creada.datos.id));
  const ruta = `/api/cotizaciones/${creada.datos.id}/rechazar`;
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${creada.datos.id}/aprobar`)).status, 200);
  assert.equal((await pedir('POST', ruta, { motivo: 'Ya no procede' })).status, 409);
  const vencida = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(() => borrarCotizacion(vencida.datos.id));
  await query("UPDATE cotizaciones SET creada_en = NOW() - INTERVAL '20 days' WHERE id = $1", [vencida.datos.id]);
  assert.equal((await pedir('POST', `/api/cotizaciones/${vencida.datos.id}/rechazar`, { motivo: 'Ya venció' })).status, 409);
  assert.equal((await pedir('GET', `/api/cotizaciones/${vencida.datos.id}`)).datos.estado, 'Vencida');
});

// A4 · Código postal (con el catálogo cargado con npm run cp:cargar)
const hayCatalogoCp = async () => (await pedir('GET', '/api/codigos-postales/85000')).status === 200;

test('A4 · el código postal debe tener 5 dígitos y uno que no existe da 404', async (t) => {
  assert.equal((await pedir('GET', '/api/codigos-postales/12')).status, 400);
  if (!hayBase || !(await hayCatalogoCp())) return t.skip('sin el catálogo de códigos postales');
  assert.equal((await pedir('GET', '/api/codigos-postales/99999')).status, 404);
});

test('A4 · el C.P. 85000 es de Cajeme, Sonora, y trae sus colonias', async (t) => {
  if (!hayBase || !(await hayCatalogoCp())) return t.skip('sin el catálogo de códigos postales');
  const { datos } = await pedir('GET', '/api/codigos-postales/85000');
  assert.equal(datos.municipio, 'Cajeme');
  assert.equal(datos.estado, 'Sonora');
  assert.ok(datos.colonias.includes('Ciudad Obregón Centro'));
});

test('A4 · sin código postal no se guarda la solicitud', async () => {
  const { status, datos } = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, cliente: { ...solicitud.cliente, codigoPostal: '' } });
  assert.equal(status, 400);
  assert.ok(datos.errores.codigoPostal);
});

test('A4 · el C.P. tiene que ser del municipio y la colonia de ese C.P.', async (t) => {
  if (!hayBase || !(await hayCatalogoCp())) return t.skip('sin el catálogo de códigos postales');
  const otroMunicipio = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, cliente: { ...solicitud.cliente, codigoPostal: '85800' } });
  assert.equal(otroMunicipio.status, 400);
  assert.match(otroMunicipio.datos.errores.municipio, /Navojoa/);
  const otraColonia = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, cliente: { ...solicitud.cliente, colonia: 'Colonia Inventada' } });
  assert.equal(otraColonia.status, 400);
  assert.ok(otraColonia.datos.errores.colonia);
});

test('A4 · se guardan el código postal y la colonia del cliente', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  const { datos } = await pedir('GET', `/api/cotizaciones/${creada.datos.id}`);
  assert.equal(datos.cliente.codigoPostal, '85000');
  assert.equal(datos.cliente.colonia, 'Ciudad Obregón Centro');
});

// A1 · Vigencia de 15 días naturales (re-presentación del Sprint 1)
const crearConEdad = async (t, dias, aprobar = false) => {
  const creada = await pedir('POST', '/api/cotizaciones/web', solicitud);
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  if (aprobar) assert.equal((await pedir('PATCH', `/api/cotizaciones/${creada.datos.id}/aprobar`)).status, 200);
  await query(`UPDATE cotizaciones SET creada_en = NOW() - make_interval(days => $2::int),
                      aprobada_en = aprobada_en - make_interval(days => $2::int) WHERE id = $1`, [creada.datos.id, dias]);
  return creada.datos;
};
const estadoDe = async (id) => (await pedir('GET', `/api/cotizaciones/${id}`)).datos.estado;

test('A1 · una Pendiente de hace 14 días sigue Pendiente', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearConEdad(t, 14);
  assert.equal(await estadoDe(cotizacion.id), 'Pendiente');
});

test('A1 · una Pendiente de hace 15 días queda Vencida y ya no se puede aprobar', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearConEdad(t, 15);
  assert.equal(await estadoDe(cotizacion.id), 'Vencida');
  const aprobar = await pedir('PATCH', `/api/cotizaciones/${cotizacion.id}/aprobar`);
  assert.equal(aprobar.status, 409);
  assert.match(aprobar.datos.error, /venció/);
  const { datos } = await pedir('GET', '/api/cotizaciones?estado=Vencida');
  assert.ok(datos.some((c) => c.id === cotizacion.id));
});

test('A1 · una Aprobada sin unidades asignadas vence y libera sus fechas', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearConEdad(t, 16, true);
  assert.equal(await estadoDe(cotizacion.id), 'Vencida');
  const ocupadas = await rangosOcupados({ query }, solicitud.lineas[0].equipoId);
  assert.ok(!ocupadas.some((rango) => rango.folio === cotizacion.folio));
});

test('R1 · una Aprobada cuenta sus 15 días desde que se aprobó, no desde que se pidió', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearConEdad(t, 14);
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${cotizacion.id}/aprobar`)).status, 200);
  // se pidió hace 20 días y se aprobó hace 3: sigue vigente
  await query(`UPDATE cotizaciones SET creada_en = NOW() - INTERVAL '20 days', aprobada_en = NOW() - INTERVAL '3 days' WHERE id = $1`, [cotizacion.id]);
  const detalle = (await pedir('GET', `/api/cotizaciones/${cotizacion.id}`)).datos;
  assert.equal(detalle.estado, 'Aprobada');
  assert.ok(detalle.aprobadaEn);
  await query(`UPDATE cotizaciones SET aprobada_en = NOW() - INTERVAL '15 days' WHERE id = $1`, [cotizacion.id]);
  assert.equal(await estadoDe(cotizacion.id), 'Vencida');
});

test('A1 · una Aprobada con unidades ya asignadas por Operación no vence', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearConEdad(t, 20, true);
  const unidad = 'PRUEBA-A1-' + randomBytes(4).toString('hex');
  await query('INSERT INTO operacion_equipos (id, datos) VALUES ($1, $2)', [unidad, { id: unidad, state: 'apartado' }]);
  await query('INSERT INTO operacion_rentas (id, equipo_id, datos) VALUES ($1, $1, $2)',
    [unidad, { id: unidad, unit: unidad, cotizacionId: cotizacion.id, status: 'apartado' }]);
  t.after(async () => {
    await query('DELETE FROM operacion_rentas WHERE id = $1', [unidad]);
    await query('DELETE FROM operacion_equipos WHERE id = $1', [unidad]);
  });
  assert.equal(await estadoDe(cotizacion.id), 'Aprobada');
});

test('BASE Sprint 3 · el arranque agrega las 4 columnas de seguimiento sin borrar datos', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const antes = (await query('SELECT COUNT(*) AS n FROM cotizaciones')).rows[0].n;
  const arranque = await readFile(new URL('../backend/db/arranque.sql', import.meta.url), 'utf8');
  await query(arranque);
  await query(arranque);   // se puede correr las veces que sea
  const { rows } = await query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_name = 'cotizaciones'
        AND column_name IN ('motivo_rechazo', 'respondida_en', 'enviada_operativa_en', 'actualizada_en')`);
  assert.equal(rows.length, 4);
  assert.equal((await query('SELECT COUNT(*) AS n FROM cotizaciones')).rows[0].n, antes);
});

test('BASE Sprint 3 · validarYCalcular calcula sin guardar nada', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const db = await pool.connect();
  try {
    const antes = (await db.query('SELECT COUNT(*) AS n FROM cotizaciones')).rows[0].n;
    const { cliente, lineas, costos } = await validarYCalcular(db, solicitud, { origen: 'Web' });
    assert.equal(cliente.nombre, solicitud.cliente.nombre);
    assert.equal(lineas.length, 1);
    assert.ok(costos.total > 0);
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM cotizaciones')).rows[0].n, antes);
  } finally {
    db.release();
  }
});


// HU-09 · Modificar cotización
const lineaEdicion = (fechaInicio, fechaFin, cantidad = 1) => ({ equipoId: 3, cantidad, fechaInicio, fechaFin });
const crearPanel = async (t, lineas) => {
  const creada = await pedir('POST', '/api/cotizaciones/panel', { ...solicitud, lineas });
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  return creada.datos;
};

test('HU-09 · editar una Pendiente recalcula el total y conserva folio, origen y fecha de creación', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const creada = await crearPanel(t, [lineaEdicion('2027-06-01', '2027-06-03')]);
  const antes = (await query('SELECT folio, origen, creada_en FROM cotizaciones WHERE id = $1', [creada.id])).rows[0];

  const editada = await pedir('PUT', `/api/cotizaciones/${creada.id}`, {
    cliente: { ...solicitud.cliente, nombre: 'Cliente Editado', municipio: 'Navojoa', codigoPostal: '85800', colonia: 'Navojoa Centro' },
    notas: 'Notas nuevas',
    lineas: [lineaEdicion('2027-06-01', '2027-06-05', 2), { equipoId: 1, cantidad: 1, fechaInicio: '2027-06-02', fechaFin: '2027-06-02' }],
  });
  assert.equal(editada.status, 200);
  assert.equal(editada.datos.folio, creada.folio);
  assert.notEqual(editada.datos.total, creada.total);

  const { datos } = await pedir('GET', `/api/cotizaciones/${creada.id}`);
  assert.equal(datos.total, editada.datos.total);
  assert.equal(datos.cliente.nombre, 'Cliente Editado');
  assert.equal(datos.cliente.municipio, 'Navojoa');
  assert.equal(datos.notas, 'Notas nuevas');
  assert.equal(datos.envio, 3 * 1200);                                 // 3 unidades × $1,200 (zona 2)
  assert.deepEqual(datos.lineas.map((l) => [l.equipoId, l.cantidad, l.fechaInicio, l.fechaFin]),
    [[3, 2, '2027-06-01', '2027-06-05'], [1, 1, '2027-06-02', '2027-06-02']]);
  const despues = (await query('SELECT folio, origen, creada_en, estado, actualizada_en FROM cotizaciones WHERE id = $1', [creada.id])).rows[0];
  assert.deepEqual([despues.folio, despues.origen, despues.creada_en.getTime(), despues.estado],
    [antes.folio, antes.origen, antes.creada_en.getTime(), 'Pendiente']);
  assert.ok(despues.actualizada_en);
});

test('HU-09 · solo se editan Pendientes: una Aprobada o Vencida responde 409 y una que no existe 404', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cuerpo = { ...solicitud, lineas: [lineaEdicion('2027-07-01', '2027-07-02')] };
  const aprobada = await crearPanel(t, cuerpo.lineas);
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${aprobada.id}/aprobar`)).status, 200);
  const r1 = await pedir('PUT', `/api/cotizaciones/${aprobada.id}`, cuerpo);
  assert.equal(r1.status, 409);
  assert.match(r1.datos.error, /Pendientes/);

  const vieja = await crearPanel(t, [lineaEdicion('2027-07-10', '2027-07-11')]);
  await query("UPDATE cotizaciones SET creada_en = NOW() - INTERVAL '16 days' WHERE id = $1", [vieja.id]);
  assert.equal((await pedir('PUT', `/api/cotizaciones/${vieja.id}`, cuerpo)).status, 409);

  assert.equal((await pedir('PUT', '/api/cotizaciones/999999', cuerpo)).status, 404);
  assert.equal((await pedir('PUT', '/api/cotizaciones/abc', cuerpo)).status, 404);
});

test('HU-09 · se aplican las validaciones de crear: fechas apartadas dan 409 y datos inválidos 400 sin cambiar nada', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const apartada = await crearPanel(t, [lineaEdicion('2027-08-10', '2027-08-12')]);
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${apartada.id}/aprobar`)).status, 200);
  const editar = await crearPanel(t, [lineaEdicion('2027-08-20', '2027-08-21')]);

  const choca = await pedir('PUT', `/api/cotizaciones/${editar.id}`, { ...solicitud, lineas: [lineaEdicion('2027-08-11', '2027-08-13')] });
  assert.equal(choca.status, 409);
  const sinEquipos = await pedir('PUT', `/api/cotizaciones/${editar.id}`, { ...solicitud, lineas: [] });
  assert.equal(sinEquipos.status, 400);
  const malCliente = await pedir('PUT', `/api/cotizaciones/${editar.id}`, { ...solicitud, cliente: { ...solicitud.cliente, telefono: '123' }, lineas: [lineaEdicion('2027-08-20', '2027-08-21')] });
  assert.equal(malCliente.status, 400);
  assert.ok(malCliente.datos.errores.telefono);

  const { datos } = await pedir('GET', `/api/cotizaciones/${editar.id}`);
  assert.equal(datos.total, editar.total);
  assert.deepEqual(datos.lineas.map((l) => [l.fechaInicio, l.fechaFin]), [['2027-08-20', '2027-08-21']]);
});

test('HU-09 · una cotización que el cliente regresó por cambios (otra vez Pendiente) se puede editar', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await crearPanel(t, [lineaEdicion('2027-09-01', '2027-09-03')]);
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${cotizacion.id}/aprobar`)).status, 200);
  // HU-08 (Katia) regresa la cotización a Pendiente cuando el cliente pide cambios.
  await query("UPDATE cotizaciones SET estado = 'Pendiente' WHERE id = $1", [cotizacion.id]);
  const editada = await pedir('PUT', `/api/cotizaciones/${cotizacion.id}`, { ...solicitud, lineas: [lineaEdicion('2027-09-01', '2027-09-04')] });
  assert.equal(editada.status, 200);
  assert.equal(editada.datos.folio, cotizacion.folio);
});

test('HU-09 · sin sesión no se puede editar', async () => {
  const respuesta = await fetch(origen + '/api/cotizaciones/1', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(solicitud),
  });
  assert.equal(respuesta.status, 401);
});

// HU-08 · Registrar respuesta del cliente
const aprobadaEn = async (t, fechaInicio, fechaFin) => {
  const creada = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, lineas: [lineaEn(fechaInicio, fechaFin)] });
  assert.equal(creada.status, 201);
  t.after(() => borrarCotizacion(creada.datos.id));
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${creada.datos.id}/aprobar`)).status, 200);
  return creada.datos;
};
const apartada = async (folio) => (await rangosOcupados({ query }, 3)).some((rango) => rango.folio === folio);
const responder = (id, respuesta) => pedir('POST', `/api/cotizaciones/${id}/respuesta`, { respuesta });
// Simula que Operación ya apartó una unidad para la cotización; se borra al terminar la prueba.
const unidadAsignada = async (t, cotizacionId) => {
  const unidad = 'PRUEBA-' + randomBytes(4).toString('hex');
  await query('INSERT INTO operacion_equipos (id, datos) VALUES ($1, $2)', [unidad, { id: unidad, state: 'apartado' }]);
  await query('INSERT INTO operacion_rentas (id, equipo_id, datos) VALUES ($1, $1, $2)',
    [unidad, { id: unidad, unit: unidad, cotizacionId, status: 'apartado' }]);
  t.after(async () => {
    await query('DELETE FROM operacion_rentas WHERE id = $1', [unidad]);
    await query('DELETE FROM operacion_equipos WHERE id = $1', [unidad]);
  });
  return unidad;
};

test('HU-08 · Aceptada sigue apartando sus fechas y guarda cuándo respondió', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-06-01', '2027-06-03');
  const { status, datos } = await responder(cotizacion.id, 'Aceptada');
  assert.equal(status, 200);
  assert.equal(datos.estado, 'Aceptada');
  assert.ok(await apartada(cotizacion.folio));
  const detalle = (await pedir('GET', `/api/cotizaciones/${cotizacion.id}`)).datos;
  assert.equal(detalle.estado, 'Aceptada');
  assert.ok(detalle.respondidaEn);
  assert.equal(detalle.enviadaOperativaEn, null);
  // ya respondida no se vuelve a responder
  assert.equal((await responder(cotizacion.id, 'No aceptada')).status, 409);
});

test('HU-08 · No aceptada libera las fechas de sus equipos', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-06-05', '2027-06-07');
  assert.ok(await apartada(cotizacion.folio));
  const { status, datos } = await responder(cotizacion.id, 'No aceptada');
  assert.equal(status, 200);
  assert.equal(datos.estado, 'No aceptada');
  assert.ok(!(await apartada(cotizacion.folio)));
});

test('HU-08 · si pide cambios regresa a Pendiente, libera fechas y se puede aprobar otra vez', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-06-09', '2027-06-11');
  const { status, datos } = await responder(cotizacion.id, 'Cambios');
  assert.equal(status, 200);
  assert.equal(datos.estado, 'Pendiente');
  assert.ok(!(await apartada(cotizacion.folio)));
  assert.equal((await pedir('PATCH', `/api/cotizaciones/${cotizacion.id}/aprobar`)).status, 200);
});

test('HU-08 · solo una Aprobada recibe respuesta; respuesta inválida 400 y id que no existe 404', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const pendiente = await pedir('POST', '/api/cotizaciones/web', solicitud);
  t.after(() => borrarCotizacion(pendiente.datos.id));
  const comoPendiente = await responder(pendiente.datos.id, 'Aceptada');
  assert.equal(comoPendiente.status, 409);
  assert.match(comoPendiente.datos.error, /Aprobadas/);
  assert.equal((await responder(pendiente.datos.id, 'Tal vez')).status, 400);
  assert.equal((await responder(pendiente.datos.id, 'toString')).status, 400);
  assert.equal((await responder(999999, 'Aceptada')).status, 404);
  assert.equal(await estadoDe(pendiente.datos.id), 'Pendiente');
});

test('HU-08 · el auxiliar también registra la respuesta del cliente', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-06-13', '2027-06-15');
  const usuario = 'auxiliar-' + randomBytes(8).toString('hex');
  const { rows: [cuenta] } = await query(
    "INSERT INTO auth_usuarios (usuario_cifrado, usuario_indice, contrasena_hash, rol) VALUES ($1, $2, $3, 'auxiliar') RETURNING id",
    [cifrarUsuario(usuario), indiceUsuario(usuario), await hashContrasena(randomBytes(32).toString('hex'))]);
  t.after(() => query('DELETE FROM auth_usuarios WHERE id = $1', [cuenta.id]));
  const token = randomBytes(32).toString('hex');
  await query("INSERT INTO auth_sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, NOW() + INTERVAL '1 hour')", [hashToken(token), cuenta.id]);
  const respuesta = await fetch(`${origen}/api/cotizaciones/${cotizacion.id}/respuesta`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `${nombreCookie()}=${token}` },
    body: JSON.stringify({ respuesta: 'Aceptada' }),
  });
  assert.equal(respuesta.status, 200);
  assert.equal(await estadoDe(cotizacion.id), 'Aceptada');
});

test('HU-08 · con unidades ya asignadas por Operación no se liberan sus fechas', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-06-17', '2027-06-19');
  await unidadAsignada(t, cotizacion.id);
  const cambios = await responder(cotizacion.id, 'Cambios');
  assert.equal(cambios.status, 409);
  assert.match(cambios.datos.error, /Operación ya asignó/);
  assert.equal(await estadoDe(cotizacion.id), 'Aprobada');
  assert.equal((await responder(cotizacion.id, 'Aceptada')).status, 200);
});

test('HU-08 · una Aceptada no vence y una que regresó por cambios cuenta 15 días desde la respuesta', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const aceptada = await aprobadaEn(t, '2027-06-21', '2027-06-23');
  assert.equal((await responder(aceptada.id, 'Aceptada')).status, 200);
  const cambios = await aprobadaEn(t, '2027-06-25', '2027-06-27');
  assert.equal((await responder(cambios.id, 'Cambios')).status, 200);
  // las dos se pidieron hace 20 días; la de cambios se respondió hace 3
  await query("UPDATE cotizaciones SET creada_en = NOW() - INTERVAL '20 days', aprobada_en = NOW() - INTERVAL '19 days' WHERE id = ANY($1::int[])", [[aceptada.id, cambios.id]]);
  await query("UPDATE cotizaciones SET respondida_en = NOW() - INTERVAL '3 days' WHERE id = $1", [cambios.id]);
  assert.equal(await estadoDe(aceptada.id), 'Aceptada');
  assert.equal(await estadoDe(cambios.id), 'Pendiente');
  await query("UPDATE cotizaciones SET respondida_en = NOW() - INTERVAL '15 days' WHERE id = $1", [cambios.id]);
  assert.equal(await estadoDe(cambios.id), 'Vencida');
});

// HU-12 · Enviar rentas aceptadas a operativa
const aceptadaEn = async (t, fechaInicio, fechaFin) => {
  const cotizacion = await aprobadaEn(t, fechaInicio, fechaFin);
  assert.equal((await responder(cotizacion.id, 'Aceptada')).status, 200);
  return cotizacion;
};
const enviar = (id, cuerpo = {}) => pedir('POST', `/api/cotizaciones/${id}/operativa`, cuerpo);
const porAsignar = async (id) => (await cotizacionesAprobadas({ query }, id))[0];
// Simula la copia ya custodiada por HU-11; la ruta de subida y su PDF se prueban por separado.
const copiaFirmadaDePrueba = async (id) => {
  const archivo = Buffer.from('%PDF-1.4\n%Solo fixture de prueba\nstartxref\n0\n%%EOF');
  await query('INSERT INTO contratos_firmados (cotizacion_id, archivo, sha256, usuario_id) VALUES ($1, $2, $3, $4)',
    [id, archivo, createHash('sha256').update(archivo).digest('hex'), cuentaId]);
};

test('HU-12 · solo una Aceptada con copia firmada llega a Operación con sus notas', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aceptadaEn(t, '2027-07-01', '2027-07-03');
  assert.equal(await porAsignar(cotizacion.id), undefined);
  const sinFirma = await enviar(cotizacion.id);
  assert.equal(sinFirma.status, 409);
  assert.match(sinFirma.datos.error, /copia firmada/);
  await assert.rejects(crearApartado(cotizacion.id, []), { status: 409 });
  await assert.rejects(crearApartado(999999, []), { status: 404 });
  await copiaFirmadaDePrueba(cotizacion.id);
  assert.equal(await porAsignar(cotizacion.id), undefined); // firmada pero aún no enviada

  const { status, datos } = await enviar(cotizacion.id, { notasEntrega: '  Entrar por la puerta 3  ' });
  assert.equal(status, 200);
  assert.ok(datos.enviadaEn);
  assert.equal(datos.notasEntrega, 'Entrar por la puerta 3');

  const detalle = (await pedir('GET', `/api/cotizaciones/${cotizacion.id}`)).datos;
  assert.equal(detalle.estado, 'Aceptada');
  assert.ok(detalle.enviadaOperativaEn);
  assert.equal(detalle.notasEntrega, 'Entrar por la puerta 3');
  const enOperacion = await porAsignar(cotizacion.id);
  assert.equal(enOperacion.folio, cotizacion.folio);
  assert.equal(enOperacion.notasEntrega, 'Entrar por la puerta 3');
  assert.ok(await apartada(cotizacion.folio));

  const otraVez = await enviar(cotizacion.id);
  assert.equal(otraVez.status, 409);
  assert.match(otraVez.datos.error, /ya se envió/);
});

test('HU-12 · sin notas también se envía; solo Aceptadas, notas inválidas 400 y id que no existe 404', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const aprobada = await aprobadaEn(t, '2027-07-05', '2027-07-07');
  const comoAprobada = await enviar(aprobada.id);
  assert.equal(comoAprobada.status, 409);
  assert.match(comoAprobada.datos.error, /aceptó/);
  assert.equal(await porAsignar(aprobada.id), undefined);
  await assert.rejects(crearApartado(aprobada.id, []), { status: 409 });

  const cotizacion = await aceptadaEn(t, '2027-07-09', '2027-07-11');
  assert.equal((await enviar(cotizacion.id, { notasEntrega: 12 })).status, 400);
  assert.equal((await enviar(cotizacion.id, { notasEntrega: 'x'.repeat(501) })).status, 400);
  assert.equal((await enviar(999999)).status, 404);
  await copiaFirmadaDePrueba(cotizacion.id);
  const { status, datos } = await enviar(cotizacion.id);
  assert.equal(status, 200);
  assert.equal(datos.notasEntrega, null);
});

test('HU-12 · si Operación ya había asignado unidades, las notas llegan a esas rentas', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-07-13', '2027-07-15');
  const unidad = await unidadAsignada(t, cotizacion.id);
  assert.equal((await responder(cotizacion.id, 'Aceptada')).status, 200);
  await copiaFirmadaDePrueba(cotizacion.id);
  assert.equal((await enviar(cotizacion.id, { notasEntrega: 'Se requiere operador certificado' })).status, 200);
  const { rows: [renta] } = await query('SELECT datos FROM operacion_rentas WHERE id = $1', [unidad]);
  assert.equal(renta.datos.deliveryNotes, 'Se requiere operador certificado');
});

// Retro del Sprint 2 · ordenar la lista de cotizaciones
test('Retro Sprint 2 · la lista se ordena por total, antigüedad o cliente; un orden desconocido es 400', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const porTotal = await pedir('GET', '/api/cotizaciones?orden=total');
  assert.equal(porTotal.status, 200);
  const totales = porTotal.datos.map((c) => Number(c.total));
  assert.deepEqual(totales, [...totales].sort((a, b) => b - a));

  const recientes = (await pedir('GET', '/api/cotizaciones')).datos.map((c) => c.id);
  const antiguas = (await pedir('GET', '/api/cotizaciones?orden=antiguas')).datos.map((c) => c.id);
  assert.deepEqual(antiguas, [...recientes].reverse());

  // dos clientes de prueba: «zeta» se capturó primero, pero por nombre va después de «alfa»
  for (const empresa of ['Zeta Orden Prueba', 'alfa Orden Prueba']) {
    const creada = await pedir('POST', '/api/cotizaciones/web', { ...solicitud, cliente: { ...solicitud.cliente, empresa } });
    assert.equal(creada.status, 201);
    t.after(() => borrarCotizacion(creada.datos.id));
  }
  const porCliente = (await pedir('GET', '/api/cotizaciones?orden=cliente&q=Orden Prueba')).datos.map((c) => c.empresa);
  assert.deepEqual(porCliente, ['alfa Orden Prueba', 'Zeta Orden Prueba']);

  assert.equal((await pedir('GET', '/api/cotizaciones?orden=renta')).status, 200);
  assert.equal((await pedir('GET', '/api/cotizaciones?orden=id;DROP')).status, 400);
  assert.equal((await pedir('GET', '/api/cotizaciones?orden=toString')).status, 400);
});

// HU-11 · Generar contrato de renta
test('HU-11 · sin sesión no se puede descargar ningún contrato', async () => {
  assert.equal((await fetch(origen + '/api/cotizaciones/1/contrato')).status, 401);
});

test('HU-11 · solo una Aceptada genera su contrato en PDF', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const cotizacion = await aprobadaEn(t, '2027-08-02', '2027-08-04');
  const ruta = `/api/cotizaciones/${cotizacion.id}/contrato`;
  const descargar = (url) => fetch(origen + url, { headers: { Cookie: cookie } });

  assert.equal((await descargar('/api/cotizaciones/no/contrato')).status, 400);
  assert.equal((await descargar('/api/cotizaciones/999999/contrato')).status, 404);
  const comoAprobada = await descargar(ruta);
  assert.equal(comoAprobada.status, 409);
  assert.match((await comoAprobada.json()).error, /aceptó/);

  assert.equal((await responder(cotizacion.id, 'Aceptada')).status, 200);
  const sinDatos = await descargar(ruta);
  assert.equal(sinDatos.status, 409);
  assert.match((await sinDatos.json()).error, /datos/i);
  const anteriores = [
    'CONTRATO_ARRENDADORA_NOMBRE', 'CONTRATO_ARRENDADORA_RFC',
    'CONTRATO_ARRENDADORA_DOMICILIO', 'CONTRATO_ARRENDADORA_FIRMANTE',
  ].map((clave) => [clave, process.env[clave]]);
  process.env.CONTRATO_ARRENDADORA_NOMBRE = 'Arrendadora Escolar';
  process.env.CONTRATO_ARRENDADORA_RFC = 'AES010101AB1';
  process.env.CONTRATO_ARRENDADORA_DOMICILIO = 'Calle Ejemplo 100, Cajeme';
  process.env.CONTRATO_ARRENDADORA_FIRMANTE = 'Representante Escolar';
  t.after(() => {
    for (const [clave, valor] of anteriores) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });
  const guardada = await pedir('PATCH', `${ruta}/datos`, {
    nombreFiscal: 'Cliente Escolar', rfc: 'CES010101AB1',
    domicilio: 'Calle Ejemplo 200, Cajeme', firmante: 'Cliente de Prueba',
  });
  assert.equal(guardada.status, 200);
  const respuesta = await descargar(ruta);
  assert.equal(respuesta.status, 200);
  assert.match(respuesta.headers.get('content-type'), /application\/pdf/);
  assert.match(respuesta.headers.get('content-disposition'), new RegExp(`${cotizacion.folio.replace('COT-', 'CTR-')}\\.pdf`));
  assert.ok(Buffer.from(await respuesta.arrayBuffer()).subarray(0, 5).toString() === '%PDF-');
});
