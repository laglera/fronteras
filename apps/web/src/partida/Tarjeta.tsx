import { MAPA, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { useEffect, useRef } from 'react';
import { EtiquetaBot, jugadorDe, nombreCorto, Simbolo } from '../jugadores';
import { faltanTropas, tropas } from '../textos';
import { BotonSeguro } from './BotonSeguro';
import { Cantidad } from './Cantidad';
import { IconoCerrar } from './Iconos';
import { alcanza, aliadoEn, planesDesde } from './ordenes';
import type { Orden, Turno } from './useTurno';

interface Props {
  vista: VistaPartida;
  turno: Turno;
  orden: Orden;
  alVerAlianzas: () => void;
}

/** Territorio del que habla la tarjeta: junto a él se pone. */
export const territorioDe = (orden: Orden): TerritorioId =>
  orden.tipo === 'mover' ? (orden.destino ?? orden.origen) : orden.id;

/** Todo lo que se puede hacer con el territorio tocado, con su precio y su consecuencia. */
export function Tarjeta({ vista, turno, orden, alVerAlianzas }: Props) {
  const id = territorioDe(orden);
  const dueno = jugadorDe(vista, vista.territorios[id].dueno);
  const caja = useRef<HTMLElement>(null);
  useEffect(() => {
    // Quien elige el territorio con el teclado sigue en la tarjeta. El ratón y el dedo, en el mapa.
    const activo = document.activeElement;
    if (activo?.matches('[data-territorio]:focus-visible')) caja.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <section
      ref={caja}
      tabIndex={-1}
      aria-label={`Órdenes en ${MAPA[id].nombre}`}
      className="tarjeta"
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[21px] leading-6 font-bold">{MAPA[id].nombre}</h3>
          <p className="flex min-w-0 items-center gap-1.5 text-[15px] leading-5 text-niebla">
            {dueno && <Simbolo asiento={dueno.asiento} tamano={14} />}
            <span className="truncate">
              {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : nombreCorto(dueno)}
            </span>
            {dueno?.esBot && <EtiquetaBot />}
            <span className="whitespace-nowrap">
              · {tropas(vista.territorios[id].tropas)} · {MAPA[id].poblacion} de población
            </span>
          </p>
        </div>
        <button
          type="button"
          className="boton -mt-1 -mr-1 size-11 shrink-0 px-0"
          aria-label="Cerrar la tarjeta"
          onClick={turno.soltar}
        >
          <IconoCerrar />
        </button>
      </header>
      {orden.tipo === 'propio' && <Propio vista={vista} turno={turno} orden={orden} />}
      {orden.tipo === 'atacar' && <Atacar vista={vista} turno={turno} orden={orden} />}
      {orden.tipo === 'mover' && <Mover turno={turno} orden={orden} />}
      {orden.tipo === 'ajeno' && <Ajeno vista={vista} id={id} alVerAlianzas={alVerAlianzas} />}
    </section>
  );
}

interface Parte<T extends Orden['tipo']> {
  turno: Turno;
  orden: Extract<Orden, { tipo: T }>;
}

function Propio({
  vista,
  turno,
  orden: { id, maximo },
}: Parte<'propio'> & { vista: VistaPartida }) {
  const { cantidad, ocupado, opciones } = turno;
  const { mover, atacar } = opciones.get(id)!;
  const { poblacion } = MAPA[id];
  const libres = Math.max(mover.maximo, atacar.maximo);
  const ataca = planesDesde(opciones, id).some(alcanza);
  const { agotadas } = vista.territorios[id];
  return (
    <>
      <p className="frase">
        {libres
          ? `${libres === 1 ? 'Puede' : 'Pueden'} salir ${ataca ? libres : tropas(libres)}.`
          : 'De aquí no puede salir ninguna tropa ahora.'}
        {ataca && ' Para atacar, toca lo que brille.'}
        <span className="nota">
          {agotadas
            ? `${agotadas === 1 ? '1 acaba de llegar y descansa' : `${agotadas} acaban de llegar y descansan`} hasta tu próximo turno.`
            : `Aquí siempre ${poblacion === 1 ? 'se queda 1, por' : `se quedan ${poblacion}, tantas como`} su población.`}
        </span>
      </p>
      {maximo > 0 && (
        <div className="fila">
          <Cantidad
            etiqueta="Tropas que colocas"
            valor={cantidad}
            maximo={maximo}
            alCambiar={turno.alCantidad}
          />
          <BotonSeguro
            asunto={`colocar-${id}-${maximo}`}
            ocupado={ocupado}
            className="boton-brasa flex-1 px-2 text-lg"
            alPulsar={() => turno.colocar(id)}
          >
            Colocar {cantidad}
          </BotonSeguro>
        </div>
      )}
      {!mover.motivo && (
        <div className="fila">
          <BotonSeguro
            asunto={`mover-${id}`}
            ocupado={ocupado}
            className="flex-1 px-2"
            alPulsar={() => turno.empezarAMover(id)}
          >
            <span>
              Mover tropas a otro territorio tuyo
              <span className="block text-[15px] leading-4.5 font-normal text-niebla">
                Al llegar descansan: este turno ya no atacan
              </span>
            </span>
          </BotonSeguro>
        </div>
      )}
    </>
  );
}

function Atacar({ vista, turno, orden }: Parte<'atacar'> & { vista: VistaPartida }) {
  const { plan, planes, id } = orden;
  const { cantidad, ocupado, porColocar } = turno;
  const { origen, coste, libres, maximo } = plan;
  const puede = alcanza(plan);
  const { tropas: defienden } = vista.territorios[id];
  const { poblacion } = MAPA[id];
  const quedan = cantidad - defienden;
  const colocar = Math.max(0, cantidad - libres);
  // De dónde sale el máximo: las demás se quedan por su población o descansan.
  const salen = `${libres === 1 ? 'puede salir 1' : `pueden salir ${libres}`}${porColocar ? `, y te ${porColocar === 1 ? 'queda 1' : `quedan ${porColocar}`} por colocar` : ''}.`;
  return (
    <>
      <p className="frase" aria-live="polite">
        {puede
          ? `Cuesta ${coste}: ${defienden} por sus tropas y ${poblacion} por su población.`
          : `${faltanTropas(coste - maximo)}: cuesta ${coste} y desde ${MAPA[origen].nombre} puedes enviar ${maximo}.`}
        <span className="nota">
          {puede
            ? `Pierdes ${defienden} y ${quedan === 1 ? 'queda 1 allí, que este turno descansa' : `quedan ${quedan} allí, que este turno descansan`}.`
            : porColocar
              ? 'Ya cuenta las que te quedan por colocar.'
              : 'En tu próximo turno recibirás más tropas.'}
        </span>
      </p>
      <div className="fila">
        {planes.length > 1 ? (
          <label className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-[15px] estrecha:basis-28 estrecha:gap-1.5">
            Desde
            <select
              value={origen}
              disabled={ocupado}
              onChange={(e) => turno.atacarDesde(e.target.value as TerritorioId)}
              className="min-h-11 min-w-0 flex-1 rounded-[6px] bg-noche-3 px-2 font-bold"
            >
              {planes.map((otro) => (
                <option key={otro.origen} value={otro.origen}>
                  {MAPA[otro.origen].nombre} (pueden salir {otro.libres})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="min-w-0 flex-1 basis-32 text-[15px] leading-5 text-niebla">
            Desde <b className="text-white">{MAPA[origen].nombre}</b>
            {puede && `: ${salen}`}
          </p>
        )}
      </div>
      {puede && (
        <div className="fila">
          {maximo > coste && (
            <Cantidad
              etiqueta="Tropas que envías"
              valor={cantidad}
              minimo={coste}
              maximo={maximo}
              alCambiar={turno.alCantidad}
            />
          )}
          <BotonSeguro
            asunto={`conquistar-${origen}-${id}`}
            ocupado={ocupado}
            className="boton-fuego min-h-12 flex-1 px-2 text-lg"
            alPulsar={() => turno.conquistar(plan)}
          >
            {colocar ? `Colocar ${colocar} y conquistar` : 'Conquistar'}
          </BotonSeguro>
        </div>
      )}
    </>
  );
}

function Ajeno({
  vista,
  id,
  alVerAlianzas,
}: {
  vista: VistaPartida;
  id: TerritorioId;
  alVerAlianzas: () => void;
}) {
  const aliado = aliadoEn(vista, id);
  if (!aliado) return <p className="frase">No tienes ningún territorio al lado.</p>;
  return (
    <>
      <p className="frase">Tienes una alianza con {aliado.apodo}: no podéis atacaros.</p>
      <div className="fila">
        <button type="button" className="boton flex-1 px-3" onClick={alVerAlianzas}>
          Ver la alianza
        </button>
      </div>
    </>
  );
}

function Mover({ turno, orden: { origen, destino, maximo } }: Parte<'mover'>) {
  const { cantidad, ocupado } = turno;
  if (!destino) return (
      <p className="frase">
        Toca en el mapa adónde van las tropas.
        <span className="nota">Al llegar descansan: este turno ya no atacan.</span>
      </p>
    );
  return (
    <>
      <p className="frase">
        {cantidad === 1 ? 'Llegará' : 'Llegarán'} {tropas(cantidad)} desde {MAPA[origen].nombre}.
        <span className="nota">Descansarán allí hasta tu próximo turno.</span>
      </p>
      <div className="fila">
        <Cantidad
          etiqueta="Tropas que se mueven"
          valor={cantidad}
          maximo={maximo}
          alCambiar={turno.alCantidad}
        />
        <BotonSeguro
          asunto={`mover-${origen}-${destino}`}
          ocupado={ocupado}
          className="boton-brasa flex-1 px-2 text-lg"
          alPulsar={() => turno.mover(origen, destino)}
        >
          Mover {cantidad}
        </BotonSeguro>
      </div>
    </>
  );
}
