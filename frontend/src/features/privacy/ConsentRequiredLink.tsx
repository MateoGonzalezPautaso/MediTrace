import { Link } from 'react-router-dom';

/**
 * Shown inside an error alert when the API refuses to save health data because
 * the consent was revoked or is outdated. It only leads to the existing screen:
 * accepting there is still an explicit action of the person.
 */
export function ConsentRequiredLink() {
  return (
    <Link
      to="/privacidad"
      className="inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
    >
      Revisar y aceptar las condiciones en Privacidad y consentimiento
    </Link>
  );
}
