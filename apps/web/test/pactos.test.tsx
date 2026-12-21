import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { mostrar } from './mostrar';

const panel = () => within(screen.getByRole('complementary', { name: 'Pactos' }));

describe('pactos', () => {
  it('una propuesta se ve y se responde sin abrir nada, fuera del turno propio', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    expect(screen.getByText('Turno de Marta')).toBeTruthy();
    const propuesta = within(screen.getByRole('region', { name: 'Propuesta recibida' }));
    expect(propuesta.getByText('Te propone no agresión')).toBeTruthy();
    await usuario.click(propuesta.getByRole('button', { name: 'Aceptar' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'responder',
      propuestaId: 'q1',
      aceptar: true,
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Propuesta recibida' })).toBeNull(),
    );
    // El pacto firmado se ve en la barra superior.
    expect(screen.getByRole('button', { name: /^rombo: Marta.*No agresión/ })).toBeTruthy();
  });

  it('propone y explica por qué no se puede con quien ya no cabe', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    await usuario.click(screen.getByRole('button', { name: /^Pactos/ }));
    expect(panel().getAllByText(/Ya tienes una alianza con otro jugador/).length).toBeGreaterThan(
      0,
    );
    await usuario.click(panel().getAllByRole('button', { name: 'Proponer no agresión' })[0]!);
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'proponer',
      para: 'j2',
      pacto: 'noAgresion',
    });
    expect(await panel().findByText(/Ya se lo has propuesto a Leo/)).toBeTruthy();
  });

  it('cancela con aviso', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    await usuario.click(screen.getByRole('button', { name: /^Pactos/ }));
    await usuario.click(panel().getByRole('button', { name: 'Cancelar con aviso' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'cancelar',
      pactoId: 'p1',
    });
    expect(await panel().findByText('Lo has cancelado tú.')).toBeTruthy();
  });

  it('traicionar pide confirmación con sus consecuencias', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    await usuario.click(screen.getByRole('button', { name: /^Pactos/ }));
    await usuario.click(panel().getByRole('button', { name: 'Traicionar…' }));
    expect(diplomacia).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog', { name: '¿Traicionar a Leo?' });
    expect(dialogo.textContent).toMatch(/podréis atacaros/);
    expect(dialogo.textContent).toMatch(/Pierdes 25 de lealtad/);
    expect(dialogo.textContent).toMatch(/hasta que acabe la ronda 6/);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Traicionar' }));
    expect(diplomacia).toHaveBeenCalledWith({
      tipo: 'traicionar',
      pactoId: 'p1',
    });
    expect(await panel().findByText(/Has traicionado un pacto/)).toBeTruthy();
  });

  it('con dos pactos, traicionar uno no promete poder atacar', async () => {
    const { usuario } = mostrar(ESCENARIOS.cargado);
    await usuario.click(screen.getByRole('button', { name: /^Pactos/ }));
    await usuario.click(panel().getAllByRole('button', { name: 'Traicionar…' })[0]!);
    const dialogo = screen.getByRole('dialog');
    expect(dialogo.textContent).toMatch(/aún no podréis atacaros/);
    expect(dialogo.textContent).not.toMatch(/ y podréis atacaros/);
  });

  it('con dos jugadores dice una vez que no hay pactos', async () => {
    const dos: Escenario = ESCENARIOS.dos;
    const { usuario } = mostrar(dos);
    await usuario.click(screen.getByRole('button', { name: /^Pactos/ }));
    expect(panel().getAllByText(/ya no hay pactos/)).toHaveLength(1);
    expect(panel().queryByRole('button', { name: /^Proponer/ })).toBeNull();
  });
});
