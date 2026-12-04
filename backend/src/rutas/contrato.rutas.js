// Dueña: Katia · HU-11 Generar contrato de renta (Sprint 3)
// GET /api/cotizaciones/:id/contrato -> PDF del contrato (CTR-xxxx)
// 403 si no es personal comercial · 400 id inválido · 404 no existe · 409 si no está Aceptada
import { Router } from 'express';
import { generarContrato, folioContrato } from '../contrato.js';
import { leerParaPdf, enviarPdf } from './pdf.rutas.js';

const r = Router();

r.get('/:id/contrato', async (req, res) => {
  const cotizacion = await leerParaPdf(req, ['Aceptada'],
    'Solo se genera el contrato de cotizaciones que el cliente aceptó.');
  enviarPdf(res, folioContrato(cotizacion.folio), await generarContrato(cotizacion));
});

export default r;
