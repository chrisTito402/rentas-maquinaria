// BASE · No se toca. Si necesitas un cambio, pídelo en el grupo.
// Constantes del negocio que usan el backend y el frontend.

export const IVA = 0.16;                 // 16 % sobre la renta y el envío
export const MAX_CANTIDAD = 20;          // unidades por equipo
export const MAX_NOTAS = 500;            // caracteres en las notas
// R2 (Review del Sprint 2): solo los 11 municipios del sur de Sonora que se atienden.
export const MUNICIPIOS = [
  'Cajeme', 'Navojoa', 'Guaymas', 'Empalme', 'Bácum', 'San Ignacio Río Muerto',
  'Etchojoa', 'Huatabampo', 'Álamos', 'Benito Juárez', 'Quiriego',
];

// "Rechazada" la decide el personal comercial; "No aceptada" la decide el cliente.
// "Vencida" la pone el sistema a los 15 días (A1, compartido/vigencia.js).
export const ESTADOS = ['Pendiente', 'Aprobada', 'Rechazada', 'Aceptada', 'No aceptada', 'Vencida'];
export const ORIGENES = ['Web', 'Panel'];
// Una cotización Aprobada o Aceptada aparta los equipos en sus fechas (HU-02a).
export const ESTADOS_QUE_APARTAN = ['Aprobada', 'Aceptada'];

// HU-13b · Envío por unidad según la distancia del municipio al patio en Cd. Obregón.
// Montos de prueba: se cambian aquí cuando la empresa confirme los oficiales.
export const ZONAS_ENVIO = [
  { zona: 1, hastaKm: 30, tarifa: 500 },
  { zona: 2, hastaKm: 80, tarifa: 1200 },
  { zona: 3, hastaKm: 150, tarifa: 2000 },
];
// R3 (Review del Sprint 2): teléfono para hablar con un administrador si la entrega es lejana o no está disponible.
export const TELEFONO_CONTACTO = '6442116428';
// Km aproximados al patio. Navojoa (zona 2) lo fijó la retrospectiva del Sprint 1; los demás los confirma el PO.
// R2: Álamos va en zona 3; Benito Juárez y Quiriego en zona 2.
export const KM_MUNICIPIO = {
  'Cajeme': 0,
  'Bácum': 20,
  'San Ignacio Río Muerto': 45,
  'Navojoa': 67,
  'Etchojoa': 90,
  'Huatabampo': 100,
  'Empalme': 125,
  'Guaymas': 130,
  'Benito Juárez': 45,
  'Quiriego': 75,
  'Álamos': 120,
};
