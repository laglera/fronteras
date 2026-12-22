import { motor } from '@fronteras/engine';
import type { Evento, InformeCombate, JugadorId, TerritorioId } from '@fronteras/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { resumenDe } from '../src/partida/seguimiento';
import { enumerar, textoEvento } from '../src/textos';
import { mostrar, territorio } from './mostrar';

const vista = motor.vistaPara(ESCENARIOS.miTurno.partida, 'j1');

const ataque = (
  atacante: JugadorId,
  defensor: JugadorId | null,
  origen: TerritorioId,
  destino: TerritorioId,
  resultado: InformeCombate['resultado'] = 'conquista',
): Evento => ({
  tipo: 'combate',
  informe: {
    atacante,
    defensor,
    origen,
    destino,
    enviadas: 6,
    ataque: 6.3,
    defensa: 3.7,
    tropasDefensoras: 3,
    milicia: 0,
    apoyoAliado: 0,
    guarnicionNecesaria: 2,
    resultado,
    bajasAtacante: 3,
    bajasDefensor: 3,
    supervivientes: resultado === 'derrota' ? 0 : 3,
  },
});
const empieza = (jugadorId: JugadorId): Evento => ({
  tipo: 'turnoIniciado',
  jugadorId,
  ronda: 4,
  oro: 5,
  comida: 2,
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

  it('pone primero lo más grave: capital, territorios, hambre y ataques', () => {
    expect(
      resumen(
        termina('j1'),
        empieza('j2'),
        ataque('j2', 'j1', 'ne-c', 'no-c', 'victoriaSinOcupacion'),
        ataque('j2', 'j1', 'ne-c', 'no-f'),
        ataque('j2', 'j1', 'no-f', 'no-a'),
        { tipo: 'capitalPerdida', jugadorId: 'j1', territorio: 'no-a' },
        empieza('j1'),
        { tipo: 'revuelta', jugadorId: 'j1', territorio: 'no-d' },
        { tipo: 'hambre', jugadorId: 'j1', tropasPerdidas: 2 },
      ),
    ).toBe(
      'Has perdido tu capital, Canadá Oeste (Leo), Europa Occidental (Leo) y EE. UU. Oeste (se ha rebelado). ' +
        'Sin comida, 2 tropas menos y baja la lealtad. ' +
        'Leo te ha atacado en Países Nórdicos: quedan 11 tropas.',
    );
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

  it('cuenta lo que pasa antes de mi primer turno', () => {
    expect(resumen(ataque('j2', 'j1', 'ne-c', 'no-f'), empieza('j1'))).toBe(
      'Has perdido Europa Occidental (Leo).',
    );
  });

  it('desaparece en cuanto doy una orden', () => {
    const orden: Evento = { tipo: 'reclutamiento', jugadorId: 'j1', territorio: 'no-a', tropas: 1 };
    expect(resumen(ataque('j2', 'j1', 'ne-c', 'no-f'), empieza('j1'), orden)).toBeNull();
  });

  it('no sustituye a la frase del paso y se quita al tocar un territorio', async () => {
    const { usuario } = mostrar({
      ...ESCENARIOS.miTurno,
      segundos: 86_400,
      eventos: [
        ataque('j2', 'j1', 'ne-c', 'no-c', 'derrota'),
        empieza('j1'),
      ],
    });
    const TEXTO = /Leo te ha atacado en Países Nórdicos/;
    const visible = () =>
      screen.queryAllByText(TEXTO).filter((e) => !e.closest('button')).length > 0;
    expect(visible()).toBe(true);
    expect(screen.getByRole('heading', { name: /^Puedes reclutar 7 tropas/ })).toBeTruthy();
    await usuario.click(territorio('Canadá Este'));
    expect(visible()).toBe(false);
    await usuario.click(screen.getByRole('button', { name: 'Deshacer todo' }));
    expect(visible()).toBe(false);
  });
});

describe('ataques en la crónica', () => {
  it('dicen a quién, dónde y desde dónde', () => {
    const texto = (e: Evento) => textoEvento(e, vista);
    expect(texto(ataque('j2', null, 'ne-b', 'ne-c'))).toMatch(
      /^Leo ha atacado Rusia desde .+ con 6 tropas y la ha ocupado con 3\.$/,
    );
    expect(texto(ataque('j2', 'j1', 'ne-c', 'no-c'))).toMatch(
      /^Leo te ha atacado en Países Nórdicos desde Rusia con 6 tropas/,
    );
    expect(texto(ataque('j2', 'j3', 'ne-c', 'no-c'))).toMatch(
      /^Leo ha atacado a Marta en Países Nórdicos desde Rusia/,
    );
    expect(texto(ataque('j1', 'j2', 'no-c', 'ne-c'))).toMatch(/^Has atacado a Leo en Rusia desde/);
  });

  it('enumera con «e» delante de «i»', () => {
    expect(enumerar(['Brasil'])).toBe('Brasil');
    expect(enumerar(['Brasil', 'Sahel', 'Indonesia'])).toBe('Brasil, Sahel e Indonesia');
  });
});
