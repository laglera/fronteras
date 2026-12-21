import { BALANCE, RUTAS } from '@fronteras/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSegundos } from '../ganchos';
import { leerApodo } from '../red/almacen';
import { ColaWebSocket, type ClienteCola } from '../red/cola';
import { navegar } from '../ruta';
import { plural, reloj } from '../textos';
import { Lamina, Titulo } from './Lamina';

const { maxJugadores } = BALANCE.partida;

/** Con quién se jugará si no llega nadie más. */
const PREVISION: Record<number, string> = {
  1: 'Si no llega nadie más, jugarás contra tres bots.',
  2: 'Si no llega nadie más, será una partida de dos.',
  3: 'Si no llega nadie más, un bot ocupará el cuarto puesto.',
};

export function Aleatoria() {
  const [apodo] = useState(leerApodo);
  const [cola] = useState(() => new ColaWebSocket({ apodo }));
  useEffect(() => {
    // Sin apodo (un enlace directo, por ejemplo) hay que elegirlo antes.
    if (!apodo) return navegar('/', { reemplazar: true });
    cola.iniciar();
    return cola.detener;
  }, [apodo, cola]);
  return <Espera cola={cola} apodo={apodo} />;
}

export function Espera({ cola, apodo }: { cola: ClienteCola; apodo: string }) {
  const estado = useSyncExternalStore(cola.suscribir, cola.estado);
  const esperando = estado.fase === 'esperando' ? estado : null;
  const segundos = useSegundos(esperando?.empiezaMs ?? null, esperando?.desfaseMs ?? 0);
  const codigo = estado.fase === 'emparejado' ? estado.codigo : null;
  useEffect(() => {
    if (codigo) navegar(RUTAS.enlacePartida(codigo), { reemplazar: true });
  }, [codigo]);

  if (estado.fase === 'fallo')
    return (
      <Lamina>
        <Titulo>No se ha podido formar la partida</Titulo>
        <p role="alert" className="mt-4 text-xl text-niebla">
          {estado.mensaje}
        </p>
        <div className="mt-8 grid gap-4">
          <button type="button" className="boton boton-brasa h-14.5 text-xl" onClick={cola.iniciar}>
            Volver a buscar
          </button>
          <BotonSalir texto="Volver al inicio" />
        </div>
      </Lamina>
    );

  const personas = esperando?.personas ?? 0;
  return (
    <Lamina>
      <Titulo>Partida aleatoria</Titulo>
      {esperando ? (
        <>
          <p className="mt-6 text-lg text-niebla">Empieza en</p>
          <p
            role="timer"
            className="text-[92px] leading-none font-bold tracking-[-0.03em] tabular-nums estrecha:text-[64px]"
          >
            {reloj(segundos ?? 0)}
          </p>
          <h2 role="status" className="mt-7 text-xl font-bold">
            {plural(personas, 'persona reunida', 'personas reunidas')} de {maxJugadores}
          </h2>
          <ol className="mt-2 grid gap-2">
            {Array.from({ length: maxJugadores }, (_, i) =>
              i < personas ? (
                <li
                  key={i}
                  className="flex min-h-13 items-center rounded-[6px] bg-noche-2 px-4 text-lg font-bold"
                >
                  {i === 0 ? `${apodo} (tú)` : 'Otra persona'}
                </li>
              ) : (
                <li
                  key={i}
                  className="flex min-h-13 items-center rounded-[6px] border border-dashed border-acero-2 px-4 text-niebla"
                >
                  {personas === 2 ? 'Sitio libre' : 'Un bot, si no llega nadie más'}
                </li>
              ),
            )}
          </ol>
          <p className="mt-3 text-niebla">
            {PREVISION[personas] ?? 'Ya estáis todos.'} Con {maxJugadores} personas se empieza al
            momento.
          </p>
        </>
      ) : (
        <p role="status" className="mt-6 text-xl text-niebla">
          {estado.fase === 'reconectando'
            ? 'Sin conexión. Volviendo a buscar…'
            : estado.fase === 'emparejado'
              ? 'Partida encontrada. Entrando…'
              : 'Buscando gente para jugar…'}
        </p>
      )}
      <div className="mt-8 grid ancha:mt-auto ancha:pt-6">
        <BotonSalir texto="Cancelar la búsqueda" />
      </div>
    </Lamina>
  );
}

/** Al salir de la pantalla se cierra la conexión y se deja el sitio en la cola. */
const BotonSalir = ({ texto }: { texto: string }) => (
  <button type="button" className="boton boton-acero h-13 text-lg" onClick={() => navegar('/')}>
    {texto}
  </button>
);
