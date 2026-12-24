import { useEffect, useRef } from 'react';
import { useSegundos } from '../ganchos';
import type { EstadoCliente } from '../red/tipos';
import { sonido } from './motor';
import { hayTension, queSuena } from './sucesos';

/** Cuánto se espera, con el juego ya en pantalla, para empezar a traer la música. */
const CALMA_MS = 1_500;
/** Los últimos segundos del turno propio se oyen. */
const ULTIMOS_S = 5;

/** Llama cuando la página ha terminado de cargar y lleva un rato en pantalla. */
function cuandoSePuedaUsar(hacer: () => void): () => void {
  let espera: ReturnType<typeof setTimeout> | undefined;
  const contar = () => {
    espera = setTimeout(hacer, CALMA_MS);
  };
  if (document.readyState === 'complete') contar();
  else window.addEventListener('load', contar, { once: true });
  return () => {
    clearTimeout(espera);
    window.removeEventListener('load', contar);
  };
}

/** Pone sonido a la partida. No pinta nada: todo lo que se oye se ve también en su sitio. */
export function SonidoPartida({ estado }: { estado: EstadoCliente }) {
  const { vista, jugadorId: yo, cronica, conexion, sala, finTurnoMs, desfaseMs } = estado;
  const enCurso = vista?.fase === 'enCurso';
  const conectado = conexion === 'conectado';

  useEffect(() => {
    if (!enCurso) return;
    sonido.entrar();
    const cancelar = cuandoSePuedaUsar(() => sonido.permitirMusica());
    return () => {
      cancelar();
      sonido.salir();
    };
  }, [enCurso]);

  useEffect(() => {
    const mirar = () => sonido.ocultar(document.hidden);
    mirar();
    document.addEventListener('visibilitychange', mirar);
    return () => document.removeEventListener('visibilitychange', mirar);
  }, []);

  const tensa = enCurso && hayTension(vista);
  useEffect(() => {
    if (enCurso) sonido.tension(tensa);
  }, [enCurso, tensa]);

  // Lo que ya había al entrar, o lo que llegue sin conexión, no suena: ya ha pasado.
  const oido = useRef(cronica.at(-1)?.id ?? 0);
  useEffect(() => {
    const nuevos = cronica.filter(({ id }) => id > oido.current).map(({ evento }) => evento);
    oido.current = cronica.at(-1)?.id ?? oido.current;
    if (!yo || !conectado) return;
    const efecto = queSuena(nuevos, yo, document.hidden);
    if (efecto) sonido.efecto(efecto);
  }, [cronica, yo, conectado]);

  const relevado = sala?.participantes.find((p) => p.id === yo)?.sustituidoPorBot ?? false;
  const mio = enCurso && conectado && vista.turno.jugadorId === yo && !relevado;
  const segundos = useSegundos(mio ? finTurnoMs : null, desfaseMs);
  useEffect(() => {
    if (segundos !== null && segundos > 0 && segundos <= ULTIMOS_S && !document.hidden)
      sonido.efecto('tiempo');
  }, [segundos]);

  return null;
}
