import { Copy } from 'lucide-react';
import { useId, useState } from 'react';

import { Button } from '../../components/ui/Button';

/**
 * The link of an invitation just sent (HU21), to pass it on when the email did not go
 * out or did not arrive. It carries the code that accepting needs, so it is shown only
 * right after inviting.
 */
export function InvitationLink({ link }: { link: string }) {
  const inputId = useId();
  const [copied, setCopied] = useState<boolean | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <label htmlFor={inputId} className="text-sm font-medium">Enlace de la invitación</label>
      <input
        id={inputId}
        readOnly
        value={link}
        onFocus={(event) => event.currentTarget.select()}
        className="min-h-11 w-full min-w-0 rounded-lg border border-control-border bg-surface px-3 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button appearance="brand" variant="secondary" onClick={() => void copy()}>
          <Copy className="size-4 shrink-0" aria-hidden="true" />
          Copiar enlace
        </Button>
        <span role="status" className="text-sm">
          {copied === true ? 'Enlace copiado.' : copied === false ? 'No pudimos copiarlo: seleccionalo y copialo a mano.' : ''}
        </span>
      </div>
    </div>
  );
}
