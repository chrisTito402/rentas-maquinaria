// Dueña: Katia · R3 (Review del Sprint 2): si la entrega es lejana o no está disponible,
// mostrar el teléfono para hablar con un administrador.
// Uso: <TelefonoContacto />  ->  «¿Lo necesitas ahí? Llama al 644 211 6428 para hablar con un administrador.»
//      <TelefonoContacto pregunta="¿No ves tu municipio?" />
import { TELEFONO_CONTACTO } from '@compartido/constantes.js';

const legible = TELEFONO_CONTACTO.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');

export default function TelefonoContacto({ pregunta = '¿Lo necesitas ahí?' }) {
  return (
    <> {pregunta} Llama al <a href={`tel:+52${TELEFONO_CONTACTO}`}>{legible}</a> para hablar con un administrador.</>
  );
}
