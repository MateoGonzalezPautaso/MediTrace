import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ExportDataSection } from '../src/features/privacy/ExportDataSection';

const { requestExportMock, downloadFileMock } = vi.hoisted(() => ({
  requestExportMock: vi.fn(),
  downloadFileMock: vi.fn(),
}));

vi.mock('../src/services/userDataService', () => ({
  requestDataExport: requestExportMock,
}));

vi.mock('../src/utils/download', () => ({
  downloadFile: downloadFileMock,
}));

describe('ExportDataSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('muestra la opción para exportar los datos', () => {
    render(<ExportDataSection />);

    expect(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    ).toBeInTheDocument();
  });

  it('abre el formulario y solicita la contraseña actual', async () => {
    const user = userEvent.setup();

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    expect(
      screen.getByLabelText(/contraseña actual/i),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: /cancelar/i }),
    ).toBeInTheDocument();
  });

  it('muestra un error si se intenta exportar sin contraseña', async () => {
    const user = userEvent.setup();

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    await user.click(
      screen.getByRole('button', { name: /descargar mis datos/i }),
    );

    expect(
      screen.getByText(/ingresá tu contraseña actual/i),
    ).toBeInTheDocument();

    expect(requestExportMock).not.toHaveBeenCalled();
  });

    it('cierra el formulario al cancelar y permite volver a abrirlo', async () => {
    const user = userEvent.setup();
    render(<ExportDataSection />);

    await user.click(screen.getByRole('button', {
        name: /exportar mis datos/i,
    }));

    const passwordInput = document.querySelector(
        'input[name="export-password"]',
    ) as HTMLInputElement;

    expect(passwordInput).toBeInTheDocument();
    expect(passwordInput).toHaveValue('');

    await user.type(passwordInput, 'MiPassword123');

    await user.click(screen.getByRole('button', { name: /cancelar/i }));

    expect(passwordInput).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', {
        name: /exportar mis datos/i,
    }));

    const reopenedInput = document.querySelector(
        'input[name="export-password"]',
    ) as HTMLInputElement;

    expect(reopenedInput).toBeInTheDocument();
    expect(reopenedInput).toHaveValue('');
    });

  it('cierra el formulario al presionar Escape', async () => {
    const user = userEvent.setup();

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    expect(
      screen.getByLabelText(/contraseña actual/i),
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(
      screen.queryByLabelText(/contraseña actual/i),
    ).not.toBeInTheDocument();
  });

  it('descarga el archivo y muestra el resultado exitoso', async () => {
    const user = userEvent.setup();
    const blob = new Blob(['contenido del PDF'], {
      type: 'application/pdf',
    });
    const filename = 'meditrace-datos-2026-11-10.pdf';

    requestExportMock.mockResolvedValueOnce({ filename, blob });

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    await user.type(
      screen.getByLabelText(/contraseña actual/i),
      'MiPassword123',
    );

    await user.click(
      screen.getByRole('button', { name: /descargar mis datos/i }),
    );

    await waitFor(() => {
      expect(requestExportMock).toHaveBeenCalledWith({
        password: 'MiPassword123',
      });
    });

    expect(downloadFileMock).toHaveBeenCalledWith(filename, blob);

    expect(await screen.findByText(new RegExp(filename))).toBeInTheDocument();
  });

  it('muestra un error si falla la exportación', async () => {
    const user = userEvent.setup();

    requestExportMock.mockRejectedValueOnce(
      new Error('No se pudo generar el archivo.'),
    );

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    await user.type(
      screen.getByLabelText(/contraseña actual/i),
      'MiPassword123',
    );

    await user.click(
      screen.getByRole('button', { name: /descargar mis datos/i }),
    );

    expect(
    await screen.findByText(
        /no pudimos completar la operación\. intentá de nuevo en unos instantes\./i,
    ),
    ).toBeInTheDocument();

    expect(downloadFileMock).not.toHaveBeenCalled();
  });

  it('no permite enviar otra solicitud mientras la exportación está en curso', async () => {
    const user = userEvent.setup();

    let resolveExport!: (value: {
      filename: string;
      blob: Blob;
    }) => void;

    requestExportMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveExport = resolve;
        }),
    );

    render(<ExportDataSection />);

    await user.click(
      screen.getByRole('button', { name: /exportar|descargar/i }),
    );

    await user.type(
      screen.getByLabelText(/contraseña actual/i),
      'MiPassword123',
    );

    const submitButton = screen.getByRole('button', {
      name: /descargar mis datos/i,
    });

    await user.click(submitButton);

    expect(requestExportMock).toHaveBeenCalledTimes(1);

    expect(
      screen.getByRole('button', { name: /preparando tu archivo/i }),
    ).toBeDisabled();

    resolveExport({
      filename: 'meditrace-datos.pdf',
      blob: new Blob(['PDF'], { type: 'application/pdf' }),
    });

    await waitFor(() => {
      expect(downloadFileMock).toHaveBeenCalledOnce();
    });
  });

  it('se abre cuando otra parte de la página lo pide y enfoca su título', async () => {
    const { rerender } = render(<ExportDataSection openRequest={0} />);
    expect(screen.queryByRole('heading', { name: 'Qué incluye tu copia' })).not.toBeInTheDocument();

    rerender(<ExportDataSection openRequest={1} />);

    const heading = screen.getByRole('heading', { name: 'Qué incluye tu copia' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(requestExportMock).not.toHaveBeenCalled();
  });
});
