import { ArrowRight, FileCheck2, Info, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useGeneratedSummaries } from '../../hooks/useGeneratedSummaries';
import { useSummaryPreview } from '../../hooks/useSummaryPreview';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import { generateSummary } from '../../services/summaryService';
import type {
  GeneratedSummary,
  SummaryCategories,
  SummaryMedicationChoice,
  SummaryPreview,
} from '../../types/summary';
import { formatTimestamp } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { CATEGORIES, categoryNames, chosenCategories, chosenSummary } from './categories';
import { SummarySections } from './SummarySections';

/**
 * «Preparar un resumen» (HU25–HU26): the person chooses what a summary includes, sees
 * exactly that, and generates an immutable version. Nothing is shared from this page.
 */
export function SummaryPage() {
  const { selection, setCategories, setIncluded, hasCategories, medications, preview, shownPreview, isStale, isLoading, error, retry } = useSummaryPreview();
  const { summaries, isLoading: isLoadingSummaries, loadError: summariesError, reload: reloadSummaries, prepend } = useGeneratedSummaries();
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [generateFailureCount, setGenerateFailureCount] = useState(0);
  const [generated, setGenerated] = useState<GeneratedSummary | null>(null);
  const generateErrorRef = useFocusOnFailure(generateFailureCount);
  const generatedRef = useRef<HTMLDivElement>(null);
  const summariesErrorRef = useRef<HTMLDivElement>(null);
  const chosen = chosenSummary(selection.categories);
  const canGenerate = hasCategories && !isLoading && error === null && preview !== null && !preview.is_empty && !isGenerating;

  useEffect(() => {
    if (generated !== null) generatedRef.current?.focus();
  }, [generated]);

  useEffect(() => {
    if (summariesError !== null) summariesErrorRef.current?.focus();
  }, [summariesError]);

  async function handleGenerate(): Promise<void> {
    if (!canGenerate) return;
    setIsGenerating(true);
    setGenerateError(null);
    setRequiresConsent(false);
    setGenerated(null);
    try {
      const summary = await generateSummary(selection);
      setGenerated(summary);
      prepend({
        id: summary.id,
        version: summary.version,
        generated_at: summary.generated_at,
        categories: chosenCategories(summary.selection.categories),
      });
    } catch (failure) {
      setGenerateError(extractErrorMessage(failure));
      setRequiresConsent(isConsentRequiredError(failure));
      setGenerateFailureCount((current) => current + 1);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content summary-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Preparar un resumen</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Elegí qué información de tus medicamentos y tratamientos querés incluir. Ves exactamente qué tendría el resumen
            antes de generarlo. Cada versión que generes queda guardada tal como está en ese momento.
          </p>
        </div>
      </div>

      <div className="summary-columns">
        <section aria-labelledby="resumen-elegir" className="summary-panel summary-choose">
          <h2 id="resumen-elegir" className="text-xl font-semibold">Qué incluir</h2>
          <CategoriesFields value={selection.categories} onChange={setCategories} />
          {hasCategories && medications.length > 0 ? (
            <MedicationsFields medications={medications} excluded={selection.excluded_medication_ids} onChange={setIncluded} />
          ) : null}
        </section>

        <section aria-labelledby="resumen-vista-previa" aria-busy={isLoading} className="summary-panel summary-preview">
          <div className="summary-preview-heading">
            <h2 id="resumen-vista-previa" className="text-xl font-semibold">Vista previa</h2>
            {/* Always in the layout, so showing it never moves the title or the content. */}
            <p className="summary-preview-status" aria-hidden="true">
              <LoaderCircle className="summary-preview-spinner size-4 shrink-0" />
              Actualizando
            </p>
          </div>
          <p className="mt-1 text-sm text-muted">Esto es todo lo que incluiría el resumen, tal como está hoy.</p>
          <div className="mt-5">
            {!hasCategories ? (
              <div className="summary-empty">
                <p className="font-semibold">Todavía no elegiste nada</p>
                <p className="mt-1 text-muted">Solo se incluye lo que marcás. Sin ninguna categoría, el resumen no tendría información.</p>
              </div>
            ) : error !== null ? (
              <div className="flex flex-col items-start gap-4">
                <Alert tone="error" title="No pudimos armar la vista previa"><p>{error}</p></Alert>
                <Button appearance="brand" variant="secondary" onClick={retry}>
                  <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                  Reintentar
                </Button>
              </div>
            ) : shownPreview !== null ? (
              // While it updates, the previous preview stays in place, dimmed and hidden from
              // assistive technology, so the page keeps its size instead of jumping.
              <div className="summary-preview-body" data-stale={isStale} inert={isStale}>
                <PreviewContent preview={shownPreview} />
              </div>
            ) : (
              <p className="text-muted">Cargando la vista previa…</p>
            )}
          </div>

          <div className="summary-generate">
            <Button
              appearance="brand"
              disabled={!canGenerate}
              aria-describedby="resumen-generar-ayuda"
              onClick={() => void handleGenerate()}
            >
              <FileCheck2 className="size-5 shrink-0" aria-hidden="true" />
              {isGenerating ? 'Generando…' : 'Generar resumen'}
            </Button>
            <p id="resumen-generar-ayuda" className="summary-generate-help">
              {generateHelp({ hasCategories, isLoading, error, preview })}
            </p>
          </div>

          {generateError !== null ? (
            <div className="summary-generate-feedback">
              <Alert tone="error" title="No pudimos generar el resumen" focusRef={generateErrorRef}>
                <p>{generateError}</p>
                {requiresConsent ? <ConsentRequiredLink /> : null}
              </Alert>
            </div>
          ) : null}

          {generated !== null ? (
            <div className="summary-generate-feedback" role="status" aria-atomic="true">
              <Alert tone="success" title={`Versión ${generated.version} creada`} focusRef={generatedRef}>
                <p>
                  Guardamos una copia de este resumen el {formatTimestamp(generated.generated_at)}. No cambia aunque después
                  edites tus medicamentos o tratamientos.
                </p>
                <Link to={`/resumenes/${generated.id}`} className="summary-version-link">
                  Ver y compartir la versión {generated.version}
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </Alert>
            </div>
          ) : null}

          <p className="summary-not-shared">
            <Info className="size-5 shrink-0" aria-hidden="true" />
            <span>Generar no modifica tus tratamientos, medicamentos ni historial. Nada se comparte desde esta pantalla.</span>
          </p>
        </section>

        <section aria-labelledby="resumen-versiones" className="summary-panel summary-versions">
          <h2 id="resumen-versiones" className="text-xl font-semibold">Versiones generadas</h2>
          <p className="mt-1 text-sm text-muted">
            Cada versión quedó guardada tal como estaba en ese momento. Se conserva hasta que elimines tu cuenta.
          </p>

          <div className="mt-5">
            {isLoadingSummaries ? (
              <p role="status" className="text-muted">Cargando versiones…</p>
            ) : summariesError !== null ? (
              <div className="flex flex-col items-start gap-4">
                <Alert tone="error" title="No pudimos cargar las versiones" focusRef={summariesErrorRef}>
                  <p>{summariesError}</p>
                </Alert>
                <Button appearance="brand" variant="secondary" onClick={reloadSummaries}>
                  <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                  Reintentar
                </Button>
              </div>
            ) : summaries.length === 0 ? (
              <div className="summary-empty">
                <p className="font-semibold">Todavía no generaste ningún resumen</p>
                <p className="mt-1 text-muted">Cuando generes uno, va a aparecer acá para consultarlo cuando quieras.</p>
              </div>
            ) : (
              <ul className="summary-version-list" role="list">
                {summaries.map((summary) => (
                  <li key={summary.id} className="summary-version">
                    <div className="summary-version-text">
                      <p className="font-semibold">
                      Versión {summary.version}
                      {summary.id === generated?.id ? <span className="summary-new-tag">Nueva</span> : null}
                    </p>
                      <p className="text-sm text-muted">{formatTimestamp(summary.generated_at)}</p>
                      <p className="mt-1 text-sm break-words">{categoryNames(summary.categories)}</p>
                    </div>
                    <Link
                      to={`/resumenes/${summary.id}`}
                      className="summary-version-link"
                      aria-label={`Ver resumen de la versión ${summary.version}`}
                    >
                      Ver resumen
                      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <div role="status" aria-atomic="true" className="sr-only">
        {isGenerating ? 'Generando el resumen…' : isLoading ? 'Actualizando la vista previa…' : hasCategories && error === null && preview !== null
          ? preview.is_empty
            ? 'Vista previa actualizada: con lo que elegiste, el resumen no tendría información.'
            : `Vista previa actualizada: incluye ${chosen ?? ''}.`
          : ''}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Ante cualquier duda, consultá a un profesional de salud.</p>
      </footer>
    </main>
  );
}

function generateHelp({ hasCategories, isLoading, error, preview }: {
  hasCategories: boolean;
  isLoading: boolean;
  error: string | null;
  preview: SummaryPreview | null;
}): string {
  if (!hasCategories) return 'Marcá al menos una categoría para generar.';
  if (isLoading) return 'Esperá a que se actualice la vista previa para generar.';
  if (error !== null) return 'Resolvé el error de la vista previa para generar.';
  if (preview === null) return 'Cargando la vista previa…';
  if (preview.is_empty) return 'Con esta selección el resumen no tendría información. Agregá algo para generar.';
  return 'Se guarda una versión nueva con lo que ves arriba. No cambia aunque después edites tus datos.';
}

function CategoriesFields({ value, onChange }: { value: SummaryCategories; onChange: (next: SummaryCategories) => void }) {
  return (
    <fieldset className="summary-fieldset mt-4" aria-describedby="resumen-categorias-ayuda">
      <legend className="font-semibold">Categorías</legend>
      <p id="resumen-categorias-ayuda" className="mt-1 text-sm text-muted">Ninguna viene marcada: el resumen tiene solo lo que elijas.</p>
      <div className="mt-3 flex flex-col gap-3">
        {CATEGORIES.map(({ key, label, description }) => {
          const id = `resumen-categoria-${key}`;
          return (
            <label key={key} htmlFor={id} className="summary-option">
              <input
                id={id}
                name={key}
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-focus"
                checked={value[key]}
                aria-describedby={`${id}-ayuda`}
                onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
              />
              <span>
                <span className="font-semibold">{label}</span>
                <span id={`${id}-ayuda`} className="mt-1 block text-sm text-muted">{description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function MedicationsFields({ medications, excluded, onChange }: {
  medications: SummaryMedicationChoice[];
  excluded: number[];
  onChange: (medicationId: number, included: boolean) => void;
}) {
  return (
    <fieldset className="summary-fieldset summary-medications" aria-describedby="resumen-medicamentos-ayuda">
      <legend className="font-semibold">Medicamentos que incluye</legend>
      <p id="resumen-medicamentos-ayuda" className="mt-1 text-sm text-muted">
        Destildá los que no quieras compartir. Se quitan también sus tratamientos y su registro de tomas.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {medications.map((medication) => {
          const id = `resumen-medicamento-${medication.id}`;
          return (
            <label key={medication.id} htmlFor={id} className="summary-option">
              <input
                id={id}
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-focus"
                checked={!excluded.includes(medication.id)}
                onChange={(event) => onChange(medication.id, event.target.checked)}
              />
              <span className="min-w-0">
                <span className="font-semibold break-words">{medication.name}</span>
                <span className="block text-sm text-muted break-words">{medication.presentation}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function PreviewContent({ preview }: { preview: SummaryPreview }) {
  return (
    <div className="summary-sections">
      {preview.is_empty ? (
        <Alert tone="info" title="Con lo que elegiste, el resumen no tendría información">
          <p>Marcá otra categoría o volvé a incluir algún medicamento.</p>
        </Alert>
      ) : null}
      <SummarySections content={preview} />
    </div>
  );
}
