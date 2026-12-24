import { esquemaCodigo } from '@fronteras/shared';
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Entrada } from './pantallas/Entrada';
import { Aleatoria } from './pantallas/Espera';
import { Inicio } from './pantallas/Inicio';
import { Lamina, Titulo } from './pantallas/Lamina';
import { navegar, RUTA_ALEATORIA, useRuta } from './ruta';
import { sonido } from './sonido/motor';

// En la compilación de producción la condición es falsa y la demostración no se incluye.
const Demo = import.meta.env.DEV ? lazy(() => import('./demo/Demo')) : null;

export function App() {
  const ruta = useRuta();
  // El audio se activa con el primer toque, esté donde esté: al empezar la partida ya puede sonar.
  useEffect(() => sonido.escuchar(), []);
  const [eleccion, setEleccion] = useState<{ codigo: string; apodo: string } | null>(null);

  if (Demo && ruta === '/demo') {
    return (
      <Suspense>
        <Demo />
      </Suspense>
    );
  }
  if (ruta === '/') return <Inicio alEntrar={(codigo, apodo) => setEleccion({ codigo, apodo })} />;

  if (ruta === RUTA_ALEATORIA) return <Aleatoria />;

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
      <Titulo>Esta dirección no lleva a ninguna partida</Titulo>
      <p className="mt-4 text-xl text-niebla">Comprueba que el enlace esté completo.</p>
      <button
        type="button"
        className="boton boton-brasa mt-8 h-14.5 text-lg"
        onClick={() => navegar('/')}
      >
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
        <h1 className="text-3xl font-bold">Algo ha fallado en la pantalla</h1>
        <p className="mt-2 text-lg">
          Tu sitio en la partida está guardado. Recarga la página para volver.
        </p>
        <button
          type="button"
          className="boton boton-brasa mt-6"
          onClick={() => window.location.reload()}
        >
          Recargar
        </button>
      </main>
    );
  }
}
