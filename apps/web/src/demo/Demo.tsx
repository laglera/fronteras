import { useEffect, useState } from 'react';
import { LIMITES } from '@fronteras/shared';
import { Espera } from '../pantallas/Espera';
import { Mesa } from '../pantallas/Mesa';
import type { ClienteCola, EstadoCola } from '../red/cola';
import { ClienteSimulado } from './clienteSimulado';
import { conAsiento, ESCENARIOS, type NombreEscenario } from './escenarios';

const COLA = 'cola';
type Nombre = NombreEscenario | typeof COLA;
const nombres = [...Object.keys(ESCENARIOS), COLA] as Nombre[];

/** Una cola a la que van llegando personas, sin llegar nunca a empezar. */
function colaSimulada(): ClienteCola {
  let estado: EstadoCola = {
    fase: 'esperando',
    personas: 1,
    empiezaMs: Date.now() + LIMITES.esperaColaMs,
    desfaseMs: 0,
  };
  const oyentes = new Set<() => void>();
  let llegada: ReturnType<typeof setInterval> | undefined;
  return {
    estado: () => estado,
    suscribir: (f) => {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    iniciar: () => {
      llegada = setInterval(() => {
        if (estado.fase !== 'esperando' || estado.personas === 3) return;
        estado = { ...estado, personas: estado.personas + 1 };
        for (const f of oyentes) f();
      }, 5_000);
    },
    detener: () => clearInterval(llegada),
  };
}

const [pedido = '', color = '0'] = window.location.hash.slice(1).split('-');
const inicial = (): Nombre => nombres.find((n) => n === pedido) ?? 'miTurno';

/** /demo, /demo#escenario o /demo#escenario-asiento, de 0 a 3. Solo existe en desarrollo. */
export default function Demo() {
  const [nombre, setNombre] = useState(inicial);
  const [cliente, setCliente] = useState(() => crear(inicial()));
  useEffect(() => {
    cliente.iniciar();
    return cliente.detener;
  }, [cliente]);

  const cambiar = (n: Nombre) => {
    window.history.replaceState(null, '', `#${n}`);
    setNombre(n);
    setCliente(crear(n));
  };

  return (
    <>
      {nombre === COLA ? <DemoCola /> : <Mesa key={nombre} cliente={cliente} />}
      <details className="fixed top-1/2 left-0 z-50 -translate-y-1/2 rounded-r-[6px] bg-white p-2 text-sm text-noche">
        <summary className="px-1">Demo</summary>
        <div className="mt-2 grid gap-2">
          <label htmlFor="escenario" className="font-bold">
            Escenario
          </label>
          <select
            id="escenario"
            value={nombre}
            onChange={(e) => cambiar(e.target.value as Nombre)}
            className="min-h-11 rounded-[4px] border border-noche px-2"
          >
            {nombres.map((n) => (
              <option key={n} value={n}>
                {n === COLA ? 'Buscando partida aleatoria' : ESCENARIOS[n].nombre}
              </option>
            ))}
          </select>
          <button type="button" className="min-h-11 underline" onClick={cliente.alternarConexion}>
            Cortar o recuperar la conexión
          </button>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => cliente.avisar('Este es un error de muestra enviado por el servidor.')}
          >
            Enseñar un error
          </button>
        </div>
      </details>
    </>
  );
}

const crear = (n: Nombre) =>
  new ClienteSimulado(conAsiento(ESCENARIOS[n === COLA ? 'sala' : n], Number(color)), {
    autonomo: true,
  });

function DemoCola() {
  const [cola] = useState(colaSimulada);
  useEffect(() => {
    cola.iniciar();
    return cola.detener;
  }, [cola]);
  return <Espera cola={cola} apodo="Ana" />;
}
