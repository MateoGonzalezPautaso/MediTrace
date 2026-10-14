import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from './App';
import { applyReadingPreferences, readReadingPreferences } from './utils/readingPreferences';
import './index.css';

applyReadingPreferences(readReadingPreferences());

const container = document.getElementById('root');

if (container === null) {
  throw new Error('No se encontró el contenedor #root en index.html');
}

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);