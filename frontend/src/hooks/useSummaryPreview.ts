import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import { previewSummary } from '../services/summaryService';
import type { SummaryCategories, SummaryMedicationChoice, SummaryPreview, SummarySelection } from '../types/summary';

/** Waits this long after the last change, so ticking several boxes asks the server once. */
export const PREVIEW_DELAY_MS = 250;

export const NO_CATEGORIES: SummaryCategories = {
  personal_data: false,
  current_medications: false,
  active_treatments: false,
  recent_treatments: false,
  dose_history: false,
};

interface PreviewResult {
  /** The selection the preview was asked for: a preview of another one is stale. */
  for: SummarySelection;
  attempt: number;
  preview: SummaryPreview | null;
  error: string | null;
}

export interface UseSummaryPreviewResult {
  selection: SummarySelection;
  setCategories: (categories: SummaryCategories) => void;
  setIncluded: (medicationId: number, included: boolean) => void;
  hasCategories: boolean;
  medications: SummaryMedicationChoice[];
  /** The preview of the current selection; null while it updates. Generating needs it. */
  preview: SummaryPreview | null;
  /**
   * What the preview panel shows: the current preview or, while it updates, the last
   * one, so the panel keeps its size instead of collapsing and moving the page.
   */
  shownPreview: SummaryPreview | null;
  /** `shownPreview` belongs to a previous selection and is being replaced. */
  isStale: boolean;
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * The selection of a summary (HU25) and the preview of exactly what it would include.
 * Without categories nothing is asked: the summary would be empty.
 */
export function useSummaryPreview(): UseSummaryPreviewResult {
  const [selection, setSelection] = useState<SummarySelection>({ categories: NO_CATEGORIES, excluded_medication_ids: [] });
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hasCategories = Object.values(selection.categories).some(Boolean);

  useEffect(() => {
    if (!hasCategories) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewSummary(selection)
        .then((preview) => {
          if (!cancelled) setResult({ for: selection, attempt, preview, error: null });
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setResult((previous) => ({
              for: selection,
              attempt,
              preview: previous?.preview ?? null,
              error: extractErrorMessage(error),
            }));
          }
        });
    }, PREVIEW_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selection, hasCategories, attempt]);

  const setCategories = useCallback((categories: SummaryCategories) => {
    setSelection((current) => ({ ...current, categories }));
  }, []);

  const setIncluded = useCallback((medicationId: number, included: boolean) => {
    setSelection((current) => {
      const others = current.excluded_medication_ids.filter((id) => id !== medicationId);
      return { ...current, excluded_medication_ids: included ? others : [...others, medicationId].sort((a, b) => a - b) };
    });
  }, []);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  const isCurrent = result !== null && result.for === selection && result.attempt === attempt;
  const isLoading = hasCategories && !isCurrent;
  const preview = isCurrent && result.error === null ? result.preview : null;
  const shownPreview = !hasCategories ? null : isLoading ? result?.preview ?? null : preview;
  return {
    selection,
    setCategories,
    setIncluded,
    hasCategories,
    medications: hasCategories ? result?.preview?.medications ?? [] : [],
    preview,
    shownPreview,
    isStale: isLoading && shownPreview !== null,
    isLoading,
    error: hasCategories && isCurrent ? result.error : null,
    retry,
  };
}
