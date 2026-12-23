import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { mostrar } from './mostrar';

const panel = () => within(screen.getByRole('complementary', { name: 'Alianzas' }));

describe('alianzas', () => {
  it('una propuesta se ve y se responde sin abrir nada, fuera del turno propio', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    expect(screen.getByText('Turno de Marta')).toBeTruthy();
    const propuesta = within(screen.getByRole('region', { name: 'Propuesta recibida' }));
    expect(propuesta.getByText('Te propone una alianza')).toBeTruthy();
    await usuario.click(propuesta.getByRole('button', { name: 'Aceptar' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'responder',
      propuestaId: 'q1',
      aceptar: true,
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Propuesta recibida' })).toBeNull(),
    );
    // La alianza firmada se ve en la barra superior.
    expect(screen.getByRole('button', { name: /^rombo: Marta.*Alianza contigo/ })).toBeTruthy();
  });

  it('propone y dice que ya está propuesta', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    await usuario.click(panel().getAllByRole('button', { name: 'Proponer alianza' })[0]!);
    expect(diplomacia).toHaveBeenCalledWith({ tipo: 'proponer', para: 'j2' });
    expect(await panel().findByText(/Ya se lo has propuesto a Leo/)).toBeTruthy();
  });

  it('con una alianza no deja proponer otra y dice por qué', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    expect(panel().getAllByText(/Ya tienes una alianza con otro jugador/)).toHaveLength(2);
    expect(panel().queryByRole('button', { name: 'Proponer alianza' })).toBeNull();
  });

  it('cancela con aviso', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.socio);
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    await usuario.click(panel().getByRole('button', { name: 'Cancelar con aviso' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'cancelar',
      pactoId: 'p1',
    });
    expect(await panel().findByText('La has cancelado tú.')).toBeTruthy();
  });

  it('traicionar pide confirmación con sus consecuencias', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.socio);
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    await usuario.click(panel().getByRole('button', { name: 'Traicionar…' }));
    expect(diplomacia).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog', { name: '¿Traicionar a Leo?' });
    expect(dialogo.textContent).toMatch(/podréis atacaros/);
    expect(dialogo.textContent).toMatch(/hasta que acabe la ronda 6/);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Traicionar' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'traicionar',
      pactoId: 'p1',
    });
    expect(await panel().findByText(/Has traicionado/)).toBeTruthy();
  });

  it('con dos jugadores dice una vez que no hay alianzas', async () => {
    const { usuario } = mostrar(ESCENARIOS.dos);
    await usuario.click(screen.getByRole('button', { name: /^Alianzas/ }));
    expect(panel().getAllByText(/no hay alianzas/)).toHaveLength(1);
    expect(panel().queryByRole('button', { name: /^Proponer/ })).toBeNull();
  });
});
