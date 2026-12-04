// Dueña: Katia · Retro del Sprint 2: si la entrega queda lejos, ofrecer un teléfono para preguntar.
// Uso: <TelefonoContacto />  ->  «¿Lo necesitas ahí? Llámanos al 644 123 4567 y vemos si se puede.»
//      <TelefonoContacto pregunta="¿No ves tu municipio?" />
import { TELEFONO_CONTACTO } from '@compartido/constantes.js';

const legible = TELEFONO_CONTACTO.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');

export default function TelefonoContacto({ pregunta = '¿Lo necesitas ahí?' }) {
  return (
    <> {pregunta} Llámanos al <a href={`tel:+52${TELEFONO_CONTACTO}`}>{legible}</a> y vemos si se puede.</>
  );
}
