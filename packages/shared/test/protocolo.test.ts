import { describe, expect, it } from 'vitest';
import { esquemaApodo, esquemaCodigo, esquemaMensajeCliente, plazasNecesarias } from '../src';

const accion = {
  t: 'accion',
  idAccion: 'accion-0001',
  versionEstado: 3,
  accion: { tipo: 'atacar', origen: 'alaska-y-canada-oeste', destino: 'rusia', tropas: 4 },
};

const valido = (m: unknown) => esquemaMensajeCliente.safeParse(m).success;

describe('mensajes del cliente', () => {
  it('acepta los mensajes bien formados', () => {
    expect(valido(accion)).toBe(true);
    expect(valido({ t: 'unirse', apodo: 'Ana' })).toBe(true);
    expect(valido({ t: 'empezar' })).toBe(true);
    expect(valido({ t: 'quitarBot', jugadorId: 'j3' })).toBe(true);
    expect(valido({ t: 'volver' })).toBe(true);
    expect(valido({ t: 'mensajeRapido', partida: 1, tipo: 'cuidado', destino: 'j2' })).toBe(
      true,
    );
    expect(valido({ t: 'revancha', partida: 1 })).toBe(true);
    expect(
      valido({
        t: 'diplomacia',
        partida: 1,
        idAccion: 'accion-0002',
        operacion: { tipo: 'proponer', para: 'j3' },
      }),
    ).toBe(true);
  });

  it('rechaza cantidades, territorios y claves que no tocan', () => {
    for (const tropas of [0, -1, 1.5, 1000, '4', null]) {
      expect(valido({ ...accion, accion: { ...accion.accion, tropas } })).toBe(false);
    }
    expect(valido({ ...accion, accion: { ...accion.accion, destino: 'no-z' } })).toBe(false);
    expect(valido({ ...accion, jugadorId: 'j2' })).toBe(false);
    expect(valido({ t: 'unirse', apodo: 'Ana', token: 'corto' })).toBe(false);
    expect(valido({ t: 'otro' })).toBe(false);
  });
});

describe('apodo y código', () => {
  it('limpia y limita el apodo', () => {
    expect(esquemaApodo.parse('  Íñigo ')).toBe('Íñigo');
    for (const malo of ['a', ' a ', 'x'.repeat(17), 'ab\u0000c', 'ab\u202ec']) {
      expect(esquemaApodo.safeParse(malo).success).toBe(false);
    }
  });

  it('acepta el código en minúsculas y rechaza letras ambiguas', () => {
    expect(esquemaCodigo.parse('abc234')).toBe('ABC234');
    for (const malo of ['ABC10O', 'ABC23', 'ABC2345']) {
      expect(esquemaCodigo.safeParse(malo).success).toBe(false);
    }
  });
});

it('completa con bots hasta 4, salvo si son 2', () => {
  expect([1, 2, 3, 4].map(plazasNecesarias)).toEqual([4, 2, 4, 4]);
});
