import {
  BALANCE,
  MAPA,
  type Certeza,
  type InformeCombate,
  type JugadorId,
  type Tablero,
  type TerritorioId,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import { apoyoAliado } from './pactos';
import { tieneSuministro } from './suministro';
import { guarnicion, milicia } from './tablero';

const REGLAS = BALANCE.combate;

/**
 * Holgura para comparar decimales. Evita que un empate exacto o unas bajas enteras cambien de
 * lado por el redondeo binario.
 */
const HOLGURA = 1e-9;

/** Todo lo que decide un combate, menos el azar. */
export interface CondicionesCombate {
  enviadas: number;
  conSuministro: boolean;
  tropasDefensoras: number;
  milicia: number;
  apoyoAliado: number;
  /** Multiplicadores de la defensa. */
  defensaTerreno: number;
  defensaFortificacion: number;
  guarnicionNecesaria: number;
}

export interface Desenlace {
  ataque: number;
  defensa: number;
  resultado: InformeCombate['resultado'];
  bajasAtacante: number;
  bajasDefensor: number;
  /** Tropas atacantes que quedan, ganen o pierdan. */
  supervivientes: number;
}

export function condicionesCombate(
  tablero: Tablero,
  jugadorId: JugadorId,
  { origen, destino, tropas }: { origen: TerritorioId; destino: TerritorioId; tropas: number },
): CondicionesCombate {
  const atacado = tablero.territorios[destino];
  return {
    enviadas: tropas,
    conSuministro: tieneSuministro(tablero, jugadorId, origen),
    tropasDefensoras: atacado.tropas,
    milicia: milicia(atacado),
    apoyoAliado: apoyoAliado(tablero, destino),
    defensaTerreno: BALANCE.terreno[MAPA[destino].terreno].defensa,
    defensaFortificacion: 1 + REGLAS.defensaPorFortificacion * atacado.fortificacion,
    guarnicionNecesaria: guarnicion(atacado),
  };
}

function ataqueBase(c: CondicionesCombate): number {
  return c.enviadas * (c.conSuministro ? 1 : REGLAS.multiplicadorSinSuministro);
}

function defensaBase(c: CondicionesCombate): number {
  const defensores = c.tropasDefensoras + c.milicia + c.apoyoAliado;
  return Math.max(REGLAS.defensaMinima, defensores) * c.defensaTerreno * c.defensaFortificacion;
}

function bajasSiGana(enviadas: number, defensaEntreAtaque: number): number {
  return Math.ceil(enviadas * REGLAS.bajasAtacanteVictoria * defensaEntreAtaque - HOLGURA);
}

/** Fórmulas del combate para unos factores de azar concretos. */
export function resolverCombate(
  c: CondicionesCombate,
  azarAtaque: number,
  azarDefensa: number,
): Desenlace {
  const ataque = ataqueBase(c) * azarAtaque;
  const defensa = defensaBase(c) * azarDefensa;

  if (ataque - defensa > HOLGURA) {
    const bajasAtacante = bajasSiGana(c.enviadas, defensa / ataque);
    const supervivientes = c.enviadas - bajasAtacante;
    return {
      ataque,
      defensa,
      resultado: supervivientes >= c.guarnicionNecesaria ? 'conquista' : 'victoriaSinOcupacion',
      bajasAtacante,
      bajasDefensor: c.tropasDefensoras,
      supervivientes,
    };
  }

  const bajasAtacante = Math.ceil(c.enviadas * REGLAS.bajasAtacanteDerrota - HOLGURA);
  const bajasDefensor = Math.min(
    c.tropasDefensoras,
    Math.round((c.tropasDefensoras * REGLAS.bajasDefensorVictoria * ataque) / defensa),
  );
  return {
    ataque,
    defensa,
    resultado: 'derrota',
    bajasAtacante,
    bajasDefensor,
    supervivientes: c.enviadas - bajasAtacante,
  };
}

/**
 * Probabilidad de que `azarDefensa ≤ limite × azarAtaque`, con los dos factores uniformes e
 * independientes: área del cuadrado de azar que queda por debajo de esa recta.
 */
function probabilidadCociente(limite: number): number {
  if (limite <= 0) return 0;
  const { azarMin: min, azarMax: max } = REGLAS;
  const ancho = max - min;
  const recortar = (x: number) => Math.min(max, Math.max(min, x));
  const desde = recortar(min / limite);
  const hasta = recortar(max / limite);
  const bajoLaRecta = (limite / 2) * (hasta ** 2 - desde ** 2) - min * (hasta - desde);
  const completa = ancho * (max - hasta);
  return Math.min(1, Math.max(0, (bajoLaRecta + completa) / ancho ** 2));
}

function certeza(enElPeorCaso: boolean, enElMejorCaso: boolean): Certeza {
  if (enElPeorCaso) return 'segura';
  return enElMejorCaso ? 'posible' : 'imposible';
}

function probabilidad(segunCerteza: Certeza, limite: number): number {
  if (segunCerteza === 'segura') return 1;
  if (segunCerteza === 'imposible') return 0;
  return probabilidadCociente(limite);
}

const mejorCaso = (c: CondicionesCombate) => resolverCombate(c, REGLAS.azarMax, REGLAS.azarMin);
const peorCaso = (c: CondicionesCombate) => resolverCombate(c, REGLAS.azarMin, REGLAS.azarMax);

/** Menor número de tropas que conquista incluso con el peor azar. */
export function tropasParaOcupacionSegura(c: CondicionesCombate): number {
  // Las bajas del ganador no dependen de cuántas tropas envía, así que siempre hay solución.
  let enviadas = c.guarnicionNecesaria;
  while (peorCaso({ ...c, enviadas }).resultado !== 'conquista') enviadas++;
  return enviadas;
}

export function probabilidadOcupacion(c: CondicionesCombate): number {
  return calcularOcupacion(c, mejorCaso(c), peorCaso(c)).probabilidad;
}

function calcularOcupacion(c: CondicionesCombate, mejor: Desenlace, peor: Desenlace) {
  const ocupacion = certeza(peor.resultado === 'conquista', mejor.resultado === 'conquista');
  // Conquista si gana (D/A < 1) y las bajas no pasan de `enviadas − guarnición`.
  const cocienteMaximo = Math.min(
    1,
    (c.enviadas - c.guarnicionNecesaria) / (c.enviadas * REGLAS.bajasAtacanteVictoria),
  );
  const limite = (cocienteMaximo * ataqueBase(c)) / defensaBase(c);
  return { ocupacion, probabilidad: probabilidad(ocupacion, limite) };
}

export function calcularVistaPrevia(c: CondicionesCombate): VistaPreviaCombate {
  // Las fórmulas son monótonas: basta con los dos extremos para saber qué puede pasar.
  const mejor = mejorCaso(c);
  const peor = peorCaso(c);
  const victoria = certeza(peor.resultado !== 'derrota', mejor.resultado !== 'derrota');
  const { ocupacion, probabilidad: probabilidadOcupar } = calcularOcupacion(c, mejor, peor);

  return {
    enviadas: c.enviadas,
    ataque: { min: peor.ataque, max: mejor.ataque },
    defensa: { min: mejor.defensa, max: peor.defensa },
    tropasDefensoras: c.tropasDefensoras,
    milicia: c.milicia,
    apoyoAliado: c.apoyoAliado,
    defensaTerreno: c.defensaTerreno,
    defensaFortificacion: c.defensaFortificacion,
    conSuministro: c.conSuministro,
    victoria,
    probabilidadVictoria: probabilidad(victoria, ataqueBase(c) / defensaBase(c)),
    ocupacion,
    probabilidadOcupacion: probabilidadOcupar,
    guarnicionNecesaria: c.guarnicionNecesaria,
    supervivientes:
      victoria === 'imposible'
        ? null
        : {
            // Si puede perder, la peor victoria es la más ajustada: D casi igual que A.
            min: c.enviadas - bajasSiGana(c.enviadas, Math.min(1, peor.defensa / peor.ataque)),
            max: mejor.supervivientes,
          },
    tropasParaOcupacionSegura: tropasParaOcupacionSegura(c),
  };
}
