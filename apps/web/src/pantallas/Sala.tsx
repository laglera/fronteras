import { BALANCE, plazasNecesarias, RUTAS, type Participante } from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import { EtiquetaBot } from '../jugadores';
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
  const total = sala.participantes.length;
  const soyAnfitrion = sala.anfitrion === estado.jugadorId;
  const anfitrion = sala.participantes.find((p) => p.id === sala.anfitrion);
  const ocupado = estado.conexion !== 'conectado' || estado.pendiente.sala;
  const faltan = minJugadores - total;
  const puestosDeBot = plazasNecesarias(total) - total;

  return (
    <Lamina>
      <h1 className="text-lg text-niebla">
        Código de la partida
        <span className="mt-1 block text-[64px] leading-none font-bold tracking-[0.02em] text-white estrecha:text-[52px]">
          {sala.codigo}
        </span>
      </h1>
      <Invitar codigo={sala.codigo} />

      <h2 className="mt-6 text-xl font-bold">
        {plural(total, 'participante', 'participantes')} de {maxJugadores}
      </h2>
      <ol className="mt-2 grid gap-2">
        {Array.from({ length: maxJugadores }, (_, i) => {
          const p = sala.participantes[i];
          if (p)
            return (
              <Sitio
                key={p.id}
                participante={p}
                yo={p.id === estado.jugadorId}
                anfitrion={p.id === sala.anfitrion}
                alQuitar={soyAnfitrion && p.esBot ? () => cliente.quitarBot(p.id) : undefined}
                ocupado={ocupado}
              />
            );
          const paraBot = total >= minJugadores && i < total + puestosDeBot;
          return (
            <li
              key={i}
              className="flex min-h-13 items-center justify-between gap-3 rounded-[6px] border border-dashed border-acero-2 px-4 text-niebla"
            >
              {paraBot ? 'Lo ocupará un bot' : 'Sitio libre'}
              {paraBot && <EtiquetaBot />}
            </li>
          );
        })}
      </ol>
      {total >= minJugadores && puestosDeBot > 0 && (
        <p className="mt-3 text-niebla">
          Se juega con 2 o con 4. Con {total} participantes,{' '}
          <b className="text-white">un bot ocupará el cuarto puesto</b> al empezar.
        </p>
      )}
      <p className="mt-3 text-niebla">El color y el orden de turno se sortean al empezar.</p>

      <div className="mt-6 grid gap-4 ancha:mt-auto ancha:pt-6">
        {soyAnfitrion ? (
          <>
            {total < maxJugadores && (
              <button
                type="button"
                className="boton boton-acero h-13 text-lg"
                disabled={ocupado}
                onClick={() => cliente.anadirBot()}
              >
                Añadir un bot
              </button>
            )}
            {faltan > 0 && (
              <p id="motivo-empezar">
                {faltan === 1 ? 'Falta 1 participante' : `Faltan ${faltan} participantes`}: comparte
                el enlace o añade un bot.
              </p>
            )}
            <button
              type="button"
              className="boton boton-brasa h-14.5 text-xl"
              disabled={ocupado || faltan > 0}
              aria-describedby={faltan > 0 ? 'motivo-empezar' : undefined}
              onClick={() => cliente.empezar()}
            >
              Empezar la partida
            </button>
          </>
        ) : (
          <p className="rounded-[6px] bg-noche-2 px-4 py-3 text-lg" role="status">
            <b>{anfitrion?.apodo ?? 'El anfitrión'}</b> empezará la partida cuando estéis todos.
          </p>
        )}
      </div>
    </Lamina>
  );
}

function Sitio(props: {
  participante: Participante;
  yo: boolean;
  anfitrion: boolean;
  alQuitar?: () => void;
  ocupado: boolean;
}) {
  const { participante: p, yo, anfitrion, alQuitar, ocupado } = props;
  const notas = [yo && 'tú', anfitrion && 'anfitrión', !p.esBot && !p.conectado && 'sin conexión']
    .filter(Boolean)
    .join(', ');
  return (
    <li className="flex min-h-13 items-center gap-2.5 rounded-[6px] bg-noche-2 pl-4 text-lg">
      <b className="min-w-0 truncate">{p.apodo}</b>
      {p.esBot && <EtiquetaBot />}
      {notas && <span className="shrink-0 text-base text-niebla">{notas}</span>}
      {alQuitar && (
        <button
          type="button"
          className="boton ml-auto h-13 shrink-0 text-base"
          aria-label={`Quitar a ${p.apodo}`}
          disabled={ocupado}
          onClick={alQuitar}
        >
          Quitar
        </button>
      )}
    </li>
  );
}

function Invitar({ codigo }: { codigo: string }) {
  const enlace = new URL(RUTAS.enlacePartida(codigo), window.location.origin).toString();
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

  return (
    <div className="mt-5">
      <label htmlFor="enlace" className="block text-[17px]">
        Enlace para invitar
      </label>
      <div className="mt-1.5 flex gap-2.5">
        <input
          id="enlace"
          ref={campo}
          readOnly
          value={enlace}
          onFocus={(e) => e.target.select()}
          className="campo min-w-0 flex-1 text-base"
        />
        <button
          type="button"
          className="boton boton-acero h-13 min-w-26 shrink-0 text-lg"
          onClick={copiar}
        >
          {copiado === 'si' ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <p role="status" className={copiado === 'no' ? 'mt-1.5' : 'sr-only'}>
        {copiado === 'si' && 'Enlace copiado.'}
        {copiado === 'no' && 'No se ha podido copiar. Está seleccionado: cópialo a mano.'}
      </p>
    </div>
  );
}
