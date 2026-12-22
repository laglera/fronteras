import { BALANCE, TERRITORIO_IDS, type TerritorioId, type VistaPartida } from '@fronteras/shared';

const { umbralRevuelta, subidaConGuarnicion, bajadaSinGuarnicion } = BALANCE.lealtad;

/** Lo más grave que le pasa a un territorio con dueño, o null si está bien. */
export function problemaDe(vista: VistaPartida, id: TerritorioId): string | null {
  const t = vista.territorios[id];
  if (t.dueno === null) return null;
  const faltan = t.guarnicion - t.tropas;
  const lealtadFutura = t.lealtad + (faltan > 0 ? -bajadaSinGuarnicion : subidaConGuarnicion);
  if (lealtadFutura < umbralRevuelta) return 'A punto de rebelarse';
  if (faltan > 0)
    return `${faltan === 1 ? 'Falta 1 tropa' : `Faltan ${faltan} tropas`} para controlarlo`;
  if (!t.conSuministro) return t.dueno === vista.yo ? 'Aislado de tu capital' : 'Aislado de su capital';
  return null;
}

export const problemasPropios = (vista: VistaPartida): ReadonlyMap<TerritorioId, string> =>
  new Map(
    TERRITORIO_IDS.flatMap((id) => {
      const problema = vista.territorios[id].dueno === vista.yo ? problemaDe(vista, id) : null;
      return problema ? [[id, problema] as const] : [];
    }),
  );
