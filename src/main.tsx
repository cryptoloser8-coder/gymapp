import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { RestTimerProvider } from './timer';
import { initSync } from './sync';
import './styles.css';

registerSW({ immediate: true });
navigator.storage?.persist?.();
initSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RestTimerProvider>
      <App />
    </RestTimerProvider>
  </StrictMode>
);
