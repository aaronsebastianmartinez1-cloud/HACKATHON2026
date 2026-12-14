/** Dictado por voz (FS10) con la API del navegador, si existe. */
import { toast } from '../core/dom.js';

const Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;

export const vozDisponible = () => Boolean(Reconocimiento);

export function dictar(input, { alTerminar } = {}) {
  if (!Reconocimiento) return;
  const r = new Reconocimiento();
  r.lang = 'es-PE';
  r.interimResults = true;
  r.maxAlternatives = 1;
  input.classList.add('escuchando');
  input.placeholder = 'Escuchando…';
  r.onresult = (e) => { input.value = [...e.results].map((x) => x[0].transcript).join(''); };
  r.onerror = () => toast('No se pudo usar el micrófono.', { icono: 'mic' });
  r.onend = () => {
    input.classList.remove('escuchando');
    input.placeholder = input.dataset.placeholder || '';
    if (input.value.trim() && alTerminar) alTerminar(input.value.trim());
  };
  input.dataset.placeholder ||= input.getAttribute('placeholder') || '';
  r.start();
}
