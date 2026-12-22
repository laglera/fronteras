import { expect } from '@playwright/test';
import { Conexion } from '../ayudas/conexion';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Ana, sin página, firma un pacto con Leo y lo traiciona. */
async function traicionar(leo: Persona): Promise<void> {
  const codigo = await leo.crearPartida();
  const ana = await Conexion.entrar('Ana', codigo);
  const eva = await Conexion.entrar('Eva', codigo);
  await expect(leo.page.getByRole('heading', { name: '3 participantes de 4' })).toBeVisible();
  await leo.pulsar(leo.page.getByRole('button', { name: 'Empezar la partida' }));
  await leo.barra.waitFor();
  await ana.esperar('el comienzo', () => ana.vistaActual !== null);
  ana.diplomacia({ tipo: 'proponer', para: leo.jugadorId!, pacto: 'alianza' });
  await leo.responder('Ana', 'Aceptar');
  const pacto = () => ana.vista.pactos.find((p) => p.jugadores.includes(leo.jugadorId!));
  await ana.esperar('el pacto', () => pacto() !== undefined);
  ana.diplomacia({ tipo: 'traicionar', pactoId: pacto()!.id });
  await leo.esperar('la traición', () =>
    leo.eventos().some((e) => e.tipo === 'pactoTraicionado'),
  );
  ana.cerrar();
  eva.cerrar();
}

/** Textos sobre la traición que se pueden leer, sin contar los reservados a lectores de pantalla. */
const avisosLegibles = (leo: Persona) =>
  leo.page.getByText(/¡Traición!/).evaluateAll(
    (nodos) => nodos.filter((n) => n.getBoundingClientRect().width > 20).length,
  );

test('en escritorio se lee el aviso de una traición', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', ESCRITORIO);
  await traicionar(leo);
  await expect.poll(() => avisosLegibles(leo), { timeout: 1_000 }).toBeGreaterThan(0);
  await leo.foto('aviso-traicion-escritorio');
});

test('en el móvil se lee el aviso de una traición', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await traicionar(leo);
  await expect.poll(() => avisosLegibles(leo), { timeout: 1_000 }).toBeGreaterThan(0);
  await leo.foto('aviso-traicion-movil');
  await leo.page.getByRole('button', { name: 'Cerrar el aviso de traición' }).click();
  await expect.poll(() => avisosLegibles(leo)).toBe(0);
});
