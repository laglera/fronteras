import { motor } from '@fronteras/engine';
import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  type Accion,
  type InformeCombate,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import { expect } from '@playwright/test';
import type { Persona } from './persona';

/*
 * Lo que la pantalla promete antes de atacar, comparado con lo que calcula el motor. Los textos se
 * escriben aquí de nuevo a propósito: si se tomaran de la interfaz, un error suyo no se vería.
 */

export type Ataque = Extract<Accion, { tipo: 'atacar' }>;

/** A partir de este porcentaje, la pantalla dice «probable». */
const PROBABLE = 60;

export function previaDe(
  vista: VistaPartida,
  { origen, destino, tropas }: Omit<Ataque, 'tipo'>,
): VistaPreviaCombate {
  const r = motor.vistaPreviaCombate(vista, vista.yo, { origen, destino, tropas });
  if (!r.ok) throw new Error(r.error.mensaje);
  return r.previa;
}

/** Todos los ataques que se pueden dar ahora, con cada cantidad y lo que se espera de ellos. */
export function ataquesPosibles(vista: VistaPartida) {
  return TERRITORIO_IDS.flatMap((origen) => {
    const { atacar } = motor.opcionesTerritorio(vista, vista.yo, origen);
    return atacar.destinos
      .filter((d) => !d.motivo)
      .flatMap(({ territorio: destino }) =>
        Array.from({ length: atacar.maximo }, (_, i) => {
          const accion: Ataque = { tipo: 'atacar', origen, destino, tropas: i + 1 };
          return { accion, maximo: atacar.maximo, previa: previaDe(vista, accion) };
        }),
      );
  });
}

/** Tropas que se pueden comprar todavía, según el oro y lo que cabe en cada territorio. */
export function porReclutar(vista: VistaPartida): number {
  const { oro } = vista.jugadores.find((j) => j.id === vista.yo)!;
  const caben = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo)
    .map((id) => motor.opcionesTerritorio(vista, vista.yo, id).reclutar.maximo)
    .reduce((a, b) => a + b, 0);
  return Math.min(caben, Math.floor(oro / BALANCE.reclutar.oroPorTropa));
}

/**
 * Lo que cabe esperar de atacar `destino` desde `origen` con todo lo que hay: conquistarlo ya,
 * conquistarlo si antes se recluta, que decida la suerte o que no haya manera. null si no se puede
 * atacar con las tropas de ahora.
 */
export function esperadoContra(vista: VistaPartida, origen: TerritorioId, destino: TerritorioId) {
  const { atacar, reclutar } = motor.opcionesTerritorio(vista, vista.yo, origen);
  if (atacar.motivo || atacar.destinos.find((d) => d.territorio === destino)?.motivo !== null)
    return null;
  const libres = atacar.maximo;
  const previa = previaDe(vista, { origen, destino, tropas: libres });
  const faltan = previa.tropasParaOcupacionSegura - libres;
  const alcance =
    faltan <= 0
      ? 'ya'
      : faltan <= reclutar.maximo
        ? 'reclutando'
        : previa.ocupacion === 'posible'
          ? 'suerte'
          : 'no';
  return { alcance, libres, faltan, previa } as const;
}

/** Lo que se puede conquistar con seguridad en este momento con las tropas que aún pueden atacar. */
export const conquistables = (vista: VistaPartida): TerritorioId[] =>
  TERRITORIO_IDS.filter((destino) =>
    VECINOS[destino].some((origen) => {
      if (vista.territorios[destino].dueno === vista.yo) return false;
      if (vista.territorios[origen].dueno !== vista.yo) return false;
      const alcance = esperadoContra(vista, origen, destino)?.alcance;
      return alcance === 'ya' || alcance === 'reclutando';
    }),
  );

/** Territorio propio con enemigos al lado donde caben al menos 4 tropas nuevas. */
export function frontera({ vista }: Persona): TerritorioId {
  const id = TERRITORIO_IDS.find((t) => {
    const { reclutar, atacar } = motor.opcionesTerritorio(vista, vista.yo, t);
    return reclutar.maximo >= 4 && atacar.destinos.some((d) => !d.motivo);
  });
  if (!id) throw new Error('No hay ninguna frontera donde reclutar 4 tropas.');
  return id;
}

/** Un porcentaje que no parezca seguro ni imposible sin serlo. */
const porcentaje = (p: VistaPreviaCombate) =>
  Math.min(99, Math.max(1, Math.round(p.probabilidadOcupacion * 100)));
const calificativo = (p: VistaPreviaCombate) =>
  porcentaje(p) >= PROBABLE ? 'Probable' : 'Arriesgado';
