import { useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { usePrivacyNotice } from '../../hooks/usePrivacyNotice';
import { PrivacyNotice } from '../privacy/PrivacyNotice';

function NoticeContent() {
  const { notice, isLoading, loadError, reload } = usePrivacyNotice();

  return (
    <div className="mt-3 rounded-lg bg-surface p-4 text-ink">
      <div role="status">
        {isLoading ? <p>Cargando el aviso de privacidad…</p> : null}
        {loadError !== null ? (
          <Alert tone="error" title="No pudimos cargar el aviso de privacidad">
            <p>Intentá de nuevo en unos instantes. Podés seguir usando el formulario de acceso.</p>
          </Alert>
        ) : null}
      </div>
      {loadError !== null ? (
        <Button appearance="brand" variant="secondary" className="mt-4" onClick={reload}>
          Reintentar
        </Button>
      ) : null}
      {notice !== null ? <PrivacyNotice notice={notice} heading="Qué datos tratamos y para qué" /> : null}
    </div>
  );
}

export function LoginPrivacyNotice() {
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <details onToggle={(event) => {
      if (event.currentTarget.open) setHasOpened(true);
    }}>
      <summary className="min-h-11 cursor-pointer content-center rounded text-base font-medium text-on-brand underline decoration-accent underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
        Leer el aviso de privacidad
      </summary>
      {hasOpened ? <NoticeContent /> : null}
    </details>
  );
}
