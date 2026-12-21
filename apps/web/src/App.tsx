import { esquemaCodigo } from '@fronteras/shared';
import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { Entrada } from './pantallas/Entrada';
import { Inicio } from './pantallas/Inicio';
import { Lamina } from './pantallas/Lamina';
import { navegar, useRuta } from './ruta';

// En la compilación de producción la condición es falsa y la demostración no se incluye.
const Demo = import.meta.env.DEV ? lazy(() => import('./demo/Demo')) : null;

export function App() {
  const ruta = useRuta();
  const [eleccion, setEleccion] = useState<{ codigo: string; apodo: string } | null>(null);

  if (Demo && ruta === '/demo') {
    return (
      <Suspense>
        <Demo />
      </Suspense>
    );
  }
  if (ruta === '/') return <Inicio alEntrar={(codigo, apodo) => setEleccion({ codigo, apodo })} />;

  const codigo = esquemaCodigo.safeParse(/^\/p\/([^/]+)\/?$/.exec(ruta)?.[1]);
  if (codigo.success) {
    return (
      <Entrada
        key={codigo.data}
        codigo={codigo.data}
        apodoElegido={eleccion?.codigo === codigo.data ? eleccion.apodo : null}
      />
    );
  }
  return (
    <Lamina>
      <h1 className="text-3xl leading-tight font-black">Esta dirección no lleva a ninguna partida</h1>
      <p className="mt-3 text-lg">Comprueba que el enlace esté completo.</p>
      <button type="button" className="boton boton-principal mt-6" onClick={() => navegar('/')}>
        Volver al inicio
      </button>
    </Lamina>
  );
}

/** Evita la pantalla en blanco si algo falla al dibujar. */
export class Contencion extends Component<{ children: ReactNode }, { fallo: boolean }> {
  override state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  override render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-3xl font-black">Algo ha fallado en la pantalla</h1>
        <p className="mt-2 text-lg">
          Tu sitio en la partida está guardado. Recarga la página para volver.
        </p>
        <button
          type="button"
          className="boton boton-principal mt-4"
          onClick={() => window.location.reload()}
        >
          Recargar
        </button>
      </main>
    );
  }
}
