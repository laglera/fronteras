import { act, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { conAsiento, ESCENARIOS } from '../src/demo/escenarios';
import { COLOR_SOBRE_IMAGEN } from '../src/mapa/Capas';
import { mostrar, territorio } from './mostrar';

/*
 * De quién es cada territorio se tiene que ver de un vistazo, con cualquier color, sobre cualquier
 * terreno y también con daltonismo.
 */

type Color = readonly [number, number, number];

const estilos = readFileSync('src/estilos.css', 'utf8');
function color(nombre: string): Color {
  const hex = new RegExp(`--color-${nombre}: #([0-9a-f]{6});`).exec(estilos)![1]!;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Color;
}
const DUENOS = { rojo: color('j0'), azul: color('j1'), verde: color('j2'), amarillo: color('j3') };
const TIERRA = color('tierra');

/** Lo más claro y lo más oscuro de la imagen de fondo: el hielo y la selva. */
const TERRENOS: readonly Color[] = [
  [250, 252, 255],
  [16, 24, 10],
];

/** Matrices de Machado et al. (2009), sobre valores lineales. */
const VISTAS = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [0.152, 1.053, -0.205, 0.115, 0.786, 0.099, -0.004, -0.048, 1.052],
  deuteranopia: [0.367, 0.861, -0.228, 0.28, 0.673, 0.047, -0.012, 0.043, 0.969],
} as const;
type Vista = keyof typeof VISTAS;

const lineal = (c: number) => (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4);
function oklab(c: Color, vista: Vista): Color {
  const m = VISTAS[vista];
  const [r, g, b] = [0, 3, 6].map((i) =>
    Math.min(
      1,
      Math.max(
        0,
        c.reduce((n, valor, j) => n + m[i + j]! * lineal(valor), 0),
      ),
    ),
  ) as unknown as Color;
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const n = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * n - 0.0041 * s,
    1.978 * l - 2.4286 * n + 0.4506 * s,
    0.0259 * l + 0.7828 * n - 0.8087 * s,
  ];
}
/** Diferencia entre dos colores: 2 apenas se nota; más de 10 no deja dudas. */
const diferencia = (a: Color, b: Color, vista: Vista) => {
  const [p, q] = [oklab(a, vista), oklab(b, vista)];
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const sobre = (c: Color, terreno: Color, parte = COLOR_SOBRE_IMAGEN) =>
  c.map((n, i) => n * parte + terreno[i]! * (1 - parte)) as unknown as Color;

const vistas = Object.keys(VISTAS) as Vista[];
const parejas = Object.entries(DUENOS).flatMap(([a, ca], i, todos) => [
  ...todos.slice(i + 1).map(([b, cb]) => [a, b, ca, cb] as const),
  [a, 'gris sin dueño', ca, TIERRA] as const,
]);

describe('los colores del mapa', () => {
  it.each(parejas)('%s y %s no se confunden, tampoco con daltonismo', (_a, _b, ca, cb) => {
    for (const vista of vistas) {
      expect(diferencia(ca, cb, vista)).toBeGreaterThan(10);
      for (const terreno of TERRENOS)
        expect(diferencia(sobre(ca, terreno), sobre(cb, terreno), vista)).toBeGreaterThan(9);
    }
  });

  it.each(Object.entries({ ...DUENOS, gris: TIERRA }))(
    'el %s se ve casi igual sobre la nieve y sobre la selva',
    (nombre, c) => {
      const [nieve, selva] = TERRENOS.map((t) => sobre(c, t)) as [Color, Color];
      const variacion = diferencia(nieve, selva, 'normal');
      expect(variacion).toBeLessThan(13);
      // Lo que cambia por el terreno es menos que lo que lo separa de cualquier otro.
      for (const [otro, d] of Object.entries({ ...DUENOS, gris: TIERRA }))
        if (otro !== nombre) expect(diferencia(c, d, 'normal')).toBeGreaterThan(variacion);
    },
  );

  it('la imagen no se mezcla con el color', () => {
    mostrar(ESCENARIOS.miTurno);
    expect(document.querySelector('.mapamundi')!.innerHTML).not.toMatch(/mix-blend-mode/);
    expect(COLOR_SOBRE_IMAGEN).toBeGreaterThanOrEqual(0.86);
  });
});

describe.each([
  [0, 'rojo'],
  [1, 'azul'],
  [2, 'verde'],
  [3, 'amarillo'],
])('jugando con el asiento %i', (asiento, nombre) => {
  const marcados = (dato: string) =>
    [...document.querySelectorAll(`[data-${dato}]`)]
      .map((e) => e.getAttribute(`data-${dato}`))
      .sort();

  it('solo lo propio lleva el borde blanco continuo, y lo conquistable va a rayas', () => {
    const { cliente } = mostrar(conAsiento(ESCENARIOS.cerco, asiento));
    const { territorios, yo } = cliente.estado().vista!;
    const mios = Object.values(territorios).filter((t) => t.dueno === yo);
    expect(marcados('propio')).toEqual(mios.map((t) => t.id).sort());

    const activos = [...document.querySelectorAll<HTMLElement>('.rotulo[data-activo]')];
    expect(activos.length).toBeGreaterThan(0);
    expect(marcados('a-rayas')).toEqual(activos.map((e) => e.dataset.territorio).sort());
    expect(document.querySelectorAll('.rotulo[data-mio]')).toHaveLength(mios.length);
    expect(document.querySelectorAll('.rotulo[data-mio][data-activo]')).toHaveLength(0);
  });

  it('al empezar se dice con qué color se juega, 3 segundos', () => {
    vi.useFakeTimers();
    mostrar(conAsiento(ESCENARIOS.comienzo, asiento));
    expect(screen.getByText(`Juegas con el ${nombre}.`)).toBeTruthy();
    // Lo propio, encendido; lo demás, atenuado.
    expect(document.querySelectorAll('.rotulo[data-atenuado]')).toHaveLength(32 - 4);
    expect(document.querySelectorAll('.rotulo[data-mio][data-atenuado]')).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(3_100));
    expect(screen.queryByText(`Juegas con el ${nombre}.`)).toBeNull();
    expect(document.querySelectorAll('.rotulo[data-atenuado]')).toHaveLength(0);
    vi.useRealTimers();
  });
});

describe('el aviso del color', () => {
  it('se va al tocar algo, y ese toque cuenta', async () => {
    const { usuario } = mostrar(ESCENARIOS.comienzo);
    await usuario.click(territorio('Rusia'));
    expect(screen.queryByText(/^Juegas con el/)).toBeNull();
    expect(screen.getByRole('group', { name: /^Qué hacer en Rusia/ })).toBeTruthy();
  });

  it('no sale al volver a entrar en una partida empezada', () => {
    mostrar(ESCENARIOS.cuatro);
    expect(screen.queryByText(/^Juegas con el/)).toBeNull();
  });
});
