// BASE · Dueño: Chris. Guardar y editar cotizaciones: la usan POST /web (HU-14a), POST /panel (HU-05)
// y PUT /:id (HU-09). Valida, calcula los costos en el servidor (no confía en lo que manda la pantalla)
// y guarda la cotización con folio COT-0000 y estado Pendiente.
import { pool } from './db.js';
import { errorHttp } from './errores.js';
import { calcularCostos, contarDias } from '../../compartido/costos.js';
import { validarCliente } from '../../compartido/validarCliente.js';
import { MAX_CANTIDAD, MAX_NOTAS, ORIGENES } from '../../compartido/constantes.js';
import { buscarChoque, mensajeChoque } from '../../compartido/ocupadas.js';
import { esPasada } from '../../compartido/fechas.js';
import { rangosOcupados } from './rutas/ocupadas.rutas.js';
import { buscarCodigoPostal, hayCatalogo } from './codigosPostales.js';
import { vencerCotizaciones } from './vigencia.js';

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const CAMPOS_CLIENTE = { nombre: 150, telefono: 10, correo: 100, empresa: 100, municipio: 60, direccion: 200, codigoPostal: 5, colonia: 100 };

// Revisa la forma del cuerpo sin tocar la base. Regresa el cliente ya limpio (trim).
function revisarCuerpo(cuerpo) {
  if (!esObjeto(cuerpo) || !Array.isArray(cuerpo.lineas) || cuerpo.lineas.length === 0) {
    throw errorHttp(400, 'Agrega al menos un equipo a tu cotización.');
  }
  if (!esObjeto(cuerpo.cliente)) throw errorHttp(400, 'Faltan los datos del cliente.');
  if (cuerpo.notas != null && typeof cuerpo.notas !== 'string') {
    throw errorHttp(400, 'Las notas deben ser texto.');
  }
  if ((cuerpo.notas ?? '').length > MAX_NOTAS) {
    throw errorHttp(400, `Las notas no pueden superar ${MAX_NOTAS} caracteres.`);
  }

  const cliente = {};
  const errores = {};
  for (const [campo, maximo] of Object.entries(CAMPOS_CLIENTE)) {
    const valor = cuerpo.cliente[campo];
    cliente[campo] = typeof valor === 'string' ? valor.trim() : '';
    // Comprueba la forma y los límites de almacenamiento; las reglas de HU-06 son compartidas.
    if (valor != null && typeof valor !== 'string') errores[campo] = 'Debe ser texto.';
    else if (campo !== 'empresa' && !cliente[campo]) errores[campo] = 'Este dato es obligatorio.';
    else if (cliente[campo].length > maximo) errores[campo] = `Máximo ${maximo} caracteres.`;
  }
  Object.assign(errores, validarCliente(cliente));
  if (Object.keys(errores).length > 0) {
    throw errorHttp(400, 'Revisa los datos del cliente.', { errores });
  }

  for (const [indice, linea] of cuerpo.lineas.entries()) {
    if (!esObjeto(linea) || !Number.isInteger(linea.equipoId) || linea.equipoId < 1 || linea.equipoId > 2147483647) {
      throw errorHttp(400, `El equipo de la línea ${indice + 1} no es válido.`);
    }
    if (!Number.isInteger(linea.cantidad) || linea.cantidad < 1 || linea.cantidad > MAX_CANTIDAD) {
      throw errorHttp(400, `La cantidad de la línea ${indice + 1} debe ser de 1 a ${MAX_CANTIDAD}.`);
    }
    if (contarDias(linea.fechaInicio, linea.fechaFin) === 0 || linea.fechaInicio.startsWith('0000')) {
      throw errorHttp(400, `Revisa las fechas de la línea ${indice + 1}.`);
    }
    if (esPasada(linea.fechaInicio)) {
      throw errorHttp(400, `La fecha de inicio de la línea ${indice + 1} ya pasó.`);
    }
  }
  return cliente;
}

