import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MedicationPhotoScan } from '../src/features/medications/MedicationPhotoScan';
import { NAME_MAX_LENGTH, PRESENTATION_MAX_LENGTH } from '../src/hooks/useMedicationForm';
import { scanMedicationPhoto } from '../src/services/medicationService';
import type { MedicationScan, ScanCandidate } from '../src/types/medicationScan';
import { prepareImageForUpload } from '../src/utils/image';

vi.mock('../src/services/medicationService', () => ({ scanMedicationPhoto: vi.fn() }));
vi.mock('../src/utils/image', () => ({ prepareImageForUpload: vi.fn() }));

function candidate(id: number, name: string, presentation: string): ScanCandidate {
  return { catalog_medication_id: id, name, presentation, laboratory: 'Laboratorio Sintético', matched_by_barcode: false };
}

const SCAN: MedicationScan = {
  proposal: { name: 'Producto Inventado Alfa', presentation: 'COMPRIMIDO · 100 MG · ENVASE x 20' },
  strengths: ['100 mg'],
  candidates: [
    candidate(1, 'Producto Inventado Alfa', 'ENVASE x 20'),
    candidate(2, 'Producto Inventado Alfa', 'ENVASE x 10'),
    candidate(3, 'Producto Inventado Beta', 'ENVASE x 30'),
  ],
  missing_fields: [],
};

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const PHOTO = () => new File(['png'], 'envase.png', { type: 'image/png' });

function setMediaDevices(value: unknown) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value });
}

function fakeStream() {
  const stop = vi.fn();
  return { stop, stream: { getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream };
}

function renderScan(onProposal = vi.fn()) {
  const view = render(<MemoryRouter><MedicationPhotoScan onProposal={onProposal} /></MemoryRouter>);
  const inputs = view.container.querySelectorAll<HTMLInputElement>('input[type="file"]');
  return { onProposal, uploadInput: inputs[0], cameraInput: inputs[1], ...view };
}

function newUser() {
  return userEvent.setup({ applyAccept: false }); // lets us pick a file the input would filter out
}

async function pickPhoto(user: ReturnType<typeof newUser>, input: HTMLInputElement, file = PHOTO()) {
  await user.upload(input, file);
  return file;
}

beforeEach(() => {
  vi.mocked(scanMedicationPhoto).mockReset().mockResolvedValue(SCAN);
  vi.mocked(prepareImageForUpload).mockReset().mockImplementation(async (file) => file);
  URL.createObjectURL = vi.fn(() => 'blob:envase');
  URL.revokeObjectURL = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  setMediaDevices(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MedicationPhotoScan: photo and reading', () => {
  it('starts with two ways to add a photo and nothing to read yet', () => {
    renderScan();

    expect(screen.getByRole('heading', { name: 'Completar con una foto del envase' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Subir imagen' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Tomar foto' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Leer datos de la foto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('rejects a file that is not JPG, PNG or WEBP without showing a preview', async () => {
    const user = newUser();
    const { uploadInput } = renderScan();

    await pickPhoto(user, uploadInput, new File(['gif'], 'envase.gif', { type: 'image/gif' }));

    expect(screen.getByText('Formato no soportado. Usá una foto JPG, PNG o WEBP.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leer datos de la foto' })).not.toBeInTheDocument();
  });

  it('shows the preview but reads nothing until the person asks', async () => {
    const user = newUser();
    const { uploadInput } = renderScan();

    await pickPhoto(user, uploadInput);

    expect(screen.getByRole('img', { name: 'Foto del envase seleccionada' })).toHaveAttribute('src', 'blob:envase');
    expect(screen.getByRole('button', { name: 'Reemplazar con otra imagen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reemplazar con otra foto' })).toBeInTheDocument();
    expect(scanMedicationPhoto).not.toHaveBeenCalled();
  });

  it('reads the photo and proposes the data without saving anything', async () => {
    const user = newUser();
    const { uploadInput, onProposal } = renderScan();
    const photo = await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    expect(await screen.findByText('Revisá los datos propuestos')).toBeInTheDocument();
    expect(prepareImageForUpload).toHaveBeenCalledWith(photo);
    expect(scanMedicationPhoto).toHaveBeenCalledWith(photo, expect.any(AbortSignal));
    expect(onProposal).toHaveBeenCalledOnce();
    expect(onProposal).toHaveBeenCalledWith(SCAN.proposal);
    expect(screen.getByText(/todavía no se guardó nada/)).toBeInTheDocument();
    expect(screen.getByText('Potencia leída del envase: 100 mg.')).toBeInTheDocument();
  });

  it('blocks the controls and announces the wait while the photo is being read', async () => {
    const user = newUser();
    const pending = deferred<MedicationScan>();
    vi.mocked(scanMedicationPhoto).mockReturnValue(pending.promise);
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    expect(screen.getByRole('button', { name: 'Leyendo la foto…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reemplazar con otra imagen' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reemplazar con otra foto' })).toBeDisabled();
    expect(screen.getByText('Leyendo la foto, puede tardar unos segundos…')).toBeInTheDocument();
    await act(async () => pending.resolve(SCAN));
    expect(await screen.findByText('Revisá los datos propuestos')).toBeInTheDocument();
    expect(screen.queryByText('Leyendo la foto, puede tardar unos segundos…')).not.toBeInTheDocument();
  });

  it('says which fields it could not recognise', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockResolvedValue({
      ...SCAN, proposal: { name: null, presentation: null }, strengths: [], candidates: [],
      missing_fields: ['name', 'presentation'],
    });
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    expect(await screen.findByText(/No pudimos reconocer el nombre ni la presentación/)).toBeInTheDocument();
    expect(screen.queryByText(/Potencia leída/)).not.toBeInTheDocument();
  });

  it('names only the missing field when the other one was read', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockResolvedValue({
      ...SCAN, proposal: { name: 'Producto Inventado Alfa', presentation: null }, missing_fields: ['presentation'],
    });
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    expect(await screen.findByText(/No pudimos reconocer la presentación: completalo a mano/)).toBeInTheDocument();
  });
});

describe('MedicationPhotoScan: alternatives', () => {
  async function readPhoto(scan: MedicationScan = SCAN) {
    vi.mocked(scanMedicationPhoto).mockResolvedValue(scan);
    const user = newUser();
    const view = renderScan();
    await pickPhoto(user, view.uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    await screen.findByText('Revisá los datos propuestos');
    return { user, ...view };
  }

  it('offers the other candidates, not the one already proposed', async () => {
    await readPhoto();

    expect(screen.getByText('¿No es esa presentación? Probá con otra:')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /ENVASE x 10/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Beta — ENVASE x 30/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ENVASE x 20/ })).not.toBeInTheDocument();
  });

  it('proposes the chosen alternative so the person still reviews and saves it', async () => {
    const { user, onProposal } = await readPhoto();

    await user.click(screen.getByRole('button', { name: /Beta — ENVASE x 30/ }));

    expect(onProposal).toHaveBeenCalledTimes(2);
    expect(onProposal).toHaveBeenLastCalledWith({ name: 'Producto Inventado Beta', presentation: 'ENVASE x 30' });
  });

  it('shows at most four alternatives', async () => {
    const many = Array.from({ length: 7 }, (_, i) => candidate(i + 1, `Producto ${i + 1}`, `ENVASE x ${i + 1}`));
    await readPhoto({ ...SCAN, candidates: many });

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('shortens a long candidate to the length the form accepts', async () => {
    const long = candidate(2, 'N'.repeat(NAME_MAX_LENGTH + 30), 'P'.repeat(PRESENTATION_MAX_LENGTH + 30));
    const { user, onProposal } = await readPhoto({ ...SCAN, candidates: [SCAN.candidates[0], long] });

    await user.click(screen.getByRole('listitem').querySelector('button')!);

    expect(onProposal).toHaveBeenLastCalledWith({
      name: 'N'.repeat(NAME_MAX_LENGTH),
      presentation: 'P'.repeat(PRESENTATION_MAX_LENGTH),
    });
  });

  it('drops the previous result and alternatives when the photo is replaced', async () => {
    const { user, uploadInput } = await readPhoto();

    await pickPhoto(user, uploadInput, new File(['otra'], 'otra.png', { type: 'image/png' }));

    expect(screen.queryByText('Revisá los datos propuestos')).not.toBeInTheDocument();
    expect(screen.queryByText('¿No es esa presentación? Probá con otra:')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leer datos de la foto' })).toBeEnabled();
  });
});

describe('MedicationPhotoScan: errors and cancelling', () => {
  it('shows the server message, moves the focus to it and keeps the photo', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockRejectedValue(
      httpError(413, { detail: 'La foto es muy pesada. Probá con una de hasta 5 MB.' }),
    );
    const { uploadInput, onProposal } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    const title = await screen.findByText('La foto es muy pesada. Probá con una de hasta 5 MB.');
    await waitFor(() => expect(title.closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByText(/completar los datos a mano en el formulario/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Foto del envase seleccionada' })).toBeInTheDocument();
    expect(onProposal).not.toHaveBeenCalled();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('turns the read button into a retry that clears the error when it works', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto)
      .mockRejectedValueOnce(httpError(422, { detail: 'No pudimos leer la imagen.' }))
      .mockResolvedValueOnce(SCAN);
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    await screen.findByText('No pudimos leer la imagen.');

    await user.click(screen.getByRole('button', { name: 'Reintentar lectura' }));

    expect(await screen.findByText('Revisá los datos propuestos')).toBeInTheDocument();
    expect(screen.queryByText('No pudimos leer la imagen.')).not.toBeInTheDocument();
    expect(scanMedicationPhoto).toHaveBeenCalledTimes(2);
  });

  it('links to the privacy screen when the consent is missing', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockRejectedValue(httpError(403, {
      detail: 'Necesitás aceptar las condiciones de privacidad vigentes.', code: 'consent_required',
    }));
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    const link = await screen.findByRole('link', { name: /Revisar y aceptar las condiciones/ });
    expect(link).toHaveAttribute('href', '/privacidad');
  });

  it('shows the connection message when the server cannot be reached', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockRejectedValue(new axios.AxiosError('Network Error', 'ERR_NETWORK'));
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    expect(await screen.findByText(/No pudimos conectar con el servidor/)).toBeInTheDocument();
  });

  it('cancelling aborts the request, clears everything and never proposes a late answer', async () => {
    const user = newUser();
    const pending = deferred<MedicationScan>();
    vi.mocked(scanMedicationPhoto).mockReturnValue(pending.promise);
    const { uploadInput, onProposal } = renderScan();
    await pickPhoto(user, uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    const signal = vi.mocked(scanMedicationPhoto).mock.calls[0][1] as AbortSignal;

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await act(async () => pending.resolve(SCAN));

    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText('Revisá los datos propuestos')).not.toBeInTheDocument();
    expect(screen.queryByText('Leyendo la foto, puede tardar unos segundos…')).not.toBeInTheDocument();
    expect(onProposal).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Subir imagen' })).toBeEnabled();
  });

  it('does not show an error for a request that was cancelled', async () => {
    const user = newUser();
    const pending = deferred<MedicationScan>();
    vi.mocked(scanMedicationPhoto).mockReturnValue(pending.promise);
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await act(async () => pending.reject(new axios.CanceledError()));

    expect(screen.queryByText(/No pudimos/)).not.toBeInTheDocument();
  });

  it('aborts the request when the dialog closes in the middle of a reading', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockReturnValue(deferred<MedicationScan>().promise);
    const { uploadInput, unmount } = renderScan();
    await pickPhoto(user, uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    const signal = vi.mocked(scanMedicationPhoto).mock.calls[0][1] as AbortSignal;

    unmount();

    expect(signal.aborted).toBe(true);
  });

  it('releases the preview URL when the photo is replaced or cancelled', async () => {
    const user = newUser();
    const { uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    await pickPhoto(user, uploadInput, new File(['otra'], 'otra.png', { type: 'image/png' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:envase');
  });
});

describe('MedicationPhotoScan: camera', () => {
  it('falls back to the native picker with the rear camera when the browser has no getUserMedia', async () => {
    const user = newUser();
    const { cameraInput } = renderScan();
    const click = vi.spyOn(cameraInput, 'click');

    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));

    expect(cameraInput).toHaveAttribute('capture', 'environment');
    expect(click).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
  });

  it.each([
    ['NotAllowedError', /No tenemos permiso para usar la cámara/],
    ['SecurityError', /No tenemos permiso para usar la cámara/],
    ['NotFoundError', /No encontramos una cámara en este dispositivo/],
    ['OverconstrainedError', /No encontramos una cámara en este dispositivo/],
    ['NotReadableError', /La cámara está siendo usada por otra aplicación/],
    ['AbortError', /No pudimos abrir la cámara/],
  ])('explains a %s and offers the upload instead', async (name, message) => {
    const user = newUser();
    setMediaDevices({ getUserMedia: vi.fn().mockRejectedValue(new DOMException('fail', name)) });
    renderScan();

    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Subir imagen' })).toBeEnabled();
  });

  it('opens the rear camera without audio and enables the shutter once it is live', async () => {
    const user = newUser();
    const { stream } = fakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    setMediaDevices({ getUserMedia });
    renderScan();

    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));

    expect(getUserMedia).toHaveBeenCalledWith({
      video: expect.objectContaining({ facingMode: 'environment' }),
      audio: false,
    });
    expect(await screen.findByLabelText('Vista previa de la cámara')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sacar foto' })).toBeEnabled();
    expect(screen.getByText(/Cámara activa/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tomar foto' })).toBeDisabled();
  });

  it('turns the camera off with the close button', async () => {
    const user = newUser();
    const { stream, stop } = fakeStream();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    renderScan();
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
    await screen.findByRole('button', { name: 'Sacar foto' });

    await user.click(screen.getByRole('button', { name: 'Cerrar cámara' }));

    expect(stop).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
  });

  it('closes only the camera with Escape, not the dialog that contains it', async () => {
    const user = newUser();
    const { stream, stop } = fakeStream();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    const dialogKeyDown = vi.fn();
    render(
      <MemoryRouter>
        <div onKeyDown={dialogKeyDown}><MedicationPhotoScan onProposal={vi.fn()} /></div>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
    (await screen.findByRole('button', { name: 'Sacar foto' })).focus();

    await user.keyboard('{Escape}');

    expect(stop).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
    expect(dialogKeyDown).not.toHaveBeenCalled();
  });

  it('turns the camera off when the component unmounts', async () => {
    const user = newUser();
    const { stream, stop } = fakeStream();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    const { unmount } = renderScan();
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
    await screen.findByRole('button', { name: 'Sacar foto' });

    unmount();

    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('releases a stream that arrives after the person already closed the camera', async () => {
    const user = newUser();
    const { stream, stop } = fakeStream();
    const pending = deferred<MediaStream>();
    setMediaDevices({ getUserMedia: vi.fn().mockReturnValue(pending.promise) });
    renderScan();
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
    expect(screen.getByText(/Abriendo la cámara/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sacar foto' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Cerrar cámara' }));
    await act(async () => pending.resolve(stream));

    expect(stop).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
  });

  it('does not take a picture before the video has dimensions', async () => {
    const user = newUser();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(fakeStream().stream) });
    renderScan();
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));

    await user.click(await screen.findByRole('button', { name: 'Sacar foto' }));

    expect(screen.getByLabelText('Vista previa de la cámara')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Foto del envase seleccionada' })).not.toBeInTheDocument();
  });

  describe('capturing', () => {
    async function openLiveCamera(user: ReturnType<typeof newUser>) {
      const camera = fakeStream();
      setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(camera.stream) });
      const view = renderScan();
      await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
      const video = await screen.findByLabelText('Vista previa de la cámara');
      Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1280 });
      Object.defineProperty(video, 'videoHeight', { configurable: true, value: 720 });
      return { ...view, ...camera };
    }

    it('keeps the captured frame as envase.jpg, closes the camera and waits for the person to read it', async () => {
      const user = newUser();
      const context = { drawImage: vi.fn() };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
        ((callback: BlobCallback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' }))) as never,
      );
      const { stop } = await openLiveCamera(user);

      await user.click(screen.getByRole('button', { name: 'Sacar foto' }));

      expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1280, 720);
      expect(stop).toHaveBeenCalledTimes(2);
      expect(screen.queryByLabelText('Vista previa de la cámara')).not.toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'Foto del envase seleccionada' })).toBeInTheDocument();
      expect(scanMedicationPhoto).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
      await screen.findByText('Revisá los datos propuestos');
      const sent = vi.mocked(prepareImageForUpload).mock.calls[0][0];
      expect(sent.name).toBe('envase.jpg');
      expect(sent.type).toBe('image/jpeg');
    });

    it('tells the person when the canvas is not available', async () => {
      const user = newUser();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      await openLiveCamera(user);

      await user.click(screen.getByRole('button', { name: 'Sacar foto' }));

      expect(screen.getByText('No pudimos capturar la imagen. Probá de nuevo o subí una imagen.')).toBeInTheDocument();
      expect(screen.getByLabelText('Vista previa de la cámara')).toBeInTheDocument();
    });

    it('tells the person when the frame cannot be turned into an image', async () => {
      const user = newUser();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
        ((callback: BlobCallback) => callback(null)) as never,
      );
      await openLiveCamera(user);

      await user.click(screen.getByRole('button', { name: 'Sacar foto' }));

      expect(screen.getByText('No pudimos capturar la imagen. Probá de nuevo o subí una imagen.')).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: 'Foto del envase seleccionada' })).not.toBeInTheDocument();
    });
  });
});

