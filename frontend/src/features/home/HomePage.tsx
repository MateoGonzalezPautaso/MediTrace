import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Clock3,
  FolderHeart,
  ListChecks,
  LockKeyhole,
  Pill,
  SlidersHorizontal,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import brandSheet from '../../assets/meditrace-brand.png';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { LoginPrivacyNotice } from '../auth/LoginPrivacyNotice';

const FEATURES = [
  {
    icon: Pill,
    title: 'Tus medicamentos',
    description: 'Reuní la información de tus medicamentos en un mismo lugar, sin depender de notas sueltas.',
  },
  {
    icon: FolderHeart,
    title: 'Tus tratamientos',
    description: 'Organizá lo que te indicó tu profesional y consultá los detalles cuando los necesites.',
  },
  {
    icon: Clock3,
    title: 'Tus horarios',
    description: 'Configurá los horarios de cada tratamiento siguiendo la indicación que recibiste.',
  },
];

const STEPS = [
  { title: 'Creá tu cuenta', description: 'Registrate y leé el aviso de privacidad antes de dar tu consentimiento.' },
  { title: 'Organizá tu tratamiento', description: 'Cargá tus medicamentos y la indicación de tu profesional de salud.' },
  { title: 'Consultá cuando necesites', description: 'Encontrá tus tratamientos y sus horarios dentro de tu cuenta.' },
];

const QUESTIONS = [
  {
    question: '¿MediTrace me indica qué medicamento tomar?',
    answer: 'No. MediTrace te ayuda a organizar tratamientos indicados por un profesional. No diagnostica, prescribe, sugiere dosis ni modifica tratamientos automáticamente.',
  },
  {
    question: '¿Qué necesito para empezar?',
    answer: 'Un correo electrónico y una contraseña para crear tu cuenta. Durante el registro podés leer qué datos se tratan y para qué, y decidir si das tu consentimiento.',
  },
  {
    question: '¿Dónde consulto mi consentimiento?',
    answer: 'Una vez que iniciás sesión, podés entrar a “Privacidad y consentimiento” para consultar el estado y el historial de tu consentimiento, o revocarlo.',
  },
];

function BrandMark() {
  return (
    <svg role="img" aria-label="MediTrace" viewBox="200 150 912 160" className="h-auto w-44 max-w-full mix-blend-multiply">
      <image href={brandSheet} width="1312" height="1199" />
    </svg>
  );
}

