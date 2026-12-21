import { BALANCE, RUTAS } from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import type { ClientePartida, EstadoCliente, Sala as DatosSala } from '../red/tipos';
import { plural } from '../textos';
import { Lamina } from './Lamina';

const { minJugadores, maxJugadores } = BALANCE.partida;

interface Props {
  cliente: ClientePartida;
  estado: EstadoCliente;
  sala: DatosSala;
}

export function Sala({ cliente, estado, sala }: Props) {
  const enlace = new URL(RUTAS.enlacePartida(sala.codigo), window.location.origin).toString();
  const campo = useRef<HTMLInputElement>(null);
  const [copiado, setCopiado] = useState<'si' | 'no' | null>(null);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(null), 4_000);
    return () => clearTimeout(t);
  }, [copiado]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado('si');
    } catch {
      // Sin permiso o sin contexto seguro: se deja seleccionado para copiarlo a mano.
      campo.current?.select();
      setCopiado('no');
    }
  };

  const total = sala.participantes.length;
  const soyAnfitrion = sala.anfitrion === estado.jugadorId;
  const anfitrion = sala.participantes.find((p) => p.id === sala.anfitrion);
  const ocupado = estado.conexion !== 'conectado' || estado.pendiente.sala;
  const motivoEmpezar =
    total < minJugadores
      ? `Para empezar hacen falta al menos ${minJugadores} participantes. Comparte el enlace o añade un bot.`
      : null;
  const motivoBot = total >= maxJugadores ? `La sala está completa: sois ${maxJugadores}.` : null;

  return (
    <Lamina>
      <h1 className="text-lg font-bold text-tinta-2">
        Código de la partida
        <span className="block text-6xl leading-none font-black tracking-[0.08em] text-tinta">
          {sala.codigo}
        </span>
      </h1>
      <label htmlFor="enlace" className="mt-4 block font-bold">
        Enlace para invitar
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="enlace"
          ref={campo}
          readOnly
          value={enlace}
          onFocus={(e) => e.target.select()}
          className="campo min-w-0 flex-1"
        />
        <button type="button" className="boton shrink-0" onClick={copiar}>
          Copiar
        </button>
      </div>
      <p role="status" className="min-h-6 text-base">
        {copiado === 'si' && 'Enlace copiado.'}
        {copiado === 'no' && 'No se ha podido copiar. Está seleccionado: cópialo a mano.'}
      </p>

      <h2 className="mt-2 text-xl font-black">
        {plural(total, 'participante', 'participantes')} de {maxJugadores}
      </h2>
      <ol className="mt-1 border-b border-tinta">
        {Array.from({ length: maxJugadores }, (_, i) => {
          const p = sala.participantes[i];
          return (
            <li key={p?.id ?? i} className="flex min-h-11 items-center gap-3 border-t border-linea">
              <span className="w-5 text-center font-black text-tinta-2" aria-hidden="true">
                {i + 1}
              </span>
              {p ? (
                <>
                  <b className="truncate text-lg">{p.apodo}</b>
                  <span className="ml-auto shrink-0 text-tinta-2">
                    {[
                      p.id === estado.jugadorId && 'tú',
                      p.id === sala.anfitrion && 'anfitrión',
                      p.esBot && 'Bot',
                      !p.esBot && !p.conectado && 'sin conexión',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              ) : (
                <span className="text-tinta-2">Sitio libre</span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-base text-tinta-2">
        Los colores y el orden de turno se sortean al empezar.
      </p>

      {soyAnfitrion ? (
        <div className="mt-4 grid gap-2">
          <button
            type="button"
            className="boton"
            disabled={ocupado || motivoBot !== null}
            aria-describedby={motivoBot ? 'motivo-bot' : undefined}
            onClick={() => cliente.anadirBot()}
          >
            Añadir un bot
          </button>
          {motivoBot && (
            <p id="motivo-bot" className="text-base">
              {motivoBot}
            </p>
          )}
          <button
            type="button"
            className="boton boton-principal"
            disabled={ocupado || motivoEmpezar !== null}
            aria-describedby={motivoEmpezar ? 'motivo-empezar' : undefined}
            onClick={() => cliente.empezar()}
          >
            Empezar la partida
          </button>
          {motivoEmpezar && (
            <p id="motivo-empezar" className="text-base">
              {motivoEmpezar}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 border-l-4 border-magenta bg-magenta-3 px-3 py-2">
          Esperando a que <b>{anfitrion?.apodo ?? 'el anfitrión'}</b> empiece. Solo el anfitrión
          puede hacerlo.
        </p>
      )}
    </Lamina>
  );
}
