import { MAPA, type VistaPartida } from '@fronteras/shared';
import type { ReactNode, Ref } from 'react';
import { jugadorDe, Simbolo } from '../jugadores';
import { BarraInferior } from './BarraInferior';
import { BotonSeguro } from './BotonSeguro';
import { Ficha } from './Ficha';
import { RecuadroTropas } from './Recuadro';
import { consecuencia, fraseDe } from './guia';
import { centroDe } from './Rueda';
import type { Turno } from './useTurno';

interface Props {
  ref: Ref<HTMLElement>;
  textoRef: Ref<HTMLDivElement>;
  vista: VistaPartida;
  turno: Turno;
  alianzas: ReactNode;
  /** De dónde salen las tropas nuevas, hasta que se usa la primera. */
  procedencia: string | null;
}

/** La barra durante el turno propio: qué se puede hacer y el botón para terminar. */
export function BarraTurno({ vista, turno, ...p }: Props) {
  const { ocupado, dudando, alcanzables, tropasNuevas, orden, cantidad, nota } = turno;
  const { titulo, detalle, grave } = fraseDe(turno, vista, p.procedencia);
  const id = orden && centroDe(orden);
  const yo = jugadorDe(vista, vista.yo);
  const suyas = id ? turno.opciones.get(id) : undefined;
  const acabado = !alcanzables.size && !tropasNuevas;
  return (
    <BarraInferior
      ref={p.ref}
      textoRef={p.textoRef}
      pasos={
        <p className="flex min-h-9 items-center gap-2 text-[17px] estrecha:min-h-11">
          {yo && <Simbolo asiento={yo.asiento} tamano={18} />}
          Es tu turno
        </p>
      }
      titulo={id ? MAPA[id].nombre : titulo}
      detalle={
        id ? (
          <Ficha vista={vista} id={id}>
            {nota ??
              consecuencia(vista, orden, cantidad, true, suyas?.mover.maximo || suyas?.atacar.maximo)}
          </Ficha>
        ) : (
          <span className={grave ? 'text-ocaso' : ''}>{detalle}</span>
        )
      }
      alianzas={p.alianzas}
      recuadro={
        yo && (
          <RecuadroTropas
            asiento={yo.asiento}
            tropas={tropasNuevas}
            senalado={dudando}
            pulsado={turno.poniendo}
            alPulsar={turno.ponerTropas}
          />
        )
      }
      secundario={
        (orden && !id) || turno.poniendo ? (
          <button type="button" className="boton px-2 text-[17px]" onClick={turno.retroceder}>
            Volver
          </button>
        ) : dudando && (
          <BotonSeguro
            asunto="terminar-igualmente"
            ocupado={ocupado}
            className="px-1.5 text-[17px] estrecha:text-base estrecha:leading-[18px]"
            alPulsar={turno.terminar}
          >
            Terminar igualmente
          </BotonSeguro>
        )
      }
      principal={
        <BotonSeguro
          asunto={dudando ? 'seguir' : 'terminar'}
          ocupado={ocupado}
          className={`${acabado ? 'boton-brasa' : 'boton-claro'} px-3 text-[21px] estrecha:text-[18px]`}
          alPulsar={dudando ? turno.soltar : turno.terminar}
        >
          {dudando ? 'Seguir jugando' : 'Terminar turno'}
        </BotonSeguro>
      }
    />
  );
}
