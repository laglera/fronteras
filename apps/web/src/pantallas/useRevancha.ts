import { LIMITES, type JugadorId } from '@fronteras/shared';
import { useSegundos } from '../ganchos';
import type { ClientePartida, EstadoCliente } from '../red/tipos';

export type Revancha = ReturnType<typeof useRevancha>;

/** Quién quiere otra partida en la misma sala y cuánto falta para que empiece. */
export function useRevancha(cliente: ClientePartida, estado: EstadoCliente) {
  const { sala, jugadorId, rechazo, conexion, pendiente } = estado;
  const revancha = rechazo ? null : (sala?.revancha ?? null);
  const segundos = useSegundos(revancha?.limiteMs ?? null, estado.desfaseMs);
  const acepta = (id: JugadorId | null) => id !== null && !!revancha?.aceptan.includes(id);
  // Quien se ha ido no cuenta: no hay que esperarlo.
  const presentes = (sala?.participantes ?? []).filter(
    (p) => !p.esBot && (p.conectado || acepta(p.id)),
  );
  return {
    /** null si nadie la ha pedido todavía. Con el tope, el redondeo no enseña un segundo de más. */
    segundos: segundos && Math.min(segundos, LIMITES.esperaRevanchaMs / 1_000),
    presentes: presentes.length,
    aceptan: presentes.filter((p) => acepta(p.id)).length,
    acepto: acepta(jugadorId),
    /** Ha empezado con los demás. */
    sinMi: rechazo?.codigo === 'partidaEmpezada',
    ocupado: conexion !== 'conectado' || pendiente.sala,
    pedir: () => void cliente.revancha(),
    /** Lo que ha contestado una persona, o null si aún nada. */
    respuestaDe: (id: JugadorId): string | null => {
      const p = sala?.participantes.find((otro) => otro.id === id);
      if (!p || p.esBot || rechazo) return null;
      if (acepta(id)) return id === jugadorId ? 'Quieres revancha' : 'Quiere revancha';
      return p.conectado || id === jugadorId ? null : 'Ha salido';
    },
  };
}
