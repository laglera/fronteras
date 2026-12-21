import {
  BALANCE,
  MAPA,
  type Accion,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe, Simbolo } from '../jugadores';
import { plural, tropas } from '../textos';
import { Ataque } from './Ataque';
import { Cantidad } from './Cantidad';
import type { Orden } from './orden';
import { Fila, Mensaje } from './Piezas';

export interface PropsOrden {
  vista: VistaPartida;
  id: TerritorioId;
  opciones: OpcionesTerritorio;
  orden: Orden;
  alOrdenar: (orden: Orden | null) => void;
  alEnviar: (accion: Accion) => void;
  alVerCalculo: () => void;
  ocupado: boolean;
}

const CLASE_CONFIRMAR =
  'boton boton-claro h-16 min-w-34 text-[22px] estrecha:h-13 estrecha:w-full';

/** Panel de la orden que se está preparando. */
export function OrdenEnCurso(props: PropsOrden) {
  const { orden, opciones, id } = props;
  switch (orden.tipo) {
    case 'reclutar':
      return <Reclutar {...props} />;
    case 'fortificar':
      return <Fortificar {...props} />;
    case 'mover':
      return orden.destino ? (
        <Mover {...props} destino={orden.destino} />
      ) : (
        <ElegirDestino
          {...props}
          titulo={`¿Adónde van las tropas de ${MAPA[id].nombre}?`}
          destinos={opciones.mover.destinos}
        />
      );
    case 'atacar':
      return orden.destino ? (
        <Ataque {...props} origen={id} destino={orden.destino} opciones={opciones.atacar} />
      ) : (
        <ElegirDestino
          {...props}
          titulo={`¿A quién atacas desde ${MAPA[id].nombre}?`}
          destinos={opciones.atacar.destinos.filter((d) => !d.motivo).map((d) => d.territorio)}
        />
      );
  }
}

function ElegirDestino(p: PropsOrden & { titulo: string; destinos: readonly TerritorioId[] }) {
  const { vista, orden, opciones } = p;
  const imposibles = orden.tipo === 'atacar' ? opciones.atacar.destinos.filter((d) => d.motivo) : [];
  return (
    <Fila>
      <Mensaje titulo={p.titulo}>
        Elige en el mapa o aquí.
        {imposibles.map(({ territorio, motivo }) => (
          <span key={territorio} className="block text-base">
            {MAPA[territorio].nombre}: {motivo?.mensaje}
          </span>
        ))}
      </Mensaje>
      <div className="flex max-w-180 flex-wrap gap-2">
        {p.destinos.map((id) => {
          const dueno = jugadorDe(vista, vista.territorios[id].dueno);
          return (
            <button
              key={id}
              type="button"
              className="boton px-4"
              onClick={() => p.alOrdenar({ ...orden, destino: id })}
            >
              {dueno && <Simbolo asiento={dueno.asiento} tamano={18} />}
              {MAPA[id].nombre}
              <span className="font-normal text-niebla">{vista.territorios[id].tropas}</span>
            </button>
          );
        })}
      </div>
    </Fila>
  );
}

function Reclutar({ vista, id, opciones, orden, alOrdenar, alEnviar, ocupado }: PropsOrden) {
  const { maximo } = opciones.reclutar;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  const { oroPorTropa, divisorPoblacion } = BALANCE.reclutar;
  const oro = jugadorDe(vista, vista.yo)?.oro ?? 0;
  const coste = cantidad * oroPorTropa;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ocupado) alEnviar({ tipo: 'reclutar', territorio: id, tropas: cantidad });
      }}
    >
      <Fila>
        <Cantidad
          etiqueta="Tropas nuevas"
          valor={cantidad}
          maximo={maximo}
          alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
        />
        <Mensaje titulo={`${tropas(cantidad)} por ${coste} de oro`}>
          Salen de la población de {MAPA[id].nombre}, que pierde{' '}
          {plural(Math.ceil(cantidad / divisorPoblacion), 'habitante', 'habitantes')}. Pueden actuar
          en este turno. Te {oro - coste === 1 ? 'queda' : 'quedan'} {oro - coste} de oro.
        </Mensaje>
        <button className={CLASE_CONFIRMAR} disabled={ocupado}>
          Reclutar
        </button>
      </Fila>
    </form>
  );
}

function Fortificar({ vista, id, opciones, alEnviar, ocupado }: PropsOrden) {
  const nivel = vista.territorios[id].fortificacion + 1;
  return (
    <Fila>
      <Mensaje titulo={`Fortificar ${MAPA[id].nombre} por ${opciones.fortificar.coste} de oro`}>
        Sube al nivel {nivel} de {BALANCE.fortificar.nivelMaximo}. Cada nivel aumenta su defensa un{' '}
        {Math.round(BALANCE.combate.defensaPorFortificacion * 100)} %. Si lo pierdes, quien lo ocupe
        conserva parte de la obra.
      </Mensaje>
      <button
        type="button"
        className={CLASE_CONFIRMAR}
        disabled={ocupado}
        onClick={() => alEnviar({ tipo: 'fortificar', territorio: id })}
      >
        Fortificar
      </button>
    </Fila>
  );
}

function Mover(p: PropsOrden & { destino: TerritorioId }) {
  const { vista, id, destino, opciones, orden, alOrdenar, alEnviar, ocupado } = p;
  const { maximo } = opciones.mover;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  const quedan = vista.territorios[id].tropas - cantidad;
  const faltan = vista.territorios[id].guarnicion - quedan;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ocupado) alEnviar({ tipo: 'mover', origen: id, destino, tropas: cantidad });
      }}
    >
      <Fila>
        <Cantidad
          etiqueta="Tropas que se mueven"
          valor={cantidad}
          maximo={maximo}
          alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
        />
        <Mensaje titulo={`${tropas(cantidad)} a ${MAPA[destino].nombre}`}>
          Llegan agotadas: defienden, pero no actúan hasta tu próximo turno. En {MAPA[id].nombre}{' '}
          {quedan === 1 ? 'queda' : 'quedan'} {quedan}
          {faltan > 0 && (
            <b className="text-ocaso">
              , {faltan} menos de lo que exige su población: perderá lealtad si sigue así
            </b>
          )}
          .
        </Mensaje>
        <button className={CLASE_CONFIRMAR} disabled={ocupado}>
          Mover
        </button>
      </Fila>
    </form>
  );
}
