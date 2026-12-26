import type { Participante } from '@fronteras/shared';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ClienteSimulado } from '../src/demo/clienteSimulado';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Mesa } from '../src/pantallas/Mesa';
import type { EstadoCliente, Sala } from '../src/red/tipos';
import { mostrar } from './mostrar';

const { sala } = ESCENARIOS.final;
const conSala = (cambios: Partial<Sala>) => ({
  ...ESCENARIOS.final,
  sala: { ...sala, ...cambios },
});
const sinConexion = (...ids: string[]): Participante[] =>
  sala.participantes.map((p) => (ids.includes(p.id) ? { ...p, conectado: false } : p));
const boton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Revancha' });
/** El mapa tiene otro aviso, vacío. */
const situacion = () =>
  screen.getAllByRole('status').map((e) => e.textContent).join('');
const fila = (nombre: RegExp) => within(screen.getByRole('row', { name: nombre }));

describe('revancha', () => {
  it('se pide con un toque y se ve quién ha aceptado', async () => {
    const { usuario } = mostrar(ESCENARIOS.revancha);
    expect(situacion()).toBe('1 de 3 quiere revancha.');
    expect(screen.getByText(/Empieza en 30 s/)).toBeTruthy();
    expect(fila(/^Leo/).getByText('Quiere revancha')).toBeTruthy();
    await usuario.click(boton());
    expect(situacion()).toBe('2 de 3 quieren revancha.');
    expect(fila(/^Tú/).getByText('Quieres revancha')).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Esperando a los demás' }).disabled,
    ).toBe(true);
  });

  it('quien ha salido no cuenta', () => {
    const limiteMs = Date.now() + 20_000;
    mostrar(
      conSala({ participantes: sinConexion('j3'), revancha: { aceptan: ['j2'], limiteMs } }),
    );
    expect(situacion()).toBe('1 de 2 quiere revancha.');
    expect(fila(/^Marta/).getByText('Ha salido')).toBeTruthy();
  });

  it('a quien se queda solo le dice que jugará contra bots', () => {
    mostrar(conSala({ participantes: sinConexion('j2', 'j3') }));
    expect(situacion()).toContain('Jugarás contra bots.');
  });

  it('se puede mirar el mapa entero sin perder el botón', async () => {
    const { usuario } = mostrar(ESCENARIOS.revancha);
    await usuario.click(screen.getByRole('button', { name: 'Mirar el mapa' }));
    expect(screen.queryByRole('table')).toBeNull();
    await usuario.click(boton());
    expect(situacion()).toBe('2 de 3 quieren revancha.');
    await usuario.click(screen.getByRole('button', { name: 'Ver el resultado' }));
    expect(screen.getByRole('table')).toBeTruthy();
  });

  /** Un cliente al que se le puede poner cualquier estado. */
  function controlado(escenario: keyof typeof ESCENARIOS) {
    const cliente = new ClienteSimulado(ESCENARIOS[escenario]);
    let estado = cliente.estado();
    const oyentes = new Set<() => void>();
    Object.assign(cliente, {
      estado: () => estado,
      suscribir: (f: () => void) => {
        oyentes.add(f);
        return () => oyentes.delete(f);
      },
    });
    const poner = (cambios: Partial<EstadoCliente>) =>
      act(() => {
        estado = { ...estado, ...cambios };
        for (const f of oyentes) f();
      });
    render(<Mesa cliente={cliente} alRechazar={() => <p>No puedes entrar</p>} />);
    return { poner };
  }

  it('quien se queda fuera sigue viendo cómo acabó y sabe por qué', () => {
    const { poner } = controlado('revancha');
    poner({
      conexion: 'cerrado',
      rechazo: { id: 9, codigo: 'partidaEmpezada', mensaje: 'La partida ya ha empezado.' },
    });
    expect(screen.queryByText('No puedes entrar')).toBeNull();
    expect(situacion()).toBe('La revancha ha empezado sin ti.');
    expect(screen.queryByRole('button', { name: 'Revancha' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Volver al inicio' })).toBeTruthy();
  });

  it('al empezar se presenta el color, también si no se llegó a ver el final', async () => {
    const usuario = userEvent.setup();
    const nueva = new ClienteSimulado(ESCENARIOS.comienzo).estado();
    const { poner } = controlado('miTurno');
    // Lo que había a medias en la partida anterior.
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    expect(screen.getByRole('heading', { name: 'Alianzas' })).toBeTruthy();
    poner({ ...nueva, partida: 2 });
    expect(screen.queryByRole('heading', { name: 'Alianzas' })).toBeNull();
    expect(screen.getByText(/Juegas con el rojo/)).toBeTruthy();
  });
});
