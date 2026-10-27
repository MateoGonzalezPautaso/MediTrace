import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Info, PenLine, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { searchCatalog } from '../../services/catalogService';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { CatalogMedication, CatalogPage } from '../../types/catalog';
import { formatEffectiveDate } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { CatalogResult } from './CatalogResult';

interface CatalogSearchProps {
  onSelect: (item: CatalogMedication) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  selectedIds?: readonly number[];
  disabled?: boolean;
  actionLabel?: string;
  successLabel?: string;
  presentation?: 'compact' | 'workspace';
  onManualCreate?: (query: string) => void;
}

/** Explicit search and native result buttons also work inside treatment forms. */
export function CatalogSearch({ onSelect, onBusyChange, selectedIds = [], disabled = false,
  actionLabel = 'Agregar a mis medicamentos', successLabel = 'Se agregó a tus medicamentos.',
  presentation = 'compact', onManualCreate }: CatalogSearchProps) {
  const workspace = presentation === 'workspace';
  const id = useId();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [selectionId, setSelectionId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failureCount, setFailureCount] = useState(0);
  const errorRef = useFocusOnFailure(failureCount);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const mounted = useRef(true);
  const selecting = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
      revision.current += 1;
    };
  }, []);

  useEffect(() => { if (page) resultsRef.current?.focus(); }, [page]);
  useEffect(() => {
    if (notice && selectionId === null && !disabled) inputRef.current?.focus();
  }, [notice, selectionId, disabled]);

  function changeQuery(value: string) {
    request.current?.abort();
    revision.current += 1;
    setQuery(value);
    setQueryError(null);
    setPage(null);
    setOffset(0);
    setError(null);
    setNotice(null);
    setIsLoading(false);
  }

  async function search(nextOffset = 0) {
    if (disabled || selecting.current) return;
    if (query.trim().length < 2) {
      setError(null);
      setQueryError('Escribí al menos 2 caracteres para buscar.');
      setRequiresConsent(false);
      inputRef.current?.focus();
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const current = ++revision.current;
    setIsLoading(true);
    setQueryError(null);
    setError(null);
    setNotice(null);
    setRequiresConsent(false);
    try {
      const result = await searchCatalog(query.trim(), nextOffset, controller.signal);
      if (current !== revision.current || !mounted.current) return;
      setPage(result);
      setSubmittedQuery(query.trim());
      setOffset(nextOffset);
    } catch (failure) {
      if (current !== revision.current || !mounted.current) return;
      setError(extractErrorMessage(failure));
      setFailureCount((count) => count + 1);
    } finally {
      if (current === revision.current && mounted.current) setIsLoading(false);
    }
  }

  async function select(item: CatalogMedication) {
    if (disabled || isLoading || selecting.current) return;
    selecting.current = true;
    setSelectionId(item.id);
    onBusyChange?.(true);
    setError(null);
    setNotice(null);
    setRequiresConsent(false);
    try {
      await onSelect(item);
      if (mounted.current) {
        setNotice(`${item.name}: ${successLabel}`);
        inputRef.current?.focus();
      }
    } catch (failure) {
      if (mounted.current) {
        setError(extractErrorMessage(failure));
        setRequiresConsent(isConsentRequiredError(failure));
        setFailureCount((count) => count + 1);
      }
    } finally {
      selecting.current = false;
      onBusyChange?.(false);
      if (mounted.current) setSelectionId(null);
    }
  }

  const busy = disabled || selectionId !== null;
  const queryDescription = `${id}-hint${queryError ? ` ${id}-query-error` : ''}`;
  const count = page ? page.items.length === 0
    ? page.total === 0 ? `No encontramos presentaciones para «${submittedQuery}».`
      : 'No hay más presentaciones en esta página. Volvé a buscar para actualizar los resultados.'
    : `Mostrando ${offset + 1} a ${offset + page.items.length} de ${page.total} presentaciones.` : '';

  return (
    <div className={`catalog-search${workspace ? ' catalog-workspace' : ''}`}>
      <div className="catalog-search-panel">
        {!workspace ? <p className="catalog-search-hint" id={`${id}-hint`}>Buscá por nombre comercial, composición, laboratorio o código de barras. Elegí la presentación que figura en tu envase.</p> : null}
        <div className="catalog-search-controls">
          <div className="catalog-query-field">
            <label htmlFor={`${id}-query`} className="catalog-search-label">{workspace ? 'Buscar un medicamento' : 'Buscar en el catálogo'}</label>
            <div className="catalog-input-wrap">
              {workspace ? <Search className="catalog-input-icon" size={20} aria-hidden="true" /> : null}
              <input ref={inputRef} id={`${id}-query`} type="search" value={query} maxLength={150}
                placeholder="Nombre, composición o laboratorio" disabled={busy} aria-describedby={queryDescription}
                aria-invalid={Boolean(queryError)} autoComplete="off" onChange={(event) => changeQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void search(); } }} className="catalog-search-input" />
              {workspace && query ? <button type="button" className="catalog-clear" aria-label="Limpiar búsqueda" disabled={busy}
                onClick={() => { changeQuery(''); inputRef.current?.focus(); }}><X size={18} aria-hidden="true" /></button> : null}
            </div>
          </div>
          <Button appearance="brand" type="button" className={workspace ? 'catalog-workspace-search-button min-h-[3.375rem] bg-focus hover:bg-brand' : undefined}
            disabled={busy || isLoading} onClick={() => void search()}>
            {!workspace ? <Search className="size-4 shrink-0" aria-hidden="true" /> : null}{isLoading ? 'Buscando…' : 'Buscar'}
          </Button>
        </div>
        {workspace ? <p id={`${id}-hint`} className="catalog-search-hint">Buscá por nombre, composición, laboratorio o código de barras.</p> : null}
        {queryError ? <p id={`${id}-query-error`} className="catalog-query-error" aria-live="polite">{queryError}</p> : null}
      </div>
      <div aria-live="polite" aria-atomic="true" className="catalog-search-status">
        {isLoading ? <p>Buscando presentaciones…</p> : null}
        {notice ? <p className="catalog-success"><CheckCircle2 className="size-5 shrink-0" aria-hidden="true" /><span>{notice}</span></p> : null}
      </div>
      <div aria-live="assertive" className="catalog-search-error">
        {error ? <Alert tone="error" title={error} focusRef={errorRef}>
          {requiresConsent ? <ConsentRequiredLink /> : null}
          {query.trim().length >= 2 && !requiresConsent && selectionId === null
            ? <p className="mt-2 text-sm">Podés volver a buscar o intentar agregar la presentación otra vez.</p> : null}
        </Alert> : null}
      </div>
      {page ? <>
        <div className="catalog-results-heading">
          {workspace ? <h2 className="text-xl font-semibold">Resultados para «{submittedQuery}»</h2> : null}
          <p ref={resultsRef} tabIndex={-1} className="catalog-results-count">{count}</p>
        </div>
        {page.items.length === 0 && !isLoading && !error ? <div className="catalog-empty" role="region" aria-label={page.total === 0 ? 'Sin coincidencias' : 'Página sin resultados'}>
          <p>{page.total === 0 ? 'Probá con otro nombre o cargá el medicamento manualmente copiando los datos del envase.' : 'Volvé a buscar para actualizar las presentaciones disponibles en el catálogo.'}</p>
          {page.total === 0 && onManualCreate ? <Button appearance="brand" type="button" disabled={busy}
            onClick={() => onManualCreate(submittedQuery)}><PenLine size={18} aria-hidden="true" />Cargar manualmente</Button> : null}
        </div> : null}
        {page.items.length > 0 ? <>
          {workspace ? <p className="catalog-results-guidance">Elegí la concentración y el envase que figuran en tu medicamento.</p> : null}
          <div className={workspace ? 'catalog-workspace-table' : undefined}>
            {workspace ? <div className="catalog-workspace-columns catalog-workspace-table-head" aria-hidden="true">
              <span>Medicamento y composición</span><span>Presentación</span><span>Laboratorio</span><span />
            </div> : null}
            <ul className="catalog-results" aria-label="Presentaciones del catálogo" aria-busy={isLoading}>
              {page.items.map((item) => <CatalogResult key={item.id} item={item} workspace={workspace} added={selectedIds.includes(item.id)}
                adding={selectionId === item.id} disabled={busy || isLoading} actionLabel={actionLabel} onSelect={() => void select(item)} />)}
            </ul>
          </div>
          {offset > 0 || page.next_offset !== null ? <div role="group" aria-label="Páginas del catálogo" className="catalog-pagination">
            <p className="catalog-page-number">Página {Math.floor(offset / 20) + 1}</p>
            <div>
              {offset > 0 ? <Button appearance="brand" type="button" variant="secondary" disabled={busy || isLoading}
                onClick={() => void search(Math.max(0, offset - 20))}><ChevronLeft className="size-4 shrink-0" aria-hidden="true" />Anteriores</Button> : null}
              {page.next_offset !== null ? <Button appearance="brand" type="button" variant="secondary" disabled={busy || isLoading}
                onClick={() => void search(page.next_offset ?? 0)}>Siguientes<ChevronRight className="size-4 shrink-0" aria-hidden="true" /></Button> : null}
            </div>
          </div> : null}
          {workspace ? <p className="catalog-list-hint"><Info size={16} aria-hidden="true" />Agregar a tu lista no crea un tratamiento.</p> : null}
        </> : null}
        {page.source ? <div className="catalog-source">
          <BookOpen className="size-4 shrink-0" aria-hidden="true" />
          <div><p>Fuente: <a className="underline" href={page.source.source_url} target="_blank" rel="noreferrer">Vademécum Nacional de Medicamentos</a>.
            {' '}{page.source.extracted_on ? `Extracción: ${formatEffectiveDate(page.source.extracted_on)}.` : 'Fecha de extracción no informada.'}</p>
            <p className="mt-1">La presencia en este catálogo no informa stock ni disponibilidad actual.</p></div>
        </div> : null}
      </> : workspace && !isLoading && !error ? <p className="catalog-initial">Buscá la presentación que figura en tu envase para agregarla a tu lista.</p> : null}
    </div>
  );
}
