import { Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { searchCatalog } from '../../services/catalogService';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { CatalogMedication, CatalogPage } from '../../types/catalog';
import { formatEffectiveDate } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface CatalogSearchProps {
  onSelect: (item: CatalogMedication) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  selectedIds?: readonly number[];
  disabled?: boolean;
  actionLabel?: string;
  successLabel?: string;
}

/** Explicit search and native result buttons also work inside treatment forms. */
export function CatalogSearch({ onSelect, onBusyChange, selectedIds = [], disabled = false,
  actionLabel = 'Agregar a mis medicamentos', successLabel = 'Se agregó a tus medicamentos.' }: CatalogSearchProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    setPage(null);
    setOffset(0);
    setError(null);
    setNotice(null);
    setIsLoading(false);
  }

  async function search(nextOffset = 0) {
    if (disabled || selecting.current) return;
    if (query.trim().length < 2) {
      setError('Escribí al menos 2 caracteres para buscar.');
      setRequiresConsent(false);
      inputRef.current?.focus();
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const current = ++revision.current;
    setIsLoading(true);
    setError(null);
    setPage(null);
    setNotice(null);
    setRequiresConsent(false);
    try {
      const result = await searchCatalog(query.trim(), nextOffset, controller.signal);
      if (current !== revision.current || !mounted.current) return;
      setPage(result);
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
    if (disabled || selecting.current) return;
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
  return (
    <div className="catalog-search">
      <p className="text-sm text-muted" id={`${id}-hint`}>
        Buscá por nombre comercial, composición, laboratorio o código de barras.
        Elegí la presentación que figura en tu envase.
      </p>
      <div className="catalog-search-controls">
        <label htmlFor={`${id}-query`} className="flex min-w-0 flex-1 flex-col gap-2 font-semibold">
          Buscar en el catálogo
          <input ref={inputRef} id={`${id}-query`} type="search" value={query} maxLength={150}
            disabled={busy} aria-describedby={`${id}-hint`} autoComplete="off"
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); void search(); }
            }} className="min-h-12 min-w-0 rounded-md border border-control-border bg-surface px-3 py-2 font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
        </label>
        <Button appearance="brand" type="button" disabled={busy || isLoading} onClick={() => void search()}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          {isLoading ? 'Buscando…' : 'Buscar'}
        </Button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {isLoading ? <p className="mt-3 text-sm">Buscando presentaciones…</p> : null}
        {notice ? <p className="mt-3 font-medium">{notice}</p> : null}
        {page ? <p ref={resultsRef} tabIndex={-1} className="mt-3 text-sm focus-visible:outline-2 focus-visible:outline-focus">{page.total === 0
          ? 'No encontramos presentaciones. Probá con otro nombre o cargá el medicamento manualmente.'
          : `Mostrando ${offset + 1} a ${offset + page.items.length} de ${page.total} presentaciones.`}</p> : null}
      </div>
      <div aria-live="assertive">
        {error ? <Alert tone="error" title={error} focusRef={errorRef}>
          {requiresConsent ? <ConsentRequiredLink /> : null}
          {query.trim().length >= 2 && !requiresConsent && selectionId === null
            ? <p className="mt-2 text-sm">Podés volver a buscar o intentar agregar la presentación otra vez.</p> : null}
        </Alert> : null}
      </div>
      {page?.source ? <p className="mt-3 text-sm text-muted">
        Fuente: <a className="underline" href={page.source.source_url} target="_blank" rel="noreferrer">Vademécum Nacional de Medicamentos</a>.
        {' '}{page.source.extracted_on ? `Extracción: ${formatEffectiveDate(page.source.extracted_on)}.` : 'Fecha de extracción no informada.'}
        {' '}La presencia en este catálogo no informa stock ni disponibilidad actual.
      </p> : null}
      {page && page.items.length > 0 ? <>
        <ul className="mt-4 flex flex-col gap-3" aria-label="Presentaciones del catálogo">
          {page.items.map((item) => <li key={item.id} className="catalog-result">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.name}</p>
              <p className="mt-1">{item.composition}</p>
              {item.composition_is_truncated ? <p className="mt-1 text-sm font-medium">Composición incompleta en la fuente importada. Verificá el envase.</p> : null}
              <p className="mt-1 text-sm text-muted">{item.pharmaceutical_form} · {item.presentation}</p>
              <p className="mt-1 text-sm text-muted">{item.laboratory}</p>
              {item.barcode ? <p className="mt-1 text-sm text-muted">Código de barras: {item.barcode}</p> : null}
            </div>
            <Button appearance="brand" type="button" variant="secondary"
              disabled={busy || selectedIds.includes(item.id)}
              aria-label={`${actionLabel}: ${item.name}, ${item.composition}, ${item.presentation}, ${item.laboratory}${item.barcode ? `, ${item.barcode}` : ''}`}
              onClick={() => void select(item)}>
              {selectionId === item.id ? 'Agregando…' : selectedIds.includes(item.id) ? 'Ya agregado' : actionLabel}
            </Button>
          </li>)}
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          {offset > 0 ? <Button appearance="brand" type="button" variant="secondary" disabled={busy || isLoading}
            onClick={() => void search(Math.max(0, offset - 20))}>Anteriores</Button> : null}
          {page.next_offset !== null ? <Button appearance="brand" type="button" variant="secondary" disabled={busy || isLoading}
            onClick={() => void search(page.next_offset ?? 0)}>Siguientes</Button> : null}
        </div>
      </> : null}
    </div>
  );
}
