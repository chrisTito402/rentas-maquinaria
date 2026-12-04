import { errorHttp } from './errores.js';

const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;

export function validarDatosContrato(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw errorHttp(400, 'Completa los datos de quien firmará el contrato.');
  }
  const campos = [
    ['nombreFiscal', 150, 'nombre o razón social'],
    ['rfc', 13, 'RFC'],
    ['domicilio', 250, 'domicilio para el contrato'],
    ['firmante', 150, 'nombre de quien firma'],
  ];
  const limpios = {};
  for (const [campo, maximo, etiqueta] of campos) {
    const valor = datos[campo];
    if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > maximo) {
      throw errorHttp(400, `Revisa ${etiqueta}: es obligatorio y admite hasta ${maximo} caracteres.`);
    }
    limpios[campo] = valor.trim().replace(/\s+/g, ' ');
  }
  limpios.rfc = limpios.rfc.toUpperCase();
  if (!RFC.test(limpios.rfc)) throw errorHttp(400, 'Revisa el RFC: debe tener 12 o 13 caracteres con formato válido.');
  return limpios;
}

export function datosArrendadora() {
  const origen = {
    nombreFiscal: process.env.CONTRATO_ARRENDADORA_NOMBRE,
    rfc: process.env.CONTRATO_ARRENDADORA_RFC,
    domicilio: process.env.CONTRATO_ARRENDADORA_DOMICILIO,
    firmante: process.env.CONTRATO_ARRENDADORA_FIRMANTE,
  };
  try {
    return validarDatosContrato(origen);
  } catch {
    return null;
  }
}