const tropas = (n: number) => `${n} ${n === 1 ? 'tropa' : 'tropas'}`;
/** Sin la primera letra, que va en mayúscula o en minúscula según dónde esté. */
const eFaltan = (p: VistaPreviaCombate) => {
  const n = p.tropasParaOcupacionSegura - p.enviadas;
  return `e ${n === 1 ? 'falta' : 'faltan'} ${tropas(n)}`;
};

/** Etiqueta que debe llevar en el mapa un objetivo. */
export function etiquetaEsperada(p: VistaPreviaCombate): RegExp {
  switch (p.ocupacion) {
    case 'segura':
      return /^(Lo|La|Los) conquistas$/;
    case 'imposible':
      return new RegExp(`^T${eFaltan(p)}$`);
    case 'posible':
      return new RegExp(`^${calificativo(p)}, ${porcentaje(p)} %$`);
  }
}

/** Frase que debe leerse antes de confirmar. */
export function fraseEsperada(p: VistaPreviaCombate, destino: TerritorioId): RegExp {
  const { nombre } = MAPA[destino];
  if (p.ocupacion === 'segura') return new RegExp(`^Conquistarás ${nombre}\\.$`);
  if (p.ocupacion === 'posible') {
    return new RegExp(`^${calificativo(p)}: ${porcentaje(p)} % de conquistar ${nombre}\\.$`);
  }
  if (p.victoria === 'imposible') {
    return new RegExp(`^Perderías: t${eFaltan(p)} para conquistar ${nombre}\\.$`);
  }
  const inicio = p.victoria === 'segura' ? 'Vencerías' : 'Podrías vencer';
  return new RegExp(`^${inicio}, pero t${eFaltan(p)} para quedárte(lo|la|los)\\.$`);
}

/** Con el origen ya elegido, lo que dice el mapa de un objetivo si se envían todas las tropas. */
export async function comprobarEtiqueta(
  p: Persona,
  origen: TerritorioId,
  destino: TerritorioId,
): Promise<string> {
  const { alcance, faltan, previa } = esperadoContra(p.vista, origen, destino)!;
  const texto = alcance === 'reclutando' ? `Reclutando ${faltan}` : etiquetaEsperada(previa);
  const etiqueta = p.territorio(destino).getByText(texto, { exact: true });
  await expect(
    etiqueta,
    `etiqueta de ${MAPA[destino].nombre} desde ${MAPA[origen].nombre}`,
  ).toBeVisible();
  return etiqueta.innerText();
}

/** Lo anunciado coincide con el motor y no lo desmiente lo que ha ocurrido. */
export function comprobarAnuncio(
  anuncio: string,
  destino: TerritorioId,
  previa: VistaPreviaCombate,
  { resultado }: InformeCombate,
): void {
  const caso = `«${anuncio}» → ${resultado}`;
  if (anuncio === 'sin conquistar') {
    expect(previa.ocupacion).toBe('imposible');
    expect(resultado, caso).not.toBe('conquista');
    return;
  }
  if (anuncio.endsWith('% de conquistar')) {
    expect(anuncio).toBe(`${porcentaje(previa)} % de conquistar`);
    return;
  }
  expect(anuncio).toMatch(fraseEsperada(previa, destino));
  if (anuncio.startsWith('Conquistarás')) expect(resultado, caso).toBe('conquista');
  if (anuncio.startsWith('Perderías')) expect(resultado, caso).toBe('derrota');
  if (anuncio.startsWith('Vencerías')) expect(resultado, caso).toBe('victoriaSinOcupacion');
  if (anuncio.startsWith('Podrías')) expect(resultado, caso).not.toBe('conquista');
}

/** Lo que se lee sobre el mapa después de atacar. */
export function resultadoEsperado(i: InformeCombate): { titulo: string; texto: RegExp } {
  const { nombre } = MAPA[i.destino];
  const bajas = `^Pierdes ${tropas(i.bajasAtacante)}`;
  switch (i.resultado) {
    case 'conquista':
      return {
        titulo: `Has conquistado ${nombre}`,
        texto: new RegExp(
          `${bajas}\\. ${i.supervivientes === 1 ? 'Queda' : 'Quedan'} ${i.supervivientes} allí\\.$`,
        ),
      };
    case 'victoriaSinOcupacion': {
      const n = i.guarnicionNecesaria - i.supervivientes;
      return {
        titulo: `Has vencido, pero no te quedas ${nombre}`,
        texto: new RegExp(
          `^Te ${n === 1 ? 'faltó' : 'faltaron'} ${tropas(n)} para controlar(lo|la|los)\\.$`,
        ),
      };
    }
    case 'derrota':
      return {
        titulo: `Te han rechazado en ${nombre}`,
        texto: new RegExp(`${bajas} y el defensor, ${i.bajasDefensor}\\.$`),
      };
  }
}
