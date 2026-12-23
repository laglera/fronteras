import { BALANCE, MAPA, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import { faltanTropas, seQuedara, tropas } from '../textos';
import { BotonSeguro } from './BotonSeguro';
import { Cantidad } from './Cantidad';
import { IconoCerrar } from './Iconos';
import { motivoSinAtaque, motivoSinReclutar, socioDe, tropasLibres } from './ordenes';
import { problemaDe } from './problemas';
import { fraseAtaque, porcentaje } from './pronostico';
import type { Orden, Turno } from './useTurno';

interface Props {
  vista: VistaPartida;
  turno: Turno;
  orden: Orden;
  detallesAbiertos: boolean;
  alVerDetalles: () => void;
  alVerPactos: () => void;
}

const { oroPorTropa } = BALANCE.reclutar;
const { oroPorNivel, nivelMaximo } = BALANCE.fortificar;
const deOro = (n: number) => `${n * oroPorTropa} de oro`;

/** Territorio del que habla la tarjeta: junto a él se pone. */
export const territorioDe = (orden: Orden): TerritorioId =>
  orden.tipo === 'mover' ? (orden.destino ?? orden.origen) : orden.id;

/** Todo lo que se puede hacer con el territorio tocado, con su precio y su consecuencia. */
export function Tarjeta(p: Props) {
  const { vista, turno, orden } = p;
  const id = territorioDe(orden);
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const problema = problemaDe(vista, id);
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
              {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : dueno.apodo}
            </span>
            {dueno?.esBot && <EtiquetaBot />}
            <span className="whitespace-nowrap">· {tropas(t.tropas)}</span>
          </p>
        </div>
        <button
          type="button"
          className="boton -mt-1 min-h-11 shrink-0 px-3 text-[15px]"
          aria-expanded={p.detallesAbiertos}
          onClick={p.alVerDetalles}
        >
          Detalles
        </button>
        <button
          type="button"
          className="boton -mt-1 -mr-1 size-11 shrink-0 px-0"
          aria-label="Cerrar la tarjeta"
          onClick={turno.soltar}
        >
          <IconoCerrar />
        </button>
      </header>
      {orden.tipo === 'propio' && (
        <Propio vista={vista} turno={turno} orden={orden} problema={problema} />
      )}
      {orden.tipo === 'atacar' && (
        <Atacar vista={vista} turno={turno} orden={orden} />
      )}
      {orden.tipo === 'mover' && <Mover vista={vista} turno={turno} orden={orden} />}
      {orden.tipo === 'ajeno' && (
        <>
          <p className="frase">{motivoSinAtaque(vista, turno.opciones, id)}</p>
          {socioDe(vista, id) && (
            <div className="fila">
              <button type="button" className="boton flex-1 px-3 text-ocaso" onClick={p.alVerPactos}>
                Romper el pacto…
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface Parte<T extends Orden['tipo']> {
  vista: VistaPartida;
  turno: Turno;
  orden: Extract<Orden, { tipo: T }>;
}

function Propio({
  vista,
  turno,
  orden: { id, maximo },
  problema,
}: Parte<'propio'> & { problema: string | null }) {
  const { cantidad, ocupado, opciones } = turno;
  const t = vista.territorios[id];
  const o = opciones.get(id)!;
  const oro = jugadorDe(vista, vista.yo)?.oro ?? 0;
  const falta = oroPorNivel - oro;
  const ataca = o.atacar.destinos.some(({ motivo }) => !motivo);
  return (
    <>
      {problema ? (
        <p className="frase text-ocaso">{problema}.</p>
      ) : (
        <p className="frase">
          {ataca ? 'Para atacar desde aquí, toca un vecino.' : 'Desde aquí no hay ataques ahora.'}
        </p>
      )}
      {maximo > 0 ? (
        <div className="fila">
          <Cantidad
            etiqueta="Tropas que reclutas"
            valor={cantidad}
            maximo={maximo}
            pie={`máximo ${maximo}`}
            alCambiar={turno.alCantidad}
          />
          <BotonSeguro
            asunto={`reclutar-${id}-${t.reclutadasEsteTurno}`}
            ocupado={ocupado}
            className="boton-brasa flex-1 px-2"
            alPulsar={() => turno.reclutar(id, cantidad)}
          >
            <span>
              Reclutar {cantidad}
              <Precio>{deOro(cantidad)}</Precio>
            </span>
          </BotonSeguro>
        </div>
      ) : (
        <p className="dato text-[15px] leading-5 text-niebla">{motivoSinReclutar(opciones, id)}</p>
      )}
      <div className="fila">
        <BotonSeguro
          asunto={`mover-${id}`}
          ocupado={ocupado || o.mover.motivo !== null}
          className="flex-1 px-2"
          alPulsar={() => turno.empezarAMover(id)}
        >
          <span>
            Mover tropas
            <Precio>
              {!o.mover.motivo
                ? `${o.mover.maximo} ${o.mover.maximo === 1 ? 'libre' : 'libres'}`
                : tropasLibres(vista, id) > 0
                  ? 'nada tuyo al lado'
                  : 'ninguna libre'}
            </Precio>
          </span>
        </BotonSeguro>
        <BotonSeguro
          asunto={`fortificar-${id}-${t.fortificacion}`}
          ocupado={ocupado || o.fortificar.motivo !== null}
          className="flex-1 px-2"
          alPulsar={() => turno.fortificar(id)}
        >
          <span>
            Fortificar
            <Precio>
              {t.fortificacion >= nivelMaximo
                ? 'ya al máximo'
                : falta > 0
                  ? `faltan ${falta} de oro`
                  : `${oroPorNivel} de oro`}
            </Precio>
          </span>
        </BotonSeguro>
      </div>
    </>
  );
}

/** Segunda línea de un botón: lo que cuesta o por qué no se puede. */
const Precio = ({ children }: { children: ReactNode }) => (
  <>
    {' '}
    <span className="block text-[13px] leading-4 font-normal">{children}</span>
  </>
);

function Atacar({ vista, turno, orden }: Parte<'atacar'>) {
  const consultas = useConsultas();
  const { plan, planes, id, maximo } = orden;
  const { cantidad, ocupado } = turno;
  const { origen, alcance, reclutar, seguras, libres } = plan;
  const { nombre } = MAPA[origen];
  const eligiendo = alcance === 'ya' || alcance === 'suerte';
  const c = eligiendo
    ? consultas.vistaPreviaCombate(vista, vista.yo, { origen, destino: id, tropas: cantidad })
    : null;
  const previa = c?.ok ? c.previa : null;
  const faltan = faltanTropas(seguras - libres);
  const t = vista.territorios[origen];
  const enviadas = eligiendo ? cantidad : plan.tropas;
  const quedan = t.tropas + (alcance === 'reclutando' ? reclutar : 0) - enviadas;
  const descuida = alcance !== 'no' && quedan < t.guarnicion;

  const atacarYa = plan.previa && !eligiendo && (
    <BotonSeguro
      asunto="atacar-ya"
      ocupado={ocupado}
      className="flex-1 px-2"
      alPulsar={() => turno.atacar(plan, libres)}
    >
      <span>
        Atacar con {libres}
        <Precio>
          {plan.previa.ocupacion === 'posible'
            ? `${porcentaje(plan.previa)} % de conquistar`
            : 'sin conquistar'}
        </Precio>
      </span>
    </BotonSeguro>
  );

  return (
    <>
      <p className="frase" aria-live="polite">
        {previa
          ? fraseAtaque(previa, id)
          : alcance === 'reclutando'
            ? `${faltan}, pero puedes reclutar${reclutar === 1 ? 'la' : 'las'} ahora.`
            : reclutar
              ? `${faltan} y ahí ahora solo puedes reclutar ${reclutar}.`
              : `${faltan} y ahí ahora no puedes reclutar.`}
        {descuida && (
          <span className="block text-[15px] leading-5 font-normal text-ocaso">
            {seQuedara(origen)} con {tropas(quedan)}: hacen falta {t.guarnicion} para mantener el control.
          </span>
        )}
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
                  {MAPA[otro.origen].nombre} ({otro.libres})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="min-w-0 flex-1 basis-32 text-[15px] leading-5 text-niebla">
            Desde <b className="text-white">{nombre}</b>
          </p>
        )}
        {eligiendo && (
          <Cantidad
            etiqueta="Tropas que envías"
            valor={cantidad}
            maximo={maximo}
            alCambiar={turno.alCantidad}
          />
        )}
      </div>
      <div className="fila">
        {atacarYa}
        {eligiendo ? (
          <BotonSeguro
            asunto={`atacar-${origen}-${id}`}
            ocupado={ocupado || !previa}
            className="boton-fuego flex-[2] text-lg"
            alPulsar={() => turno.atacar(plan, cantidad)}
          >
            Atacar con {cantidad}
          </BotonSeguro>
        ) : alcance === 'reclutando' ? (
          <BotonSeguro
            asunto={`reclutar-atacar-${origen}-${id}`}
            ocupado={ocupado}
            className="boton-fuego flex-[2] px-2"
            alPulsar={() => turno.reclutarYAtacar(plan)}
          >
            <span>
              Reclutar {reclutar} y atacar
              <Precio>{deOro(reclutar)}</Precio>
            </span>
          </BotonSeguro>
        ) : (
          reclutar > 0 && (
            <BotonSeguro
              asunto={`reclutar-${origen}-${t.reclutadasEsteTurno}`}
              ocupado={ocupado}
              className="boton-brasa flex-[2] px-2"
              alPulsar={() => turno.reclutar(origen, reclutar)}
            >
              <span>
                Reclutar {reclutar}
                <Precio>{deOro(reclutar)}</Precio>
              </span>
            </BotonSeguro>
          )
        )}
      </div>
    </>
  );
}

function Mover({ vista, turno, orden: { origen, destino, maximo } }: Parte<'mover'>) {
  const { cantidad, ocupado } = turno;
  if (!destino) return <p className="frase">Toca en el mapa adónde van las tropas.</p>;
  const t = vista.territorios[origen];
  const quedan = t.tropas - cantidad;
  return (
    <>
      <p className="frase">
        {cantidad === 1 ? 'Llegará' : 'Llegarán'} {tropas(cantidad)} desde {MAPA[origen].nombre}.
        <span
          className={`block text-[15px] leading-5 font-normal ${quedan < t.guarnicion ? 'text-ocaso' : 'text-niebla'}`}
        >
          {quedan < t.guarnicion
            ? `${seQuedara(origen)} con ${tropas(quedan)}: hacen falta ${t.guarnicion} para mantener el control.`
            : 'No podrán hacer nada más en este turno.'}
        </span>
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
          className="boton-brasa flex-1 text-lg"
          alPulsar={() => turno.mover(origen, destino)}
        >
          Mover {cantidad}
        </BotonSeguro>
      </div>
    </>
  );
}