// Valida y calcula, SIN guardar. La usan crearCotizacion y actualizarCotizacion (HU-09).
// db: cliente de una transacción abierta (pool.connect)
// opciones.origen: 'Web' | 'Panel' (solo 'Web' se salta disponibilidad y choques, como hasta ahora)
// opciones.sinCotizacion: id que se ignora al revisar choques de fechas (la que se edita, HU-09)
// regresa: { cliente, lineas, costos }   ·   lanza errorHttp 400/409
export async function validarYCalcular(db, cuerpo, { origen = 'Panel', sinCotizacion = 0 } = {}) {
  const cliente = revisarCuerpo(cuerpo);

  // A4 (Katia): si ya se cargó el catálogo, el C.P. debe existir y coincidir con el municipio y la colonia.
  if (await hayCatalogo(db)) {
    const info = await buscarCodigoPostal(db, cliente.codigoPostal);
    const error = !info ? { codigoPostal: 'No encontramos ese código postal en Sonora.' }
      : info.municipio !== cliente.municipio ? { municipio: `El código postal ${cliente.codigoPostal} es de ${info.municipio}.` }
      : !info.colonias.includes(cliente.colonia) ? { colonia: 'Elige una colonia de ese código postal.' }
      : null;
    if (error) throw errorHttp(400, 'Revisa los datos del cliente.', { errores: error });
  }
  const ids = [...new Set(cuerpo.lineas.map((linea) => linea.equipoId))];
  const { rows: equipos } = await db.query('SELECT id, nombre, tarifa_dia, disponible FROM equipos WHERE id = ANY($1::int[])', [ids]);
  if (equipos.length !== ids.length) throw errorHttp(400, 'Uno o más equipos ya no existen en el catálogo.');
  // HU-01b: un equipo marcado como No disponible no se puede cotizar.
  const noDisponible = equipos.find((equipo) => !equipo.disponible);
  if (origen !== 'Web' && noDisponible) throw errorHttp(400, `${noDisponible.nombre} no está disponible por ahora.`);
  const tarifas = new Map(equipos.map((equipo) => [equipo.id, equipo.tarifa_dia]));
  const costos = calcularCostos(cuerpo.lineas.map((linea) => ({
    equipoId: linea.equipoId,
    cantidad: linea.cantidad,
    fechaInicio: linea.fechaInicio,
    fechaFin: linea.fechaFin,
    tarifaDia: tarifas.get(linea.equipoId),
  })), cliente.municipio);
  // HU-13b: fuera de zona no se puede cotizar.
  if (costos.fueraDeZona) throw errorHttp(400, costos.motivo, { errores: { municipio: costos.motivo } });
  if (origen !== 'Web') {
    for (const [indice, linea] of cuerpo.lineas.entries()) {
      const choque = buscarChoque(linea, await rangosOcupados(db, linea.equipoId, sinCotizacion));
      if (choque) throw errorHttp(409, mensajeChoque(choque), { linea: indice });
    }
  }
  if (!Number.isFinite(costos.total) || costos.total >= 10000000000) {
    throw errorHttp(400, 'El importe de la solicitud supera el máximo permitido.');
  }
  return { cliente, lineas: costos.lineas, costos };
}

// Guarda los datos del cliente y regresa su id. HU-09 la reutiliza al editar.
export async function guardarCliente(db, cliente) {
  const { rows } = await db.query(
    `INSERT INTO clientes (nombre, telefono, correo, empresa, municipio, direccion, codigo_postal, colonia)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [cliente.nombre, cliente.telefono, cliente.correo, cliente.empresa || null, cliente.municipio, cliente.direccion,
      cliente.codigoPostal, cliente.colonia],
  );
  return rows[0].id;
}

// Guarda las líneas ya calculadas (las de validarYCalcular). HU-09 la reutiliza al editar.
export async function insertarLineas(db, cotizacionId, lineas) {
  for (const linea of lineas) {
    await db.query(
      `INSERT INTO cotizacion_equipos (cotizacion_id, equipo_id, cantidad, fecha_inicio, fecha_fin, dias, tarifa_dia, importe)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [cotizacionId, linea.equipoId, linea.cantidad, linea.fechaInicio, linea.fechaFin, linea.dias, linea.tarifaDia, linea.importe],
    );
  }
}

