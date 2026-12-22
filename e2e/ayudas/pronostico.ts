import { motor } from '@fronteras/engine';
import {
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
import { TEXTOS } from './textos';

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

/** Si hay al lado alguien a quien los pactos dejan atacar, con tropas para hacerlo o sin ellas. */
export function hayEnemigosAlLado({ yo, territorios, pactos }: VistaPartida): boolean {
  const socios = pactos.filter((p) => p.jugadores.includes(yo)).flatMap((p) => p.jugadores);
  return TERRITORIO_IDS.filter((id) => territorios[id].dueno === yo)
    .flatMap((id) => VECINOS[id])
    .some((v) => {
      const { dueno } = territorios[v];
      return dueno !== yo && (dueno === null || !socios.includes(dueno));
    });
}

/** Sin ataques posibles, el motivo no puede culpar a los pactos si hay enemigos al lado. */
export async function comprobarMotivoSinAtaques(p: Persona): Promise<void> {
  if (ataquesPosibles(p.vista).length > 0 || !hayEnemigosAlLado(p.vista)) return;
  await expect(p.titular).toHaveText(TEXTOS.sinTropasParaAtacar);
  await expect(p.barra.getByText(TEXTOS.soloSocios)).toHaveCount(0);
}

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
  const { maximo } = motor.opcionesTerritorio(p.vista, p.jugadorId!, origen).atacar;
  const previa = previaDe(p.vista, { origen, destino, tropas: maximo });
  const etiqueta = p.territorio(destino).getByText(etiquetaEsperada(previa));
  await expect(
    etiqueta,
    `etiqueta de ${MAPA[destino].nombre} desde ${MAPA[origen].nombre}`,
  ).toBeVisible();
  return etiqueta.innerText();
}

/** Lo anunciado coincide con el motor y no lo desmiente lo que ha ocurrido. */
export function comprobarAnuncio(
  titular: string,
  destino: TerritorioId,
  previa: VistaPreviaCombate,
  { resultado }: InformeCombate,
): void {
  expect(titular).toMatch(fraseEsperada(previa, destino));
  const caso = `«${titular}» → ${resultado}`;
  if (titular.startsWith('Conquistarás')) expect(resultado, caso).toBe('conquista');
  if (titular.startsWith('Perderías')) expect(resultado, caso).toBe('derrota');
  if (titular.startsWith('Vencerías')) expect(resultado, caso).toBe('victoriaSinOcupacion');
  if (titular.startsWith('Podrías')) expect(resultado, caso).not.toBe('conquista');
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
