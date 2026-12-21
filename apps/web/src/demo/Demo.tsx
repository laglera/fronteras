import { useState } from 'react';
import { ContextoConsultas } from '../motor/consultas';
import { Mesa } from '../pantallas/Mesa';
import { ClienteSimulado } from './clienteSimulado';
import { consultasSimuladas } from './consultasSimuladas';
import { ESCENARIOS, type NombreEscenario } from './escenarios';

const nombres = Object.keys(ESCENARIOS) as NombreEscenario[];

function inicial(): NombreEscenario {
  const pedido = window.location.hash.slice(1);
  return nombres.find((n) => n === pedido) ?? 'miTurno';
}

/** /demo o /demo#escenario. Solo existe en desarrollo. */
export default function Demo() {
  const [nombre, setNombre] = useState(inicial);
  const [cliente, setCliente] = useState(() => new ClienteSimulado(ESCENARIOS[inicial()]));

  const cambiar = (n: NombreEscenario) => {
    window.history.replaceState(null, '', `#${n}`);
    setNombre(n);
    setCliente(new ClienteSimulado(ESCENARIOS[n]));
  };

  return (
    <ContextoConsultas value={consultasSimuladas}>
      <div className="flex flex-wrap items-center gap-2 border-b border-tinta bg-papel-2 px-3 py-1.5 text-base">
        <label htmlFor="escenario" className="font-bold">
          Demostración
        </label>
        <select
          id="escenario"
          value={nombre}
          onChange={(e) => cambiar(e.target.value as NombreEscenario)}
          className="min-h-9 min-w-0 flex-1 border border-tinta bg-white px-2 sm:max-w-64"
        >
          {nombres.map((n) => (
            <option key={n} value={n}>
              {ESCENARIOS[n].nombre}
            </option>
          ))}
        </select>
        <button type="button" className="underline" onClick={cliente.alternarConexion}>
          Conexión
        </button>
        <button
          type="button"
          className="underline"
          onClick={() => cliente.avisar('Este es un error de muestra enviado por el servidor.')}
        >
          Error
        </button>
      </div>
      <Mesa key={nombre} cliente={cliente} />
    </ContextoConsultas>
  );
}
