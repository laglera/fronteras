import type { VistaPartida } from '@fronteras/shared';
import type { ReactNode, Ref } from 'react';
import { jugadorDe, Simbolo } from '../jugadores';
import { BarraInferior } from './BarraInferior';
import { BotonSeguro } from './BotonSeguro';
import { fraseDe } from './guia';
import type { Turno } from './useTurno';

interface Props {
  ref: Ref<HTMLElement>;
  textoRef: Ref<HTMLDivElement>;
  vista: VistaPartida;
  turno: Turno;
  pactos: ReactNode;
  /** En un móvil, la tarjeta del territorio tocado ocupa el sitio de la barra. */
  tarjeta: ReactNode;
}

/** La barra durante el turno propio: qué se puede hacer y el botón para terminar. */
export function BarraTurno({ vista, turno, ...p }: Props) {
  const { ocupado, dudando, alcanzables, porReclutar } = turno;
  const { titulo, detalle, grave } = fraseDe(vista, turno);
  const yo = jugadorDe(vista, vista.yo);
  const acabado = !alcanzables.size && !porReclutar;
  return (
    <BarraInferior
      ref={p.ref}
      textoRef={p.textoRef}
      tarjeta={p.tarjeta}
      pasos={
        <p className="flex min-h-9 items-center gap-2 text-[17px] estrecha:min-h-11">
          {yo && <Simbolo asiento={yo.asiento} tamano={18} />}
          Es tu turno
        </p>
      }
      titulo={titulo}
      detalle={<span className={grave ? 'text-ocaso' : ''}>{detalle}</span>}
      pactos={p.pactos}
      secundario={
        dudando && (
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
