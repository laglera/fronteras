import { useEffect, useState } from 'react';
import { Mesa } from '../pantallas/Mesa';
import { ClienteSimulado } from './clienteSimulado';
import { ESCENARIOS, type NombreEscenario } from './escenarios';

const nombres = Object.keys(ESCENARIOS) as NombreEscenario[];

function inicial(): NombreEscenario {
  const pedido = window.location.hash.slice(1);
  return nombres.find((n) => n === pedido) ?? 'miTurno';
}

/** /demo o /demo#escenario. Solo existe en desarrollo. */
export default function Demo() {
  const [nombre, setNombre] = useState(inicial);
  const [cliente, setCliente] = useState(() => crear(inicial()));
  useEffect(() => {
    cliente.iniciar();
    return cliente.detener;
  }, [cliente]);

  const cambiar = (n: NombreEscenario) => {
    window.history.replaceState(null, '', `#${n}`);
    setNombre(n);
    setCliente(crear(n));
  };

  return (
    <>
      <Mesa key={nombre} cliente={cliente} />
      <details className="fixed top-1/2 left-0 z-50 -translate-y-1/2 rounded-r-[6px] bg-white p-2 text-sm text-noche">
        <summary className="px-1">Demo</summary>
        <div className="mt-2 grid gap-2">
          <label htmlFor="escenario" className="font-bold">
            Escenario
          </label>
          <select
            id="escenario"
            value={nombre}
            onChange={(e) => cambiar(e.target.value as NombreEscenario)}
            className="min-h-11 rounded-[4px] border border-noche px-2"
          >
            {nombres.map((n) => (
              <option key={n} value={n}>
                {ESCENARIOS[n].nombre}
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

const crear = (n: NombreEscenario) => new ClienteSimulado(ESCENARIOS[n], { autonomo: true });
