import { esquemaCodigo, LIMITES, NOMBRE_JUEGO, RUTAS } from '@fronteras/shared';
import { useRef, useState, type FormEvent } from 'react';
import { ComoSeJuega } from '../partida/ComoSeJuega';
import { repetirAvisos } from '../partida/primeraVez';
import { guardarApodo, leerApodo } from '../red/almacen';
import { crearPartida } from '../red/api';
import { navegar, RUTA_ALEATORIA } from '../ruta';
import { CampoApodo, validarApodo } from './Apodo';
import { Lamina, Titulo } from './Lamina';

export function Inicio({ alEntrar }: { alEntrar: (codigo: string, apodo: string) => void }) {
  const [apodo, setApodo] = useState(leerApodo);
  const [errorApodo, setErrorApodo] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [errorCrear, setErrorCrear] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const enCurso = useRef(false);
  const [ayuda, setAyuda] = useState(false);
  const [repetidos, setRepetidos] = useState(false);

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

  if (ayuda)
    return (
      <Lamina>
        <Titulo>Cómo se juega</Titulo>
        <div className="mt-6 grid gap-3 estrecha:mt-4">
          <ComoSeJuega
            alRepetir={() => {
              repetirAvisos();
              setRepetidos(true);
            }}
          />
          <p role="status" className="text-niebla empty:hidden">
            {repetidos && 'Los verás en tu próximo turno.'}
          </p>
          <button
            type="button"
            autoFocus
            className="boton boton-brasa h-13.5 text-lg"
            onClick={() => setAyuda(false)}
          >
            Volver
          </button>
        </div>
      </Lamina>
    );
  return (
    <Lamina>
      <h1 className="-ml-1 text-[92px] leading-none font-bold tracking-[-0.045em] max-[1100px]:text-[76px] estrecha:text-[64px]">
        {NOMBRE_JUEGO}
      </h1>
      <p className="mt-4 text-[22px] leading-7 text-niebla ancha:mb-8 estrecha:text-xl">
        Cada luz es una ciudad que gobernar. Ganar la batalla solo es la mitad.
      </p>

      <div className="mt-6 grid gap-4.5 ancha:mt-auto">
        <CampoApodo
          valor={apodo}
          error={errorApodo}
          alCambiar={(v) => {
            setApodo(v);
            setErrorApodo(null);
          }}
        />
        <div>
          <button
            type="button"
            className="boton boton-brasa h-14.5 w-full text-xl"
            disabled={creando}
            onClick={crear}
          >
            {creando ? 'Creando la partida…' : 'Jugar con amigos'}
          </button>
          {errorCrear && (
            <p role="alert" className="mt-1.5 font-bold text-ocaso">
              {errorCrear}
            </p>
          )}
        </div>
        <div>
          <button
            type="button"
            aria-describedby="con-quien"
            className="boton boton-acero h-13.5 w-full text-lg"
            onClick={() => comprobarApodo() && navegar(RUTA_ALEATORIA)}
          >
            Partida aleatoria
          </button>
          <p id="con-quien" className="mt-1.5 text-niebla">
            Con quien haya y, si no llega nadie, contra bots.
          </p>
        </div>
        <form onSubmit={unirse} noValidate>
          <label htmlFor="codigo" className="block text-[17px]">
            Tengo un código
          </label>
          <div className="mt-1.5 flex gap-2.5">
            <input
              id="codigo"
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value.toUpperCase());
                setErrorCodigo(null);
              }}
              placeholder="MAPA42"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={errorCodigo !== null}
              aria-describedby={errorCodigo ? 'error-codigo' : undefined}
              className="campo min-w-0 flex-1"
            />
            <button className="boton boton-acero h-13 shrink-0 text-lg">Entrar</button>
          </div>
          {errorCodigo && (
            <p id="error-codigo" role="alert" className="mt-1.5 font-bold text-ocaso">
              {errorCodigo}
            </p>
          )}
        </form>
        <button
          type="button"
          className="boton w-full"
          onClick={() => {
            setRepetidos(false);
            setAyuda(true);
          }}
        >
          Cómo se juega
        </button>
      </div>
    </Lamina>
  );
}
