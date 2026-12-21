import { NOMBRE_JUEGO } from '@fronteras/shared';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos.css';

document.title = NOMBRE_JUEGO;

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <h1>{NOMBRE_JUEGO}</h1>
    </StrictMode>,
  );
}
