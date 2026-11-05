import { Camera, ImagePlus, RefreshCw, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, Ref } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { NAME_MAX_LENGTH, PRESENTATION_MAX_LENGTH } from '../../hooks/useMedicationForm';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import { scanMedicationPhoto } from '../../services/medicationService';
import type { MedicationScan, ScanMissingField, ScanProposal } from '../../types/medicationScan';
import { prepareImageForUpload } from '../../utils/image';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPT = ACCEPTED_TYPES.join(',');
const MAX_ALTERNATIVES = 4;
const MISSING_LABELS: Record<ScanMissingField, string> = {
  name: 'el nombre',
  presentation: 'la presentación',
};

type CameraState = 'off' | 'starting' | 'live';

function cameraErrorMessage(failure: unknown): string {
  const name = failure instanceof DOMException ? failure.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'No tenemos permiso para usar la cámara. Habilitalo desde el candado de la barra del navegador o subí una imagen.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No encontramos una cámara en este dispositivo. Podés subir una imagen.';
  }
  if (name === 'NotReadableError') {
    return 'La cámara está siendo usada por otra aplicación. Cerrala e intentá de nuevo.';
  }
  return 'No pudimos abrir la cámara. Podés subir una imagen.';
}

interface MedicationPhotoScanProps {
  /** Fills the form fields with the proposal; the person still reviews and saves. */
  onProposal: (proposal: ScanProposal) => void;
}

