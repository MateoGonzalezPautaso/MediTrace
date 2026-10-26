/** State of an invitation sent by the account («Mis cuidadores»). */
export type CaregiverStatus = 'pending' | 'accepted' | 'declined';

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
}

/** The invitation just sent. */
export interface CaregiverInvitation extends Caregiver {
  /** False when the server could not send the email; the person still sees it when signing in. */
  email_sent: boolean;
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
}
