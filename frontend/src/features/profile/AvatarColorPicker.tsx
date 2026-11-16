import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { InitialsAvatar } from '../../components/ui/InitialsAvatar';
import { useAuth } from '../../context/AuthContext';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { updateAccount } from '../../services/accountService';
import { extractErrorMessage } from '../../services/errors';
import type { AvatarColor, User } from '../../types/user';
import { AVATAR_COLORS } from '../../utils/avatarColors';

/**
 * The color of the initials, instead of a photo: no image is stored. Choosing
 * only previews it; «Guardar color» keeps it, so moving through the options with
 * the arrow keys does not send a request for each one.
 */
export function AvatarColorPicker({ user }: { user: User }) {
  const { updateUser } = useAuth();
  const saved = user.avatar_color ?? 'teal';
  const [selected, setSelected] = useState<AvatarColor>(saved);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [failureCount, setFailureCount] = useState(0);
  const alertRef = useFocusOnFailure(failureCount);
  const optionsRef = useRef<HTMLDivElement>(null);
  const [savedCount, setSavedCount] = useState(0);

  // «Guardar color» turns disabled once saved: the focus goes back to the chosen color.
  useEffect(() => {
    if (savedCount > 0) optionsRef.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }, [savedCount]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected === saved) return;
    setIsSaving(true);
    setError(null);
    setStatus('');
    try {
      // Turquesa is the default color: it is stored as «no choice».
      const updated = await updateAccount({ avatar_color: selected === 'teal' ? null : selected });
      updateUser?.(updated);
      const label = AVATAR_COLORS.find((color) => color.value === selected)?.label ?? '';
      setStatus(`Guardamos el color ${label.toLocaleLowerCase('es-AR')}.`);
      setSavedCount((count) => count + 1);
    } catch (caught: unknown) {
      setError(extractErrorMessage(caught));
      setFailureCount((count) => count + 1);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="profile-colors" onSubmit={(event) => void handleSubmit(event)}>
      <fieldset>
        <legend className="font-semibold">Color de tus iniciales</legend>
        <p className="mt-1 text-sm text-muted">Se ve en la barra superior y en tu perfil. MediTrace no guarda fotos.</p>
        <div ref={optionsRef} className="profile-color-options">
          {AVATAR_COLORS.map(({ value, label }) => (
            <label key={value} className="profile-color-option">
              <input type="radio" name="avatar-color" value={value} checked={selected === value}
                onChange={() => { setSelected(value); setStatus(''); }} />
              <InitialsAvatar fullName={user.full_name} email={user.email} size="md" color={value} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error !== null ? (
        <Alert tone="error" title="No pudimos guardar el color" focusRef={alertRef} className="mt-3"><p>{error}</p></Alert>
      ) : null}
      <div className="profile-inline-actions">
        <Button type="submit" appearance="brand" variant="secondary" disabled={isSaving || selected === saved}>
          {isSaving ? 'Guardando…' : 'Guardar color'}
        </Button>
        <p role="status" className="profile-status">{status}</p>
      </div>
    </form>
  );
}
