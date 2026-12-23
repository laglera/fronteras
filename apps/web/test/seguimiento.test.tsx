import { motor } from '@fronteras/engine';
import type { Evento, JugadorId, TerritorioId } from '@fronteras/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { resumenDe } from '../src/partida/seguimiento';
import { enumerar, textoEvento } from '../src/textos';
import { mostrar, territorio } from './mostrar';

const vista = motor.vistaPara(ESCENARIOS.miTurno.partida, 'j1');

const ataque = (
  jugadorId: JugadorId,
  defensor: JugadorId | null,
  origen: TerritorioId,
  destino: TerritorioId,
): Evento => ({ tipo: 'conquista', jugadorId, defensor, origen, destino, enviadas: 6, bajas: 3 });
const empieza = (jugadorId: JugadorId): Evento => ({
  tipo: 'turnoIniciado',
  jugadorId,
  ronda: 4,
  tropas: 5,
});
const termina = (jugadorId: JugadorId): Evento => ({ tipo: 'turnoTerminado', jugadorId });
const resumen = (...eventos: Evento[]) =>
  resumenDe(
    eventos.map((evento, id) => ({ id, evento })),
    vista,
  );

describe('resumen al empezar mi turno', () => {
  it('no dice nada si no me ha pasado nada', () => {
    expect(
      resumen(termina('j1'), empieza('j2'), ataque('j2', 'j3', 'ne-a', 'so-a'), empieza('j1')),
    ).toBeNull();
  });

  it('dice qué he perdido y a manos de quién', () => {
    expect(
      resumen(
        termina('j1'),
        empieza('j2'),
        ataque('j2', 'j1', 'ne-c', 'no-c'),
        ataque('j2', 'j1', 'no-c', 'no-f'),
        empieza('j3'),
        ataque('j3', 'j1', 'so-d', 'no-d'),
        empieza('j1'),
      ),
    ).toBe('Has perdido Países Nórdicos (Leo), Europa Occidental (Leo) y EE. UU. Oeste (Marta).');
  });

  it('solo cuenta lo ocurrido desde mi turno anterior y no lo que he hecho yo', () => {
    expect(
      resumen(
        ataque('j2', 'j1', 'ne-c', 'no-f'),
        empieza('j1'),
        ataque('j1', 'j2', 'no-c', 'ne-c'),
        termina('j1'),
        ataque('j2', null, 'ne-b', 'ne-c'),
        empieza('j1'),
      ),
    ).toBeNull();
  });

  it('si después cambia otra vez de manos, dice de quién es ahora', () => {
    expect(
      resumen(
        ataque('j2', 'j1', 'ne-c', 'no-f'),
        ataque('j3', 'j2', 'so-f', 'no-f'),
        empieza('j1'),
      ),
    ).toBe('Has perdido Europa Occidental (Leo, ahora de Marta).');
  });

  it('cuenta lo que pasa antes de mi primer turno', () => {
    expect(resumen(ataque('j2', 'j1', 'ne-c', 'no-f'), empieza('j1'))).toBe(
      'Has perdido Europa Occidental (Leo).',
    );
  });

  it('desaparece en cuanto doy una orden', () => {
    const orden: Evento = {
      tipo: 'colocacion',
      jugadorId: 'j1',
      territorio: 'no-a',
      tropas: 1,
      automatica: false,
    };
    expect(resumen(ataque('j2', 'j1', 'ne-c', 'no-f'), empieza('j1'), orden)).toBeNull();
  });

  it('no sustituye a la frase del turno y se quita al tocar un territorio', async () => {
    const { usuario } = mostrar({
      ...ESCENARIOS.miTurno,
      segundos: 86_400,
      eventos: [
        ataque('j2', 'j1', 'ne-c', 'no-f'),
        empieza('j1'),
      ],
    });
    const TEXTO = /Has perdido Europa Occidental \(Leo\)/;
    const visible = () =>
      screen.queryAllByText(TEXTO).filter((e) => !e.closest('button')).length > 0;
    expect(visible()).toBe(true);
    expect(screen.getByRole('heading', { name: 'Te quedan 4 tropas por colocar.' })).toBeTruthy();
    await usuario.click(territorio('Canadá Este'));
    expect(visible()).toBe(false);
    await usuario.click(screen.getByRole('button', { name: 'Cerrar la tarjeta' }));
    expect(visible()).toBe(false);
  });
});

describe('la crónica', () => {
  const texto = (e: Evento) => textoEvento(e, vista);

  it('dice qué se conquista, a quién, desde dónde y con cuántas', () => {
    expect(texto(ataque('j2', null, 'ne-b', 'ne-c'))).toBe(
      'Leo ha conquistado Rusia desde Siberia con 6 tropas.',
    );
    expect(texto(ataque('j2', 'j1', 'ne-c', 'no-c'))).toBe(
      'Leo te ha quitado Países Nórdicos desde Rusia con 6 tropas.',
    );
    expect(texto(ataque('j2', 'j3', 'ne-c', 'no-c'))).toBe(
      'Leo le ha quitado Países Nórdicos a Marta desde Rusia con 6 tropas.',
    );
    expect(texto(ataque('j1', 'j2', 'no-c', 'ne-c'))).toMatch(/^Le has quitado Rusia a Leo desde/);
  });

  it('avisa de las tropas que se me han colocado solas', () => {
    const colocacion = {
      tipo: 'colocacion',
      jugadorId: 'j1',
      territorio: 'no-c',
      tropas: 2,
      automatica: true,
    } as const;
    expect(texto(colocacion)).toBe('Has colocado 2 tropas en Países Nórdicos al terminar el turno.');
  });

  it('enumera con «e» delante de «i»', () => {
    expect(enumerar(['Brasil'])).toBe('Brasil');
    expect(enumerar(['Brasil', 'Sahel', 'Indonesia'])).toBe('Brasil, Sahel e Indonesia');
  });
});