export function MedicationPhotoScan({ onProposal }: MedicationPhotoScanProps) {
  const headingId = useId();
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null); // fallback si el navegador no soporta getUserMedia
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraToken = useRef(0);
  const request = useRef<AbortController | null>(null);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [cameraState, setCameraState] = useState<CameraState>('off');
  const [isScanning, setIsScanning] = useState(false);
  const [result, setResult] = useState<MedicationScan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const errorRef = useFocusOnFailure(failureCount);

  useEffect(() => () => request.current?.abort(), []);
  // Releases the preview URL when the photo is replaced, cancelled or the dialog closes.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  // Apaga la cámara si el componente se desmonta (por ejemplo, al cerrar el diálogo).
  useEffect(() => () => {
    cameraToken.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);
  // Conecta el stream al <video> cuando ya está en pantalla.
  useEffect(() => {
    const video = videoRef.current;
    if (cameraState !== 'live' || !video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    void video.play().catch(() => undefined);
  }, [cameraState]);

  function fail(message: string, consent = false) {
    setError(message);
    setRequiresConsent(consent);
    setFailureCount((count) => count + 1);
  }

  function stopCamera() {
    cameraToken.current += 1; // invalida cualquier getUserMedia que siga pendiente
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState('off');
  }

  function acceptPhoto(file: File) {
    stopCamera();
    setPhoto({ file, url: URL.createObjectURL(file) });
    setResult(null);
    setError(null);
    setRequiresConsent(false);
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // lets the person pick the same file again
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      fail('Formato no soportado. Usá una foto JPG, PNG o WEBP.');
      return;
    }
    acceptPhoto(file);
  }

  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraRef.current?.click(); // navegador sin soporte: usamos el selector nativo
      return;
    }
    stopCamera();
    const token = cameraToken.current;
    setError(null);
    setRequiresConsent(false);
    setCameraState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (token !== cameraToken.current) { // se canceló mientras esperábamos el permiso
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraState('live');
    } catch (failure) {
      if (token !== cameraToken.current) return;
      setCameraState('off');
      fail(cameraErrorMessage(failure));
    }
  }

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (context === null) {
      fail('No pudimos capturar la imagen. Probá de nuevo o subí una imagen.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        fail('No pudimos capturar la imagen. Probá de nuevo o subí una imagen.');
        return;
      }
      acceptPhoto(new File([blob], 'envase.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  }

  // Escape cierra solo la cámara, no el diálogo entero.
  function handleCameraKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    stopCamera();
  }

  function cancel() {
    request.current?.abort();
    stopCamera();
    setIsScanning(false);
    setPhoto(null);
    setResult(null);
    setError(null);
    setRequiresConsent(false);
  }

  async function scan() {
    if (!photo || isScanning) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setIsScanning(true);
    setError(null);
    setRequiresConsent(false);
    try {
      const upload = await prepareImageForUpload(photo.file);
      const scanned = await scanMedicationPhoto(upload, controller.signal);
      if (controller.signal.aborted) return;
      setResult(scanned);
      onProposal(scanned.proposal);
    } catch (failure) {
      if (controller.signal.aborted) return;
      fail(extractErrorMessage(failure), isConsentRequiredError(failure));
    } finally {
      if (!controller.signal.aborted) setIsScanning(false);
    }
  }

  function selectCandidate(index: number) {
    const candidate = result?.candidates[index];
    if (!candidate) return;
    onProposal({
      name: candidate.name.slice(0, NAME_MAX_LENGTH),
      presentation: candidate.presentation.slice(0, PRESENTATION_MAX_LENGTH),
    });
  }

  const alternatives = result?.candidates.slice(1, 1 + MAX_ALTERNATIVES) ?? [];
  const cameraOpen = cameraState !== 'off';

  return (
    <section aria-labelledby={headingId} className="mb-6 flex flex-col gap-4 rounded-lg border border-control-border p-4">
      <div>
        <h3 id={headingId} className="text-lg font-semibold">Completar con una foto del envase</h3>
        <p className="mt-1 text-sm text-muted">
          Es opcional. Leemos el nombre y la potencia del envase y te los proponemos en el formulario:
          vos los revisás y los guardás. La foto no se guarda.
        </p>
      </div>

      <input ref={uploadRef} type="file" accept={ACCEPT} className="hidden" tabIndex={-1} onChange={handlePick} />
      <input ref={cameraRef} type="file" accept={ACCEPT} capture="environment" className="hidden" tabIndex={-1} onChange={handlePick} />

      {cameraOpen ? (
        <div className="flex flex-col gap-3" onKeyDown={handleCameraKeyDown}>
          <div className="relative overflow-hidden rounded-md bg-black">
            <video ref={videoRef} playsInline muted autoPlay aria-label="Vista previa de la cámara"
              className="max-h-80 w-full object-contain" />
            {cameraState === 'starting' ? (
              <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white">
                Abriendo la cámara… Si el navegador te lo pide, permití el acceso.
              </p>
            ) : null}
          </div>
          <p className="text-sm text-muted" role="status" aria-live="polite">
            {cameraState === 'live' ? 'Cámara activa. Encuadrá el envase con el nombre bien visible y sacá la foto.' : ''}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" disabled={cameraState !== 'live'} autoFocus={cameraState === 'live'}
              onClick={capture}>
              <Camera className="size-4 shrink-0" aria-hidden="true" />Sacar foto
            </Button>
            <Button appearance="brand" variant="secondary" onClick={stopCamera}>
              <X className="size-4 shrink-0" aria-hidden="true" />Cerrar cámara
            </Button>
          </div>
        </div>
      ) : null}

      {photo && !cameraOpen ? (
        <img src={photo.url} alt="Foto del envase seleccionada"
          className="max-h-64 w-full rounded-md bg-canvas object-contain" />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button appearance="brand" variant="secondary" disabled={isScanning} onClick={() => uploadRef.current?.click()}>
          <ImagePlus className="size-4 shrink-0" aria-hidden="true" />
          {photo ? 'Reemplazar con otra imagen' : 'Subir imagen'}
        </Button>
        <Button appearance="brand" variant="secondary" disabled={isScanning || cameraOpen} onClick={() => void openCamera()}>
          <Camera className="size-4 shrink-0" aria-hidden="true" />
          {photo ? 'Reemplazar con otra foto' : 'Tomar foto'}
        </Button>
      </div>

      {photo ? (
        <div className="flex flex-wrap gap-3">
          <Button appearance="brand" disabled={isScanning || cameraOpen} onClick={() => void scan()}>
            {error ? <RefreshCw className="size-4 shrink-0" aria-hidden="true" /> : <Search className="size-4 shrink-0" aria-hidden="true" />}
            {isScanning ? 'Leyendo la foto…' : error ? 'Reintentar lectura' : 'Leer datos de la foto'}
          </Button>
          <Button appearance="brand" variant="secondary" onClick={cancel}>
            <X className="size-4 shrink-0" aria-hidden="true" />Cancelar
          </Button>
        </div>
      ) : null}

      <div role="status" aria-live="polite">
        {isScanning ? <p className="text-sm">Leyendo la foto, puede tardar unos segundos…</p> : null}
        {result && !isScanning ? (
          <Alert tone="info" title="Revisá los datos propuestos">
            <p>Los completamos en el formulario y todavía no se guardó nada. Corregí lo que haga falta.</p>
            {result.missing_fields.length > 0 ? (
              <p className="mt-1">
                No pudimos reconocer {result.missing_fields.map((field) => MISSING_LABELS[field]).join(' ni ')}:
                completalo a mano.
              </p>
            ) : null}
            {result.strengths.length > 0 ? (
              <p className="mt-1">Potencia leída del envase: {result.strengths.join(', ')}.</p>
            ) : null}
          </Alert>
        ) : null}
      </div>

      {alternatives.length > 0 && !isScanning ? (
        <div>
          <p className="text-sm font-semibold">¿No es esa presentación? Probá con otra:</p>
          <ul className="mt-2 flex flex-col gap-2">
            {alternatives.map((candidate, index) => (
              <li key={candidate.catalog_medication_id}>
                <Button appearance="brand" variant="secondary" className="w-full justify-start text-left"
                  onClick={() => selectCandidate(index + 1)}>
                  {candidate.name} — {candidate.presentation}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div aria-live="assertive">
        {error ? (
          <Alert tone="error" title={error} focusRef={errorRef as Ref<HTMLDivElement>}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
            <p className="mt-1">Podés elegir otra foto o completar los datos a mano en el formulario.</p>
          </Alert>
        ) : null}
      </div>
    </section>
  );
}