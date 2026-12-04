import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { app } from '../backend/src/app.js';
import { pool, query } from '../backend/src/db.js';
import { listarEquipos } from '../backend/src/catalogo.js';
import { hoyMx } from '../compartido/fechas.js';

let servidor;
let origen;
let hayBase = true;

const enDias = (dias) => {
  const fecha = new Date(`${hoyMx()}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
};

test.before(async () => {
  servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  origen = `http://127.0.0.1:${servidor.address().port}`;
  try { await query('SELECT 1'); } catch { hayBase = false; }
});

test.after(async () => {
  await new Promise((listo) => servidor.close(listo));
  await pool.end();
});

test('HU-03 · el catálogo público conserva la privacidad y admite búsqueda y tipo', async (t) => {
  if (hayBase) {
    const respuesta = await fetch(`${origen}/api/equipos`);
    assert.equal(respuesta.status, 200);
    const equipos = await respuesta.json();
    assert.ok(Array.isArray(equipos));
    if (equipos.length) assert.ok(!('disponible' in equipos[0]) && 'tarifaDia' in equipos[0]);
    const toyota = await fetch(`${origen}/api/equipos?q=TOYOTA`);
    assert.equal(toyota.status, 200);
    assert.ok((await toyota.json()).every((e) => /toyota/i.test(`${e.nombre} ${e.modelo}`)));
    const porTipo = await fetch(`${origen}/api/equipos?tipo=Montacargas`);
    assert.equal(porTipo.status, 200);
    assert.ok((await porTipo.json()).every((e) => e.tipo === 'Montacargas'));
  } else {
    t.diagnostic('sin PostgreSQL: se prueba solamente la validación HTTP');
  }
  for (const ruta of [
    '/api/equipos?desde=2027-01-10&hasta=2027-01-11',
    '/api/equipos?disponibles=1',
    '/api/equipos?disponibles=0',
  ]) {
    assert.equal((await fetch(origen + ruta)).status, 403, ruta);
  }
  assert.equal((await fetch(`${origen}/api/interno/equipos?disponibles=1`)).status, 401);
  assert.equal((await fetch(`${origen}/api/equipos?q=a&q=b`)).status, 400);
});

test('HU-03 · busca, combina filtros internos y excluye choques inclusivos en PostgreSQL', async (t) => {
  if (!hayBase) return t.skip('sin PostgreSQL');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const tipo = `Prueba HU03 ${randomBytes(4).toString('hex')}`;
    const agregar = async (nombre, modelo, disponible) => {
      const { rows } = await db.query(
        'INSERT INTO equipos (nombre, tipo, modelo, caracteristicas, tarifa_dia, foto, disponible) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [nombre, tipo, modelo, 'Equipo temporal de prueba', 100, '/img/equipos/montacargas-toyota.png', disponible],
      );
      return rows[0].id;
    };
    const toyota = await agregar('Montacargas Toyota prueba', '8FG25', true);
    const libre = await agregar('Equipo libre de prueba', 'MODELO-HU03', true);
    const noDisponible = await agregar('Equipo no disponible de prueba', 'ND-HU03', false);
    const { rows: clientes } = await db.query(
      "INSERT INTO clientes (nombre, telefono, correo, municipio, direccion) VALUES ('Prueba HU03', '6441234567', 'catalogo@prueba.mx', 'Cajeme', 'Prueba 1') RETURNING id",
    );
    const { rows: cotizaciones } = await db.query(
      "INSERT INTO cotizaciones (cliente_id, estado, subtotal, iva, total) VALUES ($1, 'Aprobada', 300, 48, 348) RETURNING id",
      [clientes[0].id],
    );
    await db.query(
      'INSERT INTO cotizacion_equipos (cotizacion_id, equipo_id, cantidad, fecha_inicio, fecha_fin, dias, tarifa_dia, importe) VALUES ($1,$2,1,$3,$4,3,100,300)',
      [cotizaciones[0].id, toyota, enDias(40), enDias(42)],
    );
    const ids = (opciones) => listarEquipos(db, { tipo, ...opciones }).then((equipos) => equipos.map((e) => e.id));

    assert.deepEqual(await ids({ q: 'TOYOTA' }), [toyota]);
    assert.deepEqual(await ids({ q: 'modelo-hu03' }), [libre]);
    assert.deepEqual(await ids({ desde: enDias(41), hasta: enDias(45) }), [libre, noDisponible]);
    assert.deepEqual(await ids({ desde: enDias(42), hasta: enDias(45) }), [libre, noDisponible]);
    assert.deepEqual(await ids({ desde: enDias(43), hasta: enDias(45) }), [toyota, libre, noDisponible]);
    assert.deepEqual(await ids({ soloDisponibles: true }), [toyota, libre]);
    assert.deepEqual(await ids({ desde: enDias(41), hasta: enDias(45), soloDisponibles: true }), [libre]);
    assert.deepEqual(await ids({ q: 'zzz', soloDisponibles: true }), []);
  } finally {
    try { await db.query('ROLLBACK'); } finally { db.release(); }
  }
});

test('HU-03 · parametriza búsqueda y filtros de fecha sin requerir PostgreSQL', async () => {
  let consulta;
  let parametros;
  const esperado = [{ id: 10, nombre: 'Toyota' }];
  const db = {
    async query(sql, valores) {
      consulta = sql;
      parametros = valores;
      return { rows: esperado };
    },
  };
  assert.deepEqual(await listarEquipos(db), esperado);
  assert.match(consulta, /FROM equipos ORDER BY id$/);
  assert.deepEqual(parametros, []);
  assert.deepEqual(await listarEquipos(db, {
    q: "TOYOTA_%' OR 1=1 --", tipo: 'Montacargas', desde: enDias(5), hasta: enDias(6), soloDisponibles: true,
  }), esperado);
  assert.match(consulta, /nombre ILIKE \$1 OR modelo ILIKE \$1/);
  assert.match(consulta, /tipo = \$2/);
  assert.match(consulta, /c\.estado = ANY\(\$3::text\[\]\)/);
  assert.match(consulta, /ce\.fecha_inicio <= \$5::date AND ce\.fecha_fin >= \$4::date/);
  assert.match(consulta, /disponible = TRUE/);
  assert.ok(!consulta.includes('OR 1=1'));
  assert.deepEqual(parametros, ["%TOYOTA\\_\\%' OR 1=1 --%", 'Montacargas', ['Aprobada', 'Aceptada'], enDias(5), enDias(6)]);
});
