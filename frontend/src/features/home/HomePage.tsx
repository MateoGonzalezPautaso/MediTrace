import { useEffect, useRef } from 'react';

export function HomePage() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = 'Inicio | MediTrace';
    headingRef.current?.focus();
  }, []);

  return (
    <main id="contenido-principal" className="flex min-h-dvh items-center justify-center bg-canvas px-6 text-ink">
      <h1 ref={headingRef} tabIndex={-1} className="text-center text-2xl font-semibold focus:outline-none">Bienvenido a MediTrace.</h1>
    </main>
  );
}