// Corre fn(db) dentro de una transacción y la deshace si algo falla.
export async function enTransaccion(fn) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const resultado = await fn(db);
    await db.query('COMMIT');
    return resultado;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

// cuerpo: { cliente: {nombre, telefono, correo, empresa, municipio, direccion, codigoPostal, colonia}, notas,
//           lineas: [{ equipoId, cantidad, fechaInicio, fechaFin }] }
// origen: 'Web' | 'Panel'
// regresa: { id, folio, total }   ·   lanza errorHttp 400 con { errores? } si algo está mal
export async function crearCotizacion(cuerpo, origen) {
  if (!ORIGENES.includes(origen)) throw new Error(`Origen no válido: ${origen}`);
  revisarCuerpo(cuerpo);   // los errores de forma salen antes de abrir la conexión

  return enTransaccion(async (db) => {
    const { cliente, lineas, costos } = await validarYCalcular(db, cuerpo, { origen });
    const clienteId = await guardarCliente(db, cliente);
    const { rows: cotizaciones } = await db.query(
      `INSERT INTO cotizaciones (cliente_id, origen, estado, notas, subtotal, envio, iva, total)
       VALUES ($1, $2, 'Pendiente', $3, $4, $5, $6, $7) RETURNING id`,
      [clienteId, origen, cuerpo.notas?.trim() || null, costos.subtotal, costos.envio, costos.iva, costos.total],
    );
    const id = cotizaciones[0].id;
    const folio = `COT-${String(id).padStart(4, '0')}`;
    await db.query('UPDATE cotizaciones SET folio = $1 WHERE id = $2', [folio, id]);
    await insertarLineas(db, id, lineas);
    return { id, folio, total: costos.total };
  });
}

// HU-09 (Chris): editar una cotización Pendiente con el mismo cuerpo que /panel.
// Aplica las mismas validaciones que al crear (validarYCalcular) y conserva folio, origen y creada_en.
// regresa: { id, folio, total }   ·   404 si no existe · 409 si no está Pendiente o sus fechas chocan · 400 datos inválidos
export async function actualizarCotizacion(id, cuerpo) {
  revisarCuerpo(cuerpo);
  return enTransaccion(async (db) => {
    await vencerCotizaciones(db);   // A1: una que ya pasó sus 15 días no se edita
    const { rows: [actual] } = await db.query(
      'SELECT folio, cliente_id, estado FROM cotizaciones WHERE id = $1 FOR UPDATE', [id]);
    if (!actual) throw errorHttp(404, 'Cotización no encontrada');
    if (actual.estado !== 'Pendiente') throw errorHttp(409, 'Solo se editan cotizaciones Pendientes');

    const { cliente, lineas, costos } = await validarYCalcular(db, cuerpo, { origen: 'Panel', sinCotizacion: id });
    // Cada cotización tiene su propio registro de cliente: se actualiza en su lugar.
    await db.query(
      `UPDATE clientes SET nombre = $2, telefono = $3, correo = $4, empresa = $5, municipio = $6, direccion = $7,
              codigo_postal = $8, colonia = $9
        WHERE id = $1`,
      [actual.cliente_id, cliente.nombre, cliente.telefono, cliente.correo, cliente.empresa || null, cliente.municipio,
        cliente.direccion, cliente.codigoPostal, cliente.colonia],
    );
    await db.query(
      `UPDATE cotizaciones SET notas = $2, subtotal = $3, envio = $4, iva = $5, total = $6, actualizada_en = NOW()
        WHERE id = $1`,
      [id, cuerpo.notas?.trim() || null, costos.subtotal, costos.envio, costos.iva, costos.total],
    );
    await db.query('DELETE FROM cotizacion_equipos WHERE cotizacion_id = $1', [id]);
    await insertarLineas(db, id, lineas);
    return { id, folio: actual.folio, total: costos.total };
  });
}
