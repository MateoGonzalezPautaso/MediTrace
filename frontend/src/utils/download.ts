/** Descarga un archivo en el navegador, sin pasar por el servidor. */
export function downloadFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Con un retardo: algunos navegadores todavía leen la URL después del clic.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}