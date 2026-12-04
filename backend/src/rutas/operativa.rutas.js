// Dueño: Katia · HU-12 Enviar rentas aceptadas a operativa (KAN-20) (Sprint 3)
// POST /api/cotizaciones/:id/operativa -> { folio, enviadaEn } · 409 si no está Aceptada o ya se envió
// La ruta queda montada desde el PR de BASE; la lógica se agrega en la historia.
import { Router } from 'express';

const r = Router();

export default r;
