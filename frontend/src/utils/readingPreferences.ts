export type TextSize = '100' | '150' | '200';

export interface ReadingPreferences {
  textSize: TextSize;
  highContrast: boolean;
}

export const READING_STORAGE_KEY = 'meditrace.reading.preferences';
const DEFAULT_PREFERENCES: ReadingPreferences = { textSize: '100', highContrast: false };

export function isTextSize(value: unknown): value is TextSize {
  return value === '100' || value === '150' || value === '200';
}

export function readReadingPreferences(): ReadingPreferences {
  const appliedSize = document.documentElement.style.fontSize.replace('%', '');
  const appliedContrast = document.documentElement.dataset.highContrast;
  if (isTextSize(appliedSize) && (appliedContrast === 'true' || appliedContrast === 'false')) {
    return { textSize: appliedSize, highContrast: appliedContrast === 'true' };
  }
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(READING_STORAGE_KEY) ?? 'null');
    if (typeof value === 'object' && value !== null && 'textSize' in value &&
        'highContrast' in value && isTextSize(value.textSize) && typeof value.highContrast === 'boolean') {
      return { textSize: value.textSize, highContrast: value.highContrast };
    }
  } catch {
    // Browser storage may be blocked or contain an obsolete value.
  }
  return { ...DEFAULT_PREFERENCES };
}

export function applyReadingPreferences(preferences: ReadingPreferences): void {
  document.documentElement.style.fontSize = `${preferences.textSize}%`;
  document.documentElement.dataset.highContrast = String(preferences.highContrast);
}

export function saveReadingPreferences(preferences: ReadingPreferences): boolean {
  applyReadingPreferences(preferences);
  try {
    window.localStorage.setItem(READING_STORAGE_KEY, JSON.stringify(preferences));
    return true;
  } catch {
    // The actual change still applies for this visit; the UI explains its lifetime.
    return false;
  }
}
