/** What a caregiver can see of the patient (HU22). Everything starts unshared. */
export interface CaregiverPermissions {
  active_treatments: boolean;
  upcoming_doses: boolean;
  skipped_doses: boolean;
  /** How many units are left of each medication of the catalog (HU18). */
  stock: boolean;
  /** HU24: the caregiver gets an alert when a dose stays unregistered. */
  dose_alerts: boolean;
}

export type CaregiverPermission = keyof CaregiverPermissions;

/** State of an invitation sent by the account («Mis cuidadores»). */
export type CaregiverStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

/** A person the account invited as caregiver (HU21). */
export interface Caregiver {
  id: number;
  status: CaregiverStatus;
  /** Email the invitation went to. */
  email: string;
  /** Name of the account that accepted; null until it accepts. */
  full_name: string | null;
  invited_at: string;
  responded_at: string | null;
  revoked_at: string | null;
  permissions: CaregiverPermissions;
}

/** The invitation just sent. */
export interface CaregiverInvitation extends Caregiver {
  /** False when the server could not send the email: then the patient passes on `invitation_link`. */
  email_sent: boolean;
  /** The link of the invitation, with the code that accepting needs. Returned only here. */
  invitation_link: string;
}

/** A person who invited the account to be their caregiver («Personas que cuido»). */
export interface CaredPerson {
  id: number;
  /** `pending` waits for the account's answer. */
  status: 'pending' | 'accepted';
  full_name: string;
  email: string;
  invited_at: string;
  responded_at: string | null;
  /** What they share with the account, or will share if it accepts. */
  permissions: CaregiverPermissions;
}

/** An active treatment of a person the account cares for. */
export interface SharedTreatment {
  medication_name: string;
  presentation: string;
  quantity: string;
  schedule_type: 'fixed' | 'as_needed';
  frequency_hours: number | null;
  /** HH:MM in the person's time zone. */
  times: string[];
  start_date: string;
  end_date: string | null;
  is_continuous: boolean;
}

/** A dose of a person the account cares for. */
export interface SharedDose {
  scheduled_at: string;
  /** Day and time in the person's time zone. */
  local_date: string;
  local_time: string;
  medication_name: string;
  presentation: string;
  quantity: string;
  status: 'not_registered' | 'taken' | 'postponed' | 'skipped';
  status_label: string;
  remind_at: string | null;
  /** The reason the person chose; never the free text of «Otro». */
  skip_reason_label: string | null;
}

/** An alert the account got as caregiver about a dose that stayed unregistered (HU24). */
export interface CaregiverAlert {
  id: number;
  alerted_at: string;
  scheduled_at: string;
  /** Day and time of the dose in the person's time zone. */
  local_date: string;
  local_time: string;
  /** HH:MM the person had postponed it to, if they had. */
  postponed_to: string | null;
  medication_name: string;
  presentation: string;
  quantity: string;
  /** Current status: it changes if the person registers the dose afterwards. */
  status: SharedDose['status'];
  status_label: string;
  registered_at: string | null;
  /** Last time the person's MediTrace was connected before the alert; null if not recently. */
  last_sync_at: string | null;
}

/** The stock of one medication of a person the account cares for (HU18). */
export interface SharedStock {
  medication_name: string;
  presentation: string;
  /** Decimal string; null when the person has not said how many they have. */
  stock_quantity: string | null;
  /** UTC instant the person last informed it; null when uninformed. */
  stock_updated_at: string | null;
}

/** What a person shares with the account as caregiver (HU22). A null section is not shared. */
export interface CaredPersonOverview {
  id: number;
  full_name: string;
  email: string;
  permissions: CaregiverPermissions;
  timezone: string;
  today: string;
  /** The person has no current consent, so nothing is shared for now. */
  sharing_paused: boolean;
  active_treatments: SharedTreatment[] | null;
  upcoming_doses: SharedDose[] | null;
  skipped_doses: SharedDose[] | null;
  stock: SharedStock[] | null;
  /** Alerts of the last 7 days, newest first (HU24). */
  dose_alerts: CaregiverAlert[] | null;
}
