import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './archive-base.css';
import './archive-layout.css';
import './archive.css';
import './castle.css';
import './immersion.css';
import './detail-motion.css';
import './mobile405.css';
import {initAmbient} from './components/Firelight';
import {initializeLibraryTheme} from './components/ArchiveBrand';
document.title = 'The Archive';
initializeLibraryTheme();
initAmbient();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`,{updateViaCache:'none'}).then(registration=>registration.update()).catch(error => console.warn('Service worker:', error));
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
