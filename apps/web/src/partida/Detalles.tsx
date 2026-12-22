import {
  BALANCE,
  MAPA,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { NOMBRE_TERRENO, plural } from '../textos';
import { Calculo } from './Calculo';
import { problemaDe } from './problemas';

interface Props {
  vista: VistaPartida;
  id: TerritorioId;
  /** El ataque que se está preparando contra este territorio. */
  previa: VistaPreviaCombate | null;
}

const { lealtad, combate, fortificar } = BALANCE;

/** Todo lo que se sabe de un territorio, con lo que significa cada dato. */
export function Detalles({ vista, id, previa }: Props) {
  const t = vista.territorios[id];
  const { terreno, poblacionMaxima } = MAPA[id];
  const { defensa, comida } = BALANCE.terreno[terreno];
  const dueno = jugadorDe(vista, t.dueno);
  const problema = problemaDe(vista, id);
  return (
    <div className="grid gap-5">
      <div>
        <p className="flex items-center gap-2 text-lg">
          {dueno ? (
            <>
              <Simbolo asiento={dueno.asiento} />
              <b className="min-w-0 truncate">{dueno.id === vista.yo ? 'Tuyo' : dueno.apodo}</b>
              {dueno.esBot && <EtiquetaBot />}
              {dueno.capital === id && <span className="text-niebla">Capital</span>}
            </>
          ) : (
            <b>Neutral</b>
          )}
        </p>
        {problema && <p className="mt-1 font-bold text-ocaso">{problema}.</p>}
      </div>
      {previa && (
        <section>
          <h3 className="mb-2 text-xl font-bold">Cálculo del ataque</h3>
          <Calculo vista={vista} destino={id} previa={previa} />
        </section>
      )}
      <dl className="grid gap-3">
        <Dato nombre="Tropas" valor={t.tropas}>
          {t.agotadas > 0
            ? `${plural(t.agotadas, 'está agotada', 'están agotadas')}: defienden, pero no actúan hasta el próximo turno.`
            : 'Atacan, defienden y controlan a la población.'}
        </Dato>
        <Dato nombre="Guarnición" valor={t.guarnicion}>
          Tropas que hacen falta para controlar a su población. Con menos, baja su lealtad.
        </Dato>
        <Dato nombre="Población" valor={`${t.poblacion} de ${poblacionMaxima}`}>
          Da oro y tropas nuevas. Cuanta más hay, más tropas pide para controlarla.
        </Dato>
        <Dato nombre="Lealtad" valor={`${t.lealtad} de ${lealtad.maxima}`}>
          Sube {lealtad.subidaConGuarnicion} por turno si hay tropas suficientes y, si no, baja{' '}
          {lealtad.bajadaSinGuarnicion}. Por debajo de {lealtad.umbralRevuelta}, se rebela.
        </Dato>
        <Dato nombre="Milicia" valor={t.milicia}>
          Habitantes que ayudan a defenderlo. Depende de su población y de su lealtad.
        </Dato>
        <Dato nombre="Fortificación" valor={`${t.fortificacion} de ${fortificar.nivelMaximo}`}>
          Cada nivel aumenta su defensa un {Math.round(combate.defensaPorFortificacion * 100)} %.
        </Dato>
        {t.dueno !== null && (
          <Dato nombre="Suministro" valor={t.conSuministro ? 'Sí' : 'No'}>
            Conexión con la capital de su dueño. Sin ella no recluta y ataca peor.
          </Dato>
        )}
        <Dato nombre="Terreno" valor={NOMBRE_TERRENO[terreno]}>
          Multiplica la defensa por {defensa.toLocaleString('es')} y da {comida} de comida por turno.
        </Dato>
      </dl>
    </div>
  );
}

function Dato({ nombre, valor, children }: { nombre: string; valor: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-noche-3 pb-3">
      <div className="flex items-baseline justify-between gap-4">
        <dt>{nombre}</dt>
        <dd className="text-right text-lg font-bold">{valor}</dd>
      </div>
      <dd className="text-[15px] text-niebla">{children}</dd>
    </div>
  );
}
