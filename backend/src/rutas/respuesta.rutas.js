// Dueño: Katia · HU-08 Registrar respuesta del cliente (KAN-18) (Sprint 3)
// POST /api/cotizaciones/:id/respuesta { respuesta: Aceptada | No aceptada | Cambios } -> { folio, estado } · 409 si no está Aprobada
// La ruta queda montada desde el PR de BASE; la lógica se agrega en la historia.
import { Router } from 'express';

const r = Router();

export default r;
