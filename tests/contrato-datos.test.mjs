import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { app } from '../backend/src/app.js';
import { query, pool } from '../backend/src/db.js';
import { prepararBase } from '../backend/src/preparar-base.js';
import { validarDatosContrato, datosArrendadora } from '../backend/src/datos-contrato.js';
import { cifrarUsuario, indiceUsuario, hashContrasena } from '../backend/src/auth/credenciales.js';
import { hashToken, nombreCookie } from '../backend/src/auth/sesion.js';
import { cotizacionesAprobadas } from '../backend/src/reservaciones.js';
import { crearApartado } from '../backend/src/operacion.js';

const clienteContrato = {
  nombreFiscal: 'Constructora Escolar', rfc: 'CES010101AB1',
  domicilio: 'Calle Ejemplo 200, Cajeme, Sonora', firmante: 'Representante de Prueba',
};

test('Contrato · normaliza el RFC y rechaza nombres, domicilio o RFC inválidos', () => {
  assert.equal(validarDatosContrato({ ...clienteContrato, rfc: 'ces010101ab1' }).rfc, 'CES010101AB1');
  assert.throws(() => validarDatosContrato({ ...clienteContrato, firmante: '' }), { status: 400 });
  assert.throws(() => validarDatosContrato({ ...clienteContrato, rfc: 'RFC-FALSO' }), { status: 400 });
  assert.throws(() => validarDatosContrato({ ...clienteContrato, domicilio: 'A'.repeat(251) }), { status: 400 });
});

