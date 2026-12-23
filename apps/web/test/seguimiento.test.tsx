import { motor } from '@fronteras/engine';
import type { ContinenteId, Evento, JugadorId, TerritorioId } from '@fronteras/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { procedencia } from '../src/partida/continentes';
import { haRechazado, resumenDe } from '../src/partida/seguimiento';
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
  porTerreno: 5,
  continentes: [],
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
      tipo: 'refuerzo',
      jugadorId: 'j1',
      territorio: 'no-a',
      tropas: 1,
      automatica: false,
    };
    expect(resumen(ataque('j2', 'j1', 'ne-c', 'no-f'), empieza('j1'), orden)).toBeNull();
  });

  it('avisa del rival que completa un continente o se queda a un territorio, si sigue así', () => {
    const completo = (jugadorId: JugadorId, continente: ContinenteId): Evento => ({
      tipo: 'continenteCompleto',
      jugadorId,
      continente,
    });
    // Marta tiene América del Sur; Asia ya no es de Leo.
    expect(resumen(completo('j3', 'sudamerica'), completo('j2', 'asia'), empieza('j1'))).toBe(
      'Marta tiene América del Sur entera: +2 en cada turno.',
    );
    expect(resumen(completo('j2', 'asia'), empieza('j1'))).toBeNull();
    expect(
      resumen(
        ataque('j2', 'j1', 'ne-c', 'no-f'),
        { tipo: 'continenteCasi', jugadorId: 'j2', continente: 'asia', falta: 'se-d' },
        empieza('j1'),
      ),
    ).toBe('Has perdido Europa Occidental (Leo).');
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
    expect(screen.getByRole('heading', { name: 'Tropas nuevas: 4' })).toBeTruthy();
    await usuario.click(territorio('Canadá Este'));
    expect(visible()).toBe(false);
    await usuario.keyboard('{Escape}');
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

  it('avisa de las tropas que se han puesto solas', () => {
    const refuerzo = {
      tipo: 'refuerzo',
      jugadorId: 'j1',
      territorio: 'no-c',
      tropas: 2,
      automatica: true,
    } as const;
    expect(texto(refuerzo)).toBe('Has reforzado Países Nórdicos con 2 tropas al terminar el turno.');
  });

  it('cuenta lo que pasa con los continentes', () => {
    const completo = { tipo: 'continenteCompleto', continente: 'europa' } as const;
    const casi = { tipo: 'continenteCasi', continente: 'europa', falta: 'ne-c' } as const;
    expect(texto({ ...completo, jugadorId: 'j1' })).toBe('¡Europa es tuya! +3 en cada turno.');
    expect(texto({ ...completo, jugadorId: 'j2' })).toBe('Leo tiene Europa entera: +3 en cada turno.');
    expect(texto({ ...casi, jugadorId: 'j1' })).toBe('Te falta Rusia para tener Europa entera.');
    expect(texto({ ...casi, jugadorId: 'j2' })).toBe('A Leo le falta Rusia para tener Europa entera.');
  });

  it('dice de dónde salen las tropas nuevas', () => {
    expect(procedencia(vista, { tropas: 5, porTerreno: 4, continentes: ['oceania'] })).toBe(
      '+5: 4 por terreno (1 por cada 3 de tus 9 puntos) y 1 por Oceanía.',
    );
    expect(procedencia(vista, { tropas: 7, porTerreno: 2, continentes: ['sudamerica'] })).toBe(
      '+7: 2 por terreno (1 por cada 3 de tus 9 puntos), 2 por América del Sur y 3 por ser el primer turno.',
    );
  });

  it('sabe si un rival acaba de rechazar mi propuesta', () => {
    const propuesta = { id: 'q1', de: 'j1', para: 'j2', caducaConTurnos: 3 };
    const propuesto: Evento = { tipo: 'pactoPropuesto', propuesta };
    const rechazado: Evento = { tipo: 'pactoRechazado', propuesta };
    const tras = (...eventos: Evento[]) =>
      haRechazado(eventos.map((evento, id) => ({ id, evento })), 'j1', 'j2');
    expect(tras(empieza('j1'), propuesto)).toBe(false);
    expect(tras(empieza('j1'), propuesto, rechazado)).toBe(true);
    expect(tras(empieza('j1'), propuesto, rechazado, propuesto)).toBe(false);
    // En el turno siguiente ya no es noticia.
    expect(tras(empieza('j1'), propuesto, rechazado, empieza('j2'))).toBe(false);
  });

  it('enumera con «e» delante de «i»', () => {
    expect(enumerar(['Brasil'])).toBe('Brasil');
    expect(enumerar(['Brasil', 'Sahel', 'Indonesia'])).toBe('Brasil, Sahel e Indonesia');
  });
});
