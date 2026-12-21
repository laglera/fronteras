import { esquemaApodo, LIMITES } from '@fronteras/shared';

export const AYUDA_APODO = `Entre ${LIMITES.apodoMin} y ${LIMITES.apodoMax} caracteres.`;

export function validarApodo(texto: string): { apodo: string } | { error: string } {
  const apodo = esquemaApodo.safeParse(texto);
  return apodo.success
    ? { apodo: apodo.data }
    : { error: `Escribe un apodo válido. ${AYUDA_APODO}` };
}

interface Props {
  valor: string;
  error: string | null;
  alCambiar: (valor: string) => void;
}

export function CampoApodo({ valor, error, alCambiar }: Props) {
  return (
    <div>
      <label htmlFor="apodo" className="font-bold">
        Tu apodo
      </label>
      <input
        id="apodo"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        maxLength={LIMITES.apodoMax}
        autoComplete="nickname"
        aria-invalid={error !== null}
        aria-describedby="ayuda-apodo"
        className="campo mt-1"
      />
      <p
        id="ayuda-apodo"
        className={`mt-1 text-base ${error ? 'font-bold text-magenta-2' : 'text-tinta-2'}`}
      >
        {error ?? AYUDA_APODO}
      </p>
    </div>
  );
}
