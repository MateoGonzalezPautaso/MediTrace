/** Which categories a summary includes (HU25). Everything starts unselected. */
export interface SummaryCategories {
  personal_data: boolean;
  current_medications: boolean;
  active_treatments: boolean;
  /** Treatments that ended in the last 90 days. */
  recent_treatments: boolean;
  /** How many doses of each medication were taken, skipped, postponed or left unregistered. */
  dose_history: boolean;
}

export type SummaryCategory = keyof SummaryCategories;

/** What the person chose to include. Leaving a medication out drops its treatments and doses too. */
export interface SummarySelection {
  categories: SummaryCategories;
  excluded_medication_ids: number[];
}

/** A medication the chosen categories name, and whether it stays in the summary. */
export interface SummaryMedicationChoice {
  id: number;
  name: string;
  presentation: string;
  included: boolean;
}

export interface SummaryMedication {
  name: string;
  presentation: string;
}

export interface SummaryTreatment {
  medication_name: string;
  presentation: string;
  quantity: string;
  schedule_type: 'fixed' | 'as_needed';
  frequency_hours: number | null;
  /** HH:MM in the account's time zone. */
  times: string[];
  start_date: string;
  end_date: string | null;
  is_continuous: boolean;
}

export interface SummaryDoseCounts {
  medication_name: string;
  presentation: string;
  taken: number;
  skipped: number;
  postponed: number;
  not_registered: number;
}

export interface SummaryDoseHistory {
  start_date: string;
  /** Yesterday, in the account's time zone: today is not closed yet. */
  end_date: string;
  generation_limited_by_consent: boolean;
  medications: SummaryDoseCounts[];
}

/** The sections of a summary, shared by the live preview and a generated version. */
export interface SummaryContent {
  /** Today in the account's time zone, when the content was read. */
  today: string;
  timezone: string;
  personal_data: { full_name: string } | null;
  current_medications: SummaryMedication[] | null;
  active_treatments: SummaryTreatment[] | null;
  recent_treatments: SummaryTreatment[] | null;
  dose_history: SummaryDoseHistory | null;
  /** Sections that had more than 100 rows: they show the first 100. */
  truncated_sections: SummaryCategory[];
}

/**
 * Exactly what a summary with the selection would include now. A section is null when its
 * category is not chosen. Nothing is generated, stored or shared.
 */
export interface SummaryPreview extends SummaryContent {
  selection: SummarySelection;
  medications: SummaryMedicationChoice[];
  is_empty: boolean;
}

/** A generated version in the account's list (HU26). */
export interface GeneratedSummaryListItem {
  id: string;
  version: number;
  /** UTC instant. */
  generated_at: string;
  /** Categories included in this version, in the summary's order. */
  categories: SummaryCategory[];
}

/**
 * An immutable generated version (HU26). Its content never changes after creation,
 * even if medications or treatments change later.
 */
export interface GeneratedSummary extends SummaryContent {
  id: string;
  /** Counts from 1 per account. */
  version: number;
  /** Version of the stored format. */
  format_version: number;
  /** UTC instant. */
  generated_at: string;
  selection: SummarySelection;
}
