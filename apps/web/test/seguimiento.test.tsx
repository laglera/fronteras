import { motor } from '@fronteras/engine';
import {
  CONTINENTES,
  type ContinenteId,
  type Evento,
  type JugadorId,
  type TerritorioId,
} from '@fronteras/shared';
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
const resumen = (...eventos: Evento[]) => resumenEn(vista, ...eventos);
const resumenEn = (deQuien: typeof vista, ...eventos: Evento[]) =>
  resumenDe(
    eventos.map((evento, id) => ({ id, evento })),
    deQuien,
  );

describe('resumen al empezar mi turno', () => {
  it('no dice nada si no me ha pasado nada', () => {
    expect(
      resumen(termina('j1'), empieza('j2'), ataque('j2', 'j3', 'lejano-oriente', 'siberia'), empieza('j1')),
    ).toBeNull();
  });

  it('dice qué he perdido y a manos de quién', () => {
    expect(
      resumen(
        termina('j1'),
        empieza('j2'),
        ataque('j2', 'j1', 'canada-este', 'groenlandia'),
        ataque('j2', 'j1', 'groenlandia', 'islas-britanicas'),
        empieza('j3'),
        ataque('j3', 'j1', 'africa-occidental', 'magreb'),
        empieza('j1'),
      ),
    ).toBe('Has perdido Groenlandia (Leo), Islas Británicas (Leo) y Magreb (Marta).');
  });

  it('solo cuenta lo ocurrido desde mi turno anterior y no lo que he hecho yo', () => {
    expect(
      resumen(
        ataque('j2', 'j1', 'canada-este', 'islas-britanicas'),
        empieza('j1'),
        ataque('j1', 'j2', 'groenlandia', 'canada-este'),
        termina('j1'),
        ataque('j2', null, 'alaska-y-canada-oeste', 'canada-este'),
        empieza('j1'),
      ),
    ).toBeNull();
  });

  it('si después cambia otra vez de manos, dice de quién es ahora', () => {
    expect(
      resumen(
        ataque('j2', 'j1', 'canada-este', 'islas-britanicas'),
        ataque('j3', 'j2', 'espana-y-francia', 'islas-britanicas'),
        empieza('j1'),
      ),
    ).toBe('Has perdido Islas Británicas (Leo, ahora de Marta).');
  });

  it('cuenta lo que pasa antes de mi primer turno', () => {
    expect(resumen(ataque('j2', 'j1', 'canada-este', 'islas-britanicas'), empieza('j1'))).toBe(
      'Has perdido Islas Británicas (Leo).',
    );
  });

  it('desaparece en cuanto doy una orden', () => {
    const orden: Evento = {
      tipo: 'refuerzo',
      jugadorId: 'j1',
      territorio: 'rusia',
      tropas: 1,
      automatica: false,
    };
    expect(resumen(ataque('j2', 'j1', 'canada-este', 'islas-britanicas'), empieza('j1'), orden)).toBeNull();
  });

  it('avisa del rival que completa un continente o se queda a un territorio, si sigue así', () => {
    const completo = (jugadorId: JugadorId, continente: ContinenteId): Evento => ({
      tipo: 'continenteCompleto',
      jugadorId,
      continente,
    });
    // Marta tiene Oceanía; Asia ya no es de Leo.
    const partida = structuredClone(ESCENARIOS.miTurno.partida);
    for (const id of CONTINENTES.oceania.territorios) partida.territorios[id].dueno = 'j3';
    expect(
      resumenEn(
        motor.vistaPara(partida, 'j1'),
        completo('j3', 'oceania'),
        completo('j2', 'asia'),
        empieza('j1'),
      ),
    ).toBe('Marta tiene Oceanía entera: +1 en cada turno.');
    expect(resumen(completo('j2', 'asia'), empieza('j1'))).toBeNull();
    expect(
      resumen(
        ataque('j2', 'j1', 'canada-este', 'islas-britanicas'),
        { tipo: 'continenteCasi', jugadorId: 'j2', continente: 'asia', falta: 'indochina' },
        empieza('j1'),
      ),
    ).toBe('Has perdido Islas Británicas (Leo).');
  });

  it('no sustituye a la frase del turno y se quita al tocar un territorio', async () => {
    const { usuario } = mostrar({
      ...ESCENARIOS.miTurno,
      segundos: 86_400,
      eventos: [
        ataque('j2', 'j1', 'canada-este', 'islas-britanicas'),
        empieza('j1'),
      ],
    });
    const TEXTO = /Has perdido Islas Británicas \(Leo\)/;
    const visible = () =>
      screen.queryAllByText(TEXTO).filter((e) => !e.closest('button')).length > 0;
    expect(visible()).toBe(true);
    expect(screen.getByRole('heading', { name: 'Tropas nuevas: 4' })).toBeTruthy();
    await usuario.click(territorio('Rusia'));
    expect(visible()).toBe(false);
    await usuario.keyboard('{Escape}');
    expect(visible()).toBe(false);
  });
});

describe('la crónica', () => {
  const texto = (e: Evento) => textoEvento(e, vista);

  it('dice qué se conquista, a quién, desde dónde y con cuántas', () => {
    expect(texto(ataque('j2', null, 'alaska-y-canada-oeste', 'canada-este'))).toBe(
      'Leo ha conquistado Canadá Este desde Alaska y Canadá Oeste con 6 tropas.',
    );
    expect(texto(ataque('j2', 'j1', 'canada-este', 'groenlandia'))).toBe(
      'Leo te ha quitado Groenlandia desde Canadá Este con 6 tropas.',
    );
    expect(texto(ataque('j2', 'j3', 'canada-este', 'groenlandia'))).toBe(
      'Leo le ha quitado Groenlandia a Marta desde Canadá Este con 6 tropas.',
    );
    expect(texto(ataque('j1', 'j2', 'groenlandia', 'canada-este'))).toMatch(/^Le has quitado Canadá Este a Leo desde/);
  });

  it('avisa de las tropas que se han puesto solas', () => {
    const refuerzo = {
      tipo: 'refuerzo',
      jugadorId: 'j1',
      territorio: 'groenlandia',
      tropas: 2,
      automatica: true,
    } as const;
    expect(texto(refuerzo)).toBe('Has reforzado Groenlandia con 2 tropas al terminar el turno.');
  });

  it('cuenta lo que pasa con los continentes', () => {
    const completo = { tipo: 'continenteCompleto', continente: 'europa' } as const;
    const casi = { tipo: 'continenteCasi', continente: 'europa', falta: 'rusia' } as const;
    expect(texto({ ...completo, jugadorId: 'j1' })).toBe('¡Europa es tuya! +5 en cada turno.');
    expect(texto({ ...completo, jugadorId: 'j2' })).toBe('Leo tiene Europa entera: +5 en cada turno.');
    expect(texto({ ...casi, jugadorId: 'j1' })).toBe('Te falta Rusia para tener Europa entera.');
    expect(texto({ ...casi, jugadorId: 'j2' })).toBe('A Leo le falta Rusia para tener Europa entera.');
  });

  it('dice de dónde salen las tropas nuevas', () => {
    expect(procedencia(vista, { tropas: 5, porTerreno: 4, continentes: ['oceania'] })).toBe(
      '+5: 4 por terreno (1 por cada 4 de tus 16 puntos) y 1 por Oceanía.',
    );
    expect(procedencia(vista, { tropas: 7, porTerreno: 2, continentes: ['sudamerica'] })).toBe(
      '+7: 2 por terreno (1 por cada 4 de tus 16 puntos), 2 por América del Sur y 3 por ser el primer turno.',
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
