import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { I18nProvider } from './lib/i18n';
import './index.css';

// Slow or unavailable font servers should never hold the app's first paint.
document.getElementById('studio-fonts')?.setAttribute('rel', 'stylesheet');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
);
