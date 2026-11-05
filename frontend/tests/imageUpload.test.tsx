import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { prepareImageForUpload } from '../src/utils/image';

const ONE_MB = 1024 * 1024;

function bigFile(name = 'foto.png', type = 'image/png'): File {
  return new File([new Uint8Array(ONE_MB + 1)], name, { type });
}

function stubBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  return bitmap;
}

describe('prepareImageForUpload', () => {
  const canvasSizes: Array<[number, number]> = [];
  const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
  let toBlob: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    canvasSizes.length = 0;
    context.fillStyle = '';
    context.fillRect.mockClear();
    context.drawImage.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      canvasSizes.push([this.width, this.height]);
      return context as unknown as CanvasRenderingContext2D;
    });
    toBlob = vi.fn((callback: BlobCallback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' })));
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns a photo of 1 MB or less untouched', async () => {
    const createImageBitmap = vi.fn();
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    const file = new File([new Uint8Array(ONE_MB)], 'foto.jpg', { type: 'image/jpeg' });

    expect(await prepareImageForUpload(file)).toBe(file);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('returns the original when the browser cannot decode images', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const file = bigFile();

    expect(await prepareImageForUpload(file)).toBe(file);
  });

  it('shrinks a big photo so its longest side is 1600 px and sends it as JPEG', async () => {
    const bitmap = stubBitmap(4000, 2000);

    const result = await prepareImageForUpload(bigFile());

    expect(canvasSizes).toEqual([[1600, 800]]);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 800);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.9);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(result.name).toBe('envase.jpg');
    expect(result.type).toBe('image/jpeg');
  });

  it('paints a white background so PNG transparency does not turn black', async () => {
    stubBitmap(3000, 3000);

    await prepareImageForUpload(bigFile());

    expect(context.fillStyle).toBe('#fff');
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 1600, 1600);
  });

  it('never enlarges a photo that is heavy but already small in pixels', async () => {
    stubBitmap(800, 600);

    await prepareImageForUpload(bigFile());

    expect(canvasSizes).toEqual([[800, 600]]);
  });

  it('falls back to the original when the canvas is unavailable', async () => {
    stubBitmap(4000, 2000);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const file = bigFile();

    expect(await prepareImageForUpload(file)).toBe(file);
  });

  it('falls back to the original when the JPEG cannot be produced', async () => {
    stubBitmap(4000, 2000);
    toBlob.mockImplementation((callback: BlobCallback) => callback(null));
    const file = bigFile();

    expect(await prepareImageForUpload(file)).toBe(file);
  });

  it('falls back to the original when decoding fails, so the server decides', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('corrupt')));
    const file = bigFile();

    expect(await prepareImageForUpload(file)).toBe(file);
  });
});