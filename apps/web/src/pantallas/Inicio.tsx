import { esquemaCodigo, LIMITES, NOMBRE_JUEGO, RUTAS } from '@fronteras/shared';
import { useRef, useState, type FormEvent } from 'react';
import { guardarApodo, leerApodo } from '../red/almacen';
import { crearPartida } from '../red/api';
import { navegar } from '../ruta';
import { CampoApodo, validarApodo } from './Apodo';
import { Lamina } from './Lamina';

export function Inicio({ alEntrar }: { alEntrar: (codigo: string, apodo: string) => void }) {
  const [apodo, setApodo] = useState(leerApodo);
  const [errorApodo, setErrorApodo] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [errorCrear, setErrorCrear] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const enCurso = useRef(false);

  const comprobarApodo = (): string | null => {
    const r = validarApodo(apodo);
    if ('error' in r) {
      setErrorApodo(r.error);
      document.getElementById('apodo')?.focus();
      return null;
    }
    guardarApodo(r.apodo);
    return r.apodo;
  };

  const entrar = (destino: string, conApodo: string) => {
    alEntrar(destino, conApodo);
    navegar(RUTAS.enlacePartida(destino));
  };

  const crear = async () => {
    const valido = comprobarApodo();
    if (!valido || enCurso.current) return;
    enCurso.current = true;
    setCreando(true);
    setErrorCrear(null);
    const r = await crearPartida();
    enCurso.current = false;
    setCreando(false);
    if (r.ok) entrar(r.codigo, valido);
    else setErrorCrear(r.mensaje);
  };

  const unirse = (e: FormEvent) => {
    e.preventDefault();
    const valido = comprobarApodo();
    const c = esquemaCodigo.safeParse(codigo);
    if (!c.success) {
      setErrorCodigo(`El código tiene ${LIMITES.longitudCodigo} letras y números. Revísalo.`);
      return;
    }
    if (valido) entrar(c.data, valido);
  };

  return (
    <Lamina>
      <h1 className="sr-only">{NOMBRE_JUEGO}</h1>
      <p className="mb-6 text-xl leading-snug">
        Ganar la batalla no basta: necesitas tropas para controlar a la población. De 2 a 4
        jugadores, sin registro.
      </p>
      <CampoApodo
        valor={apodo}
        error={errorApodo}
        alCambiar={(v) => {
          setApodo(v);
          setErrorApodo(null);
        }}
      />

      <button
        type="button"
        className="boton boton-principal mt-5 w-full text-lg"
        disabled={creando}
        onClick={crear}
      >
        {creando ? 'Creando la partida…' : 'Crear partida privada'}
      </button>
      {errorCrear && (
        <p role="alert" className="mt-1 font-bold text-magenta-2">
          {errorCrear}
        </p>
      )}

      <form onSubmit={unirse} noValidate className="mt-6 border-t border-linea pt-5">
        <label htmlFor="codigo" className="font-bold">
          Entrar con un código
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="codigo"
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.toUpperCase());
              setErrorCodigo(null);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={errorCodigo !== null}
            aria-describedby={errorCodigo ? 'error-codigo' : undefined}
            className="campo min-w-0 flex-1 font-bold tracking-[0.15em]"
          />
          <button className="boton shrink-0">Entrar</button>
        </div>
        {errorCodigo && (
          <p id="error-codigo" role="alert" className="mt-1 text-base font-bold text-magenta-2">
            {errorCodigo}
          </p>
        )}
      </form>

      <div className="mt-6 border-t border-linea pt-5">
        <button
          type="button"
          className="boton w-full"
          disabled
          aria-describedby="aleatoria-pronto"
        >
          Partida aleatoria
        </button>
        <p id="aleatoria-pronto" className="mt-1 text-base text-tinta-2">
          Disponible pronto
        </p>
      </div>
    </Lamina>
  );
}
