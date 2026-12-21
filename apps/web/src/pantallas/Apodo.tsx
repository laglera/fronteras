import { esquemaApodo, LIMITES } from '@fronteras/shared';

const AYUDA = `Entre ${LIMITES.apodoMin} y ${LIMITES.apodoMax} letras`;

export function validarApodo(texto: string): { apodo: string } | { error: string } {
  const apodo = esquemaApodo.safeParse(texto);
  return apodo.success
    ? { apodo: apodo.data }
    : { error: `Escribe tu apodo: entre ${LIMITES.apodoMin} y ${LIMITES.apodoMax} letras.` };
}

interface Props {
  valor: string;
  error: string | null;
  alCambiar: (valor: string) => void;
}

export function CampoApodo({ valor, error, alCambiar }: Props) {
  return (
    <div>
      <label htmlFor="apodo" className="block text-[17px]">
        Tu apodo
      </label>
      <input
        id="apodo"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        maxLength={LIMITES.apodoMax}
        placeholder={AYUDA}
        autoComplete="nickname"
        aria-invalid={error !== null}
        aria-describedby={error ? 'error-apodo' : undefined}
        className="campo mt-1.5"
      />
      {error && (
        <p id="error-apodo" role="alert" className="mt-1.5 font-bold text-ocaso">
          {error}
        </p>
      )}
    </div>
  );
}
