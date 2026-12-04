// Dueño: Chris · HU-09 Modificar cotización (KAN-14) (Sprint 3)
// PUT /api/cotizaciones/:id (mismo cuerpo que /panel) -> { id, folio, total } · 409 si no está Pendiente
// La ruta queda montada desde el PR de BASE; la lógica se agrega en la historia.
import { Router } from 'express';

const r = Router();

export default r;