function TreatmentIllustration() {
  return (
    <figure className="landing-illustration">
      <div className="landing-orbit" aria-hidden="true" />
      <div className="landing-illustration-label">
        <span aria-hidden="true" /> UN POCO MÁS DE ORDEN, CADA DÍA
      </div>
      <div className="landing-treatment-card">
        <div className="flex items-center justify-between gap-4">
          <span className="landing-icon"><FolderHeart className="size-6" aria-hidden="true" /></span>
          <span className="rounded-full bg-canvas px-3 py-1 text-xs font-medium text-muted">Tu espacio personal</span>
        </div>
        <p className="mt-6 text-2xl font-semibold tracking-tight">Todo en su lugar.</p>
        <p className="mt-1 text-sm text-muted">La indicación de tu profesional, organizada.</p>
        <div className="landing-treatment-path">
          {[
            { icon: Pill, title: 'Medicamento', description: 'El que te indicaron' },
            { icon: Clock3, title: 'Horarios', description: 'Según tu indicación' },
            { icon: CalendarDays, title: 'Duración', description: 'La que definió tu profesional' },
          ].map(({ icon: Icon, title, description }) => (
            <div key={title} className="landing-treatment-row">
              <span className="landing-path-icon"><Icon className="size-5" aria-hidden="true" /></span>
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-sm text-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-ink/10 pt-4 text-xs text-muted">
          <ListChecks className="size-4 shrink-0" aria-hidden="true" /> Medicamentos, tratamientos y horarios
        </div>
      </div>
      <div className="landing-note">
        <span className="landing-note-icon">
          <SlidersHorizontal className="size-5" aria-hidden="true" />
        </span>
        <p>Una rutina propia.<br /><strong>Un lugar para organizarla.</strong></p>
      </div>
      <figcaption className="landing-illustration-caption">Vista ilustrativa. No contiene datos de una persona.</figcaption>
    </figure>
  );
}

export function HomePage() {
  const { status } = useAuth();
  const isAuthenticated = status === 'authenticated';
  const primaryDestination = isAuthenticated ? '/tratamientos' : '/registro';
  const primaryLabel = isAuthenticated ? 'Ir a mis tratamientos' : 'Crear cuenta';
  const secondaryLabel = isAuthenticated ? 'Mi cuenta' : 'Iniciar sesión';

  return (
    <div className="landing-shell">
      <header className="landing-header landing-container">
        <Link to="/" aria-label="MediTrace, inicio" className="landing-brand-link">
          <BrandMark />
        </Link>
        <nav aria-label="Navegación principal" className="landing-navigation">
          <a href="#como-funciona" className="landing-text-link landing-section-link">Cómo funciona</a>
          <a href="#privacidad" className="landing-text-link landing-section-link">Privacidad</a>
          <Link to="/login" className="landing-text-link">{secondaryLabel}</Link>
          <Button appearance="brand" asChild className="hidden rounded-full px-5 py-2 text-sm md:inline-flex">
            <Link to={primaryDestination}>{primaryLabel}<ArrowRight className="size-4" aria-hidden="true" /></Link>
          </Button>
        </nav>
      </header>

      <main id="contenido-principal" tabIndex={-1} className="focus:outline-none">
        <section aria-labelledby="landing-title" className="landing-hero landing-container">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow"><span aria-hidden="true" /> TU TRATAMIENTO, TU DÍA A DÍA</p>
            <h1 id="landing-title" className="landing-title">
              Más claridad.<br />Más orden.<br /><span>Más tranquilidad.</span>
            </h1>
            <p className="landing-intro">
              Tu medicación es parte de tu día.<br className="hidden sm:block" /> Organizarla puede ser más simple.
            </p>
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted">
              Reuní tus medicamentos, tratamientos y horarios en un solo lugar,
              siguiendo siempre la indicación de tu profesional.
            </p>
            <div className="landing-hero-actions">
              <Button appearance="brand" asChild className="rounded-full px-7">
                <Link to={primaryDestination}>
                  {primaryLabel}<ArrowRight className="size-5" aria-hidden="true" />
                </Link>
              </Button>
              <Link to="/login" className="landing-text-link">
                {isAuthenticated ? 'Ver mi cuenta' : 'Ya tengo cuenta'}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-5 flex items-start gap-2 text-sm text-muted">
              <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Un espacio personal, con consentimiento informado.
            </p>
          </div>
          <TreatmentIllustration />
        </section>

        <div className="landing-container">
          <a href="#tu-espacio" className="landing-explore landing-text-link">
            Conocé tu espacio<ArrowDown className="size-4" aria-hidden="true" />
          </a>
        </div>

        <section id="tu-espacio" aria-labelledby="features-title" className="landing-features landing-container">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">LO IMPORTANTE, A MANO</p>
            <h2 id="features-title">Menos notas sueltas.<br />Más información en un lugar.</h2>
          </div>
          <div className="landing-feature-grid">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <article key={title} className="landing-feature">
                <span className="landing-icon">
                  <Icon className="size-6" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <h3 className="mt-6 text-xl font-semibold tracking-tight">{title}</h3>
                <p className="mt-3 text-base leading-relaxed text-muted">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="como-funciona" aria-labelledby="steps-title" className="landing-steps">
          <div className="landing-container">
            <div className="landing-section-heading">
              <p className="landing-eyebrow">UN COMIENZO SIMPLE</p>
              <h2 id="steps-title">De tu indicación a tu día a día.</h2>
              <p className="mt-4 text-muted">
                Vos cargás la información. MediTrace te ayuda a mantenerla organizada.
              </p>
            </div>
            <ol className="landing-step-grid">
              {STEPS.map(({ title, description }, index) => (
                <li key={title}>
                  <span className="landing-step-number" aria-hidden="true">0{index + 1}</span>
                  <h3 className="mt-5 text-xl font-semibold">{title}</h3>
                  <p className="mt-3 text-muted">{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="privacidad" aria-labelledby="privacy-title" className="landing-privacy landing-container">
          <div className="landing-privacy-panel">
            <div>
              <span className="landing-privacy-icon">
                <LockKeyhole className="size-7" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <p className="landing-eyebrow mt-6 text-accent">INFORMACIÓN SENSIBLE, DECISIONES CLARAS</p>
              <h2 id="privacy-title">Tu información merece<br />un espacio cuidado.</h2>
            </div>
            <div className="landing-privacy-copy">
              <p>
                Antes de crear tu cuenta, podés conocer qué datos se tratan y para qué.
                Dar tu consentimiento es una decisión explícita.
              </p>
              <p className="mt-4">
                Desde tu cuenta podés consultar su estado y su historial, y revocarlo cuando lo decidas.
              </p>
              <div className="mt-6"><LoginPrivacyNotice /></div>
              {isAuthenticated ? (
                <Link to="/privacidad" className="landing-text-link mt-4 text-on-brand">
                  Administrar mi consentimiento<ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        <section aria-labelledby="questions-title" className="landing-questions landing-container">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">ANTES DE EMPEZAR</p>
            <h2 id="questions-title">Algunas respuestas útiles.</h2>
          </div>
          <div className="landing-question-list">
            {QUESTIONS.map(({ question, answer }) => (
              <details key={question} className="landing-question">
                <summary>{question}<ChevronDown className="size-5 shrink-0" aria-hidden="true" /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="start-title" className="landing-start landing-container">
          <p className="landing-eyebrow">TU PRÓXIMO PASO</p>
          <h2 id="start-title">Un lugar para empezar<br />a organizarte.</h2>
          <p className="mt-5 text-muted">Tu tratamiento, con la información que necesitás a mano.</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
            <Button appearance="brand" asChild className="rounded-full px-7">
              <Link to={primaryDestination}>
                {primaryLabel}<ArrowRight className="size-5" aria-hidden="true" />
              </Link>
            </Button>
            <Link to="/login" className="landing-text-link">{secondaryLabel}</Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <Link to="/" aria-label="MediTrace, inicio" className="landing-brand-link"><BrandMark /></Link>
            <a href="#privacidad" className="landing-text-link">
              Aviso de privacidad<ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">
            MediTrace organiza tratamientos indicados por profesionales. No diagnostica,
            prescribe ni sugiere dosis, no modifica tratamientos automáticamente ni
            atribuye síntomas a medicamentos. No reemplaza consultas ni urgencias.
          </p>
          <p className="mt-6 text-xs text-muted">MediTrace · Tu tratamiento, un día a la vez.</p>
        </div>
      </footer>
    </div>
  );
}
