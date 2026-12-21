import { useEffect, useState } from 'react';
import { guardarApodo, leerApodo, leerToken } from '../red/almacen';
import { ClienteWebSocket } from '../red/cliente';
import type { EstadoCliente } from '../red/tipos';
import { navegar } from '../ruta';
import { CampoApodo, validarApodo } from './Apodo';
import { Lamina } from './Lamina';
import { Mesa } from './Mesa';

interface Props {
  codigo: string;
  /** Viene de la pantalla de inicio, donde ya se ha elegido apodo. */
  apodoElegido: string | null;
}

/** Con apodo elegido o con un sitio ya ocupado se entra directamente; si no, se pide el apodo. */
export function Entrada({ codigo, apodoElegido }: Props) {
  const [apodo, setApodo] = useState<string | null>(
    () => apodoElegido ?? (leerToken(codigo) ? leerApodo() || 'Jugador' : null),
  );
  if (apodo === null) return <PedirApodo codigo={codigo} alEntrar={setApodo} />;
  return <Conectada codigo={codigo} apodo={apodo} alPedirApodo={() => setApodo(null)} />;
}

function PedirApodo({ codigo, alEntrar }: { codigo: string; alEntrar: (a: string) => void }) {
  const [texto, setTexto] = useState(leerApodo);
  const [error, setError] = useState<string | null>(null);
  return (
    <Lamina>
      <h1 className="text-3xl leading-tight font-black">
        Entrar en la partida <span className="tracking-[0.08em]">{codigo}</span>
      </h1>
      <form
        className="mt-5 grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const r = validarApodo(texto);
          if ('error' in r) return setError(r.error);
          guardarApodo(r.apodo);
          alEntrar(r.apodo);
        }}
      >
        <CampoApodo
          valor={texto}
          error={error}
          alCambiar={(v) => {
            setTexto(v);
            setError(null);
          }}
        />
        <button className="boton boton-principal">Entrar</button>
        <button type="button" className="boton" onClick={() => navegar('/')}>
          Volver al inicio
        </button>
      </form>
    </Lamina>
  );
}

function Conectada(p: { codigo: string; apodo: string; alPedirApodo: () => void }) {
  const { codigo, apodo } = p;
  const [cliente, setCliente] = useState(() => new ClienteWebSocket({ codigo, apodo }));
  useEffect(() => {
    cliente.iniciar();
    return () => cliente.detener();
  }, [cliente]);

  const alRechazar = ({ rechazo }: EstadoCliente) => {
    const otroIntento = rechazo?.codigo === 'tokenInvalido' || rechazo?.codigo === 'mensajeInvalido';
    return (
      <Lamina>
        <h1 className="text-3xl leading-tight font-black">
          No puedes entrar en <span className="tracking-[0.08em]">{codigo}</span>
        </h1>
        <p role="alert" className="mt-3 text-lg">
          {rechazo?.mensaje}
        </p>
        <div className="mt-6 grid gap-2">
          <button type="button" className="boton boton-principal" onClick={() => navegar('/')}>
            Volver al inicio
          </button>
          <button
            type="button"
            className="boton"
            onClick={() =>
              otroIntento
                ? p.alPedirApodo()
                : setCliente(new ClienteWebSocket({ codigo, apodo }))
            }
          >
            {otroIntento ? 'Entrar como participante nuevo' : 'Volver a intentarlo'}
          </button>
        </div>
      </Lamina>
    );
  };
  return <Mesa cliente={cliente} alRechazar={alRechazar} />;
}
