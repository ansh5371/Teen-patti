import { MotionConfig } from 'framer-motion';
import { createRoot } from 'react-dom/client';
import '@fontsource/rozha-one/latin-400.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/latin-700.css';
import '@fontsource/mukta/latin-ext-400.css';
import './index.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
