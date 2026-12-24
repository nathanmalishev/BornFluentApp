import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import App from './App';
import { Capacitor } from '@capacitor/core';

// Lets CSS adapt safe-area handling per platform (iOS WebView overlays the
// status bar; Android's WebView is inset by Capacitor's edge-to-edge margins).
document.documentElement.dataset.platform = Capacitor.getPlatform();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
