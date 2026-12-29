import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Si se publica una versión nueva con la página abierta, sus archivos viejos ya no existen: recargar una vez.
window.addEventListener('vite:preloadError', (e) => {
  const ultima = Number(sessionStorage.getItem('recarga-version') || 0);
  if (Date.now() - ultima < 30000) return;
  sessionStorage.setItem('recarga-version', String(Date.now()));
  e.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(<App />);