test('Contrato · sesión, datos, PDF para firma y copia privada (solo base desechable)', async (t) => {
  if (process.env.CONTRATO_TEST_DB !== '1'
    || !/\/renta_contrato_katia_tests(?:\?|$)/.test(process.env.DATABASE_URL || '')) {
    return t.skip('requiere CONTRATO_TEST_DB=1 y renta_contrato_katia_tests aislada');
  }
  process.env.AUTH_KEY ||= randomBytes(32).toString('hex');
  await prepararBase();

  const variables = {
    CONTRATO_ARRENDADORA_NOMBRE: 'Arrendadora Escolar S.A. de C.V.',
    CONTRATO_ARRENDADORA_RFC: 'AES010101AB1',
    CONTRATO_ARRENDADORA_DOMICILIO: 'Calle Ejemplo 100, Cajeme, Sonora',
    CONTRATO_ARRENDADORA_FIRMANTE: 'Representante Escolar',
  };
  const previas = Object.fromEntries(Object.keys(variables).map((clave) => [clave, process.env[clave]]));
  for (const clave of Object.keys(variables)) delete process.env[clave];
  let servidor;
  let usuarioId;
  let consultaId;
  let clienteId;
  let cotizacionId;
  let pendienteId;
  try {
    const usuario = `contrato-${randomBytes(6).toString('hex')}`;
    const { rows: [cuenta] } = await query(
      `INSERT INTO auth_usuarios (usuario_cifrado, usuario_indice, contrasena_hash, rol)
       VALUES ($1, $2, $3, 'admin') RETURNING id`,
      [cifrarUsuario(usuario), indiceUsuario(usuario), await hashContrasena(randomBytes(20).toString('hex'))],
    );
    usuarioId = cuenta.id;
    const token = randomBytes(32).toString('hex');
    await query("INSERT INTO auth_sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, NOW() + INTERVAL '1 hour')",
      [hashToken(token), usuarioId]);
    const nombreConsulta = `consulta-${randomBytes(6).toString('hex')}`;
    const { rows: [consulta] } = await query(
      `INSERT INTO auth_usuarios (usuario_cifrado, usuario_indice, contrasena_hash, rol)
       VALUES ($1, $2, $3, 'consulta') RETURNING id`,
      [cifrarUsuario(nombreConsulta), indiceUsuario(nombreConsulta),
        await hashContrasena(randomBytes(20).toString('hex'))],
    );
    consultaId = consulta.id;
    const tokenConsulta = randomBytes(32).toString('hex');
    await query("INSERT INTO auth_sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, NOW() + INTERVAL '1 hour')",
      [hashToken(tokenConsulta), consultaId]);
    const { rows: [cliente] } = await query(
      `INSERT INTO clientes (nombre, telefono, correo, empresa, municipio, direccion)
       VALUES ('Contacto de prueba', '6441234567', 'contrato@example.com', 'Constructora Escolar', 'Cajeme', 'Calle Entrega 1')
       RETURNING id`,
    );
    clienteId = cliente.id;
    const folio = `COT-${randomBytes(4).toString('hex').toUpperCase()}`;
    const { rows: [cotizacion] } = await query(
      `INSERT INTO cotizaciones (folio, cliente_id, origen, estado, subtotal, envio, iva, total)
       VALUES ($1, $2, 'Panel', 'Aceptada', 1200, 0, 192, 1392) RETURNING id`,
      [folio, clienteId],
    );
    cotizacionId = cotizacion.id;
    const { rows: [pendiente] } = await query(
      `INSERT INTO cotizaciones (cliente_id, origen, estado, subtotal, envio, iva, total)
       VALUES ($1, 'Panel', 'Pendiente', 1200, 0, 192, 1392) RETURNING id`, [clienteId],
    );
    pendienteId = pendiente.id;
    await query(
      `INSERT INTO cotizacion_equipos (cotizacion_id, equipo_id, cantidad, fecha_inicio, fecha_fin, dias, tarifa_dia, importe)
       VALUES ($1, 1, 1, CURRENT_DATE + 20, CURRENT_DATE + 20, 1, 1200, 1200)`, [cotizacionId],
    );

    servidor = app.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    const origen = `http://127.0.0.1:${servidor.address().port}`;
    const ruta = `/api/cotizaciones/${cotizacionId}/contrato`;
    const rutaOperativa = `/api/cotizaciones/${cotizacionId}/operativa`;
    const cookie = `${nombreCookie()}=${token}`;
    const pedir = (url, method = 'GET', body, headers = {}) => fetch(origen + url, {
      method, headers: { Cookie: cookie, ...headers }, body,
    });
    const comoConsulta = (url, method = 'GET', body, headers = {}) => fetch(origen + url, {
      method, headers: { Cookie: `${nombreCookie()}=${tokenConsulta}`, ...headers }, body,
    });
    const guardar = (datos) => pedir(`${ruta}/datos`, 'PATCH', JSON.stringify(datos), { 'Content-Type': 'application/json' });

    assert.equal((await pedir(rutaOperativa, 'POST', JSON.stringify({}), { 'Content-Type': 'application/json' })).status, 409);
    assert.equal((await cotizacionesAprobadas({ query }, cotizacionId)).length, 0);
    await assert.rejects(crearApartado(cotizacionId, []), { status: 409 });
    assert.equal((await fetch(origen + ruta)).status, 401);
    assert.equal((await fetch(origen + `${ruta}/estado`)).status, 401);
    assert.equal((await fetch(origen + `${ruta}/firmado`)).status, 401);
    assert.equal((await fetch(origen + `${ruta}/datos`, { method: 'PATCH' })).status, 401);
    assert.equal((await fetch(origen + `${ruta}/firmado`, { method: 'POST' })).status, 401);
    assert.equal((await comoConsulta(`${ruta}/estado`)).status, 403);
    assert.equal((await comoConsulta(ruta)).status, 403);
    assert.equal((await comoConsulta(`${ruta}/datos`, 'PATCH', JSON.stringify(clienteContrato),
      { 'Content-Type': 'application/json' })).status, 403);
    assert.equal((await comoConsulta(`${ruta}/firmado`, 'POST', Buffer.from('%PDF-'),
      { 'Content-Type': 'application/pdf' })).status, 403);
    assert.equal((await pedir(`/api/cotizaciones/${pendienteId}/contrato/estado`)).status, 409);
    assert.equal((await pedir(ruta)).status, 409);
    assert.equal((await guardar({ ...clienteContrato, rfc: 'INVALIDO' })).status, 400);

    const guardada = await guardar(clienteContrato);
    assert.equal(guardada.status, 200);
    assert.equal((await guardada.json()).datos.rfc, clienteContrato.rfc);
    const faltanEmpresa = await pedir(ruta);
    assert.equal(faltanEmpresa.status, 409);
    assert.match((await faltanEmpresa.json()).error, /arrendadora/i);
    assert.equal((await pedir(`${ruta}/estado`).then((r) => r.json())).arrendadoraLista, false);

    Object.assign(process.env, variables);
    assert.ok(datosArrendadora());
    assert.equal((await pedir(`${ruta}/estado`).then((r) => r.json())).arrendadoraLista, true);
    assert.equal((await guardar({ ...clienteContrato, firmante: 'Firmante corregido' })).status, 200);
    const pdf = await pedir(ruta);
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-disposition'), /CTR-.*\.pdf/);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal((await pedir(rutaOperativa, 'POST', JSON.stringify({}), { 'Content-Type': 'application/json' })).status, 409);

    assert.equal((await pedir(`${ruta}/firmado`, 'POST', bytes, { 'Content-Type': 'application/octet-stream' })).status, 415);
    assert.equal((await pedir(`${ruta}/firmado`, 'POST', Buffer.from('%PDF-incorrecto%%EOF'), { 'Content-Type': 'application/pdf' })).status, 400);
    assert.equal((await pedir(`${ruta}/firmado`, 'POST', Buffer.alloc(5 * 1024 * 1024 + 1),
      { 'Content-Type': 'application/pdf' })).status, 413);
    const subida = await pedir(`${ruta}/firmado`, 'POST', bytes, { 'Content-Type': 'application/pdf' });
    assert.equal(subida.status, 201);
    assert.ok((await subida.json()).firmado.registradoEn);
    assert.equal((await cotizacionesAprobadas({ query }, cotizacionId)).length, 0);
    await assert.rejects(crearApartado(cotizacionId, []), { status: 409 });
    assert.equal((await pedir(rutaOperativa, 'POST', JSON.stringify({}), { 'Content-Type': 'application/json' })).status, 200);
    assert.equal((await cotizacionesAprobadas({ query }, cotizacionId)).length, 1);
    assert.equal((await pedir(`${ruta}/firmado`, 'POST', bytes, { 'Content-Type': 'application/pdf' })).status, 409);
    assert.equal((await guardar(clienteContrato)).status, 409);
    const copia = await pedir(`${ruta}/firmado`);
    assert.equal(copia.status, 200);
    assert.match(copia.headers.get('cache-control'), /private, no-store/);
    assert.deepEqual(Buffer.from(await copia.arrayBuffer()), bytes);
    assert.ok((await pedir(`${ruta}/estado`).then((r) => r.json())).firmado.registradoEn);

    await query("UPDATE contratos_firmados SET archivo = decode('255044462d74616d706572', 'hex') WHERE cotizacion_id = $1", [cotizacionId]);
    assert.equal((await pedir(`${ruta}/firmado`)).status, 500);
  } finally {
    if (servidor) await new Promise((resolver) => servidor.close(resolver));
    if (cotizacionId) {
      await query('DELETE FROM contratos_firmados WHERE cotizacion_id = $1', [cotizacionId]);
      await query('DELETE FROM contratos_datos WHERE cotizacion_id = $1', [cotizacionId]);
      await query('DELETE FROM cotizaciones WHERE id = $1', [cotizacionId]);
    }
    if (pendienteId) await query('DELETE FROM cotizaciones WHERE id = $1', [pendienteId]);
    if (clienteId) await query('DELETE FROM clientes WHERE id = $1', [clienteId]);
    if (usuarioId) await query('DELETE FROM auth_usuarios WHERE id = $1', [usuarioId]);
    if (consultaId) await query('DELETE FROM auth_usuarios WHERE id = $1', [consultaId]);
    for (const [clave, valor] of Object.entries(previas)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
    await pool.end();
  }
});
