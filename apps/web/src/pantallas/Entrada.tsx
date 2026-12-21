import { useEffect, useState } from 'react';
import { guardarApodo, leerApodo, leerToken } from '../red/almacen';
import { ClienteWebSocket } from '../red/cliente';
import type { EstadoCliente } from '../red/tipos';
import { navegar } from '../ruta';
import { CampoApodo, validarApodo } from './Apodo';
import { Lamina, Titulo } from './Lamina';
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
      <Titulo>
        Entrar en la partida {codigo}
      </Titulo>
      <form
        className="mt-8 grid gap-4.5"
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
        <button className="boton boton-brasa h-14.5 text-xl">Entrar</button>
        <button type="button" className="boton boton-acero h-13 text-lg" onClick={() => navegar('/')}>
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
        <Titulo>
          No puedes entrar en {codigo}
        </Titulo>
        <p role="alert" className="mt-4 text-xl text-niebla">
          {rechazo?.mensaje}
        </p>
        <div className="mt-8 grid gap-4">
          <button type="button" className="boton boton-brasa h-14.5 text-lg" onClick={() => navegar('/')}>
            Volver al inicio
          </button>
          <button
            type="button"
            className="boton boton-acero h-13 text-lg"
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
