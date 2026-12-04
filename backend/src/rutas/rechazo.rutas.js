// Dueño: Dayanna · HU-15b Rechazar con motivo (KAN-56) (Sprint 3)
// POST /api/cotizaciones/:id/rechazar { motivo } -> { folio, estado } · 400 sin motivo · 409 si no está Pendiente
// La ruta queda montada desde el PR de BASE; la lógica se agrega en la historia.
import { Router } from 'express';

const r = Router();

export default r;