describe('MedicationPhotoScan: accessibility', () => {
  // jsdom does not load Tailwind: without this the hidden file inputs would count as visible
  // controls without a label, which they are not in the browser.
  beforeEach(() => {
    const style = document.createElement('style');
    style.dataset.testStyle = 'hidden';
    style.textContent = '.hidden { display: none; }';
    document.head.append(style);
  });

  afterEach(() => {
    document.head.querySelector('style[data-test-style="hidden"]')?.remove();
  });

  it('has no axe violations before, during and after reading a photo', async () => {
    const user = newUser();
    const { container, uploadInput } = renderScan();
    expect((await axe(container)).violations).toEqual([]);

    await pickPhoto(user, uploadInput);
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    await screen.findByText('Revisá los datos propuestos');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('has no axe violations when the reading fails', async () => {
    const user = newUser();
    vi.mocked(scanMedicationPhoto).mockRejectedValue(
      httpError(403, { detail: 'Necesitás aceptar las condiciones.', code: 'consent_required' }),
    );
    const { container, uploadInput } = renderScan();
    await pickPhoto(user, uploadInput);
    await user.click(screen.getByRole('button', { name: 'Leer datos de la foto' }));
    await screen.findByText('Necesitás aceptar las condiciones.');

    expect((await axe(container)).violations).toEqual([]);
  });

  it('has no axe violations with the live camera open', async () => {
    const user = newUser();
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(fakeStream().stream) });
    const { container } = renderScan();
    await user.click(screen.getByRole('button', { name: 'Tomar foto' }));
    await screen.findByRole('button', { name: 'Sacar foto' });

    expect((await axe(container)).violations).toEqual([]);
  });
});