const MAX_SIDE = 1600; // same bound the backend uses before running OCR
const SKIP_BELOW_BYTES = 1024 * 1024;

/**
 * Downscales big photos to JPEG so they fit the 5 MB limit of the API.
 * Any failure falls back to the original file: the server validates it anyway.
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  if (file.size <= SKIP_BELOW_BYTES || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (context === null) return file;
    context.fillStyle = '#fff'; // PNG transparency would turn black in a JPEG
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ? new File([blob], 'envase.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}