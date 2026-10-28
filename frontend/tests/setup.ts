import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom does not implement native dialog behavior; focus trapping is checked in Chrome.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
}

// The first findBy* of a heavy screen (axe, the privacy notice) can pass 1 s on a busy CI runner (FE-3).
configure({ asyncUtilTimeout: 3000 });

afterEach(() => {
  cleanup();
});
