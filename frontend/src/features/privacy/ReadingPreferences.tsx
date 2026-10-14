import { useState } from 'react';
import type { FormEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { isTextSize, readReadingPreferences, saveReadingPreferences } from '../../utils/readingPreferences';

export function ReadingPreferences() {
  const [preferences, setPreferences] = useState(readReadingPreferences);
  const [feedback, setFeedback] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = saveReadingPreferences(preferences);
    setFeedback(saved
      ? 'Preferencias aplicadas y guardadas en este navegador.'
      : 'Preferencias aplicadas para esta visita. El navegador no permitió guardarlas.');
  }

  return (
    <section className="privacy-card" aria-labelledby="reading-title">
      <h2 id="reading-title" className="privacy-card-title">Lectura y accesibilidad</h2>
      <p className="mt-3 text-sm text-muted">Estos ajustes se aplican a todas las pantallas de MediTrace en este navegador. No se guardan en tu cuenta.</p>
      <form className="mt-5 flex flex-col gap-5" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="reading-size" className="block font-semibold">Tamaño de texto</label>
          <select id="reading-size" className="privacy-select mt-2" value={preferences.textSize} aria-describedby="reading-size-hint"
            onChange={(event) => {
              const textSize = event.target.value;
              if (isTextSize(textSize)) setPreferences({ ...preferences, textSize });
              setFeedback('');
            }}>
            <option value="100">100%</option>
            <option value="150">150%</option>
            <option value="200">200%</option>
          </select>
          <p id="reading-size-hint" className="mt-2 text-sm text-muted">100% es el tamaño habitual de tu navegador.</p>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3" htmlFor="reading-contrast">
          <input id="reading-contrast" type="checkbox" className="size-6 shrink-0 accent-focus" checked={preferences.highContrast}
            onChange={(event) => {
              setPreferences({ ...preferences, highContrast: event.target.checked });
              setFeedback('');
            }} />
          <span className="font-semibold">Contraste reforzado</span>
        </label>
        <p className="text-sm text-muted">Los estados incluyen texto e íconos; no dependen solo del color.</p>
        <div><Button type="submit" appearance="brand" variant="secondary">Guardar preferencias</Button></div>
        <p role="status" className="text-sm font-semibold text-focus">{feedback}</p>
      </form>
      <div className="privacy-info mt-5">
        <h3 className="font-semibold">Navegación con teclado</h3>
        <p className="mt-1 text-sm">Usá Tab para recorrer los controles y Enter o Espacio para activarlos. El contorno indica dónde está el foco.</p>
      </div>
    </section>
  );
}
