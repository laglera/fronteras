// Tiene que ir lo primero.
import './validacion';
import { LEMA_JUEGO, NOMBRE_JUEGO } from '@fronteras/shared';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, Contencion } from './App';
import './estilos.css';

document.title = `${NOMBRE_JUEGO}: ${LEMA_JUEGO}`;

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <Contencion>
        <App />
      </Contencion>
    </StrictMode>,
  );
}
