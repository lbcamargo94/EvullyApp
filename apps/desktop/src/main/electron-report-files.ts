import { BrowserWindow, session } from 'electron';
import { writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { renderReportHtml } from '../modules/coach/adapters/report-html';
import type { CoachReportFiles } from '../modules/coach/ports/coach-ports';
import { choosePath } from './electron-export-files';

/** An in-memory session only for printing: every request is refused (SECURITY.md §2.1). */
const REPORT_PARTITION = 'evully-report';

function offlineSession() {
  const printing = session.fromPartition(REPORT_PARTITION, { cache: false });
  printing.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith('data:') });
  });
  printing.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  return printing;
}

/**
 * Prints the report (README §21.6) in a hidden window with no preload, no
 * JavaScript and no network, then writes the PDF where the person chose.
 * The path never comes from the renderer.
 */
async function printReport(html: string): Promise<Buffer> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      session: offlineSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      devTools: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  try {
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await window.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    window.destroy();
  }
}

export const electronReportFiles: CoachReportFiles = {
  async savePdf(defaultFileName, report) {
    const path = await choosePath({
      title: 'Salvar relatório (PDF)',
      defaultPath: defaultFileName,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (!path) return null;
    await writeFile(path, await printReport(renderReportHtml(report)));
    return basename(path);
  },
};
