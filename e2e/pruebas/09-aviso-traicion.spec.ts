import { TERRITORIO_IDS } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { Conexion } from '../ayudas/conexion';
import { misTerritorios } from '../ayudas/conquistas';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Ana, sin página, se alía con Leo y le traiciona. */
async function traicionar(leo: Persona): Promise<void> {
  const codigo = await leo.crearPartida();
  const ana = await Conexion.entrar('Ana', codigo);
  const eva = await Conexion.entrar('Eva', codigo);
  await expect(leo.page.getByRole('heading', { name: '3 participantes de 4' })).toBeVisible();
  await leo.pulsar(leo.page.getByRole('button', { name: 'Empezar la partida' }));
  await leo.barra.waitFor();
  await ana.esperar('el comienzo', () => ana.vistaActual !== null);
  ana.diplomacia({ tipo: 'proponer', para: leo.jugadorId! });
  await leo.responder('Ana', 'Aceptar');
  const pacto = () => ana.vista.pactos.find((p) => p.jugadores.includes(leo.jugadorId!));
  await ana.esperar('la alianza', () => pacto() !== undefined);
  ana.diplomacia({ tipo: 'traicionar', pactoId: pacto()!.id });
  await leo.esperar('la traición', () =>
    leo.eventos().some((e) => e.tipo === 'pactoTraicionado'),
  );
  ana.cerrar();
  eva.cerrar();
}

const entero = (leo: Persona) => leo.page.getByText('No podrá aliarse con nadie durante 2 rondas.');
const tira = (leo: Persona) => leo.page.getByRole('button', { name: 'Ver el aviso de traición' });

/** Territorios cuyo número queda debajo de la tira. */
async function tapados(leo: Persona): Promise<string[]> {
  const caja = (await tira(leo).boundingBox())!;
  const bajoLaTira: string[] = [];
  for (const id of TERRITORIO_IDS) {
    const t = (await leo.territorio(id).boundingBox())!;
    const [x, y] = [t.x + t.width / 2, t.y + t.height / 2];
    if (x > caja.x && x < caja.x + caja.width && y > caja.y && y < caja.y + caja.height)
      bajoLaTira.push(id);
  }
  return bajoLaTira;
}

for (const [donde, tamano] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`en ${donde} el aviso de una traición se lee, se recoge solo y se vuelve a abrir`, async ({
    browser,
  }) => {
    const leo = await Persona.nueva(browser, 'Leo', tamano);
    await traicionar(leo);
    await expect(entero(leo)).toBeVisible({ timeout: 1_000 });
    await leo.foto(`aviso-traicion-${donde}`);
    await expect(tira(leo)).toBeVisible({ timeout: 5_000 });
    await expect(entero(leo)).toHaveCount(0);
    await leo.foto(`aviso-traicion-recogido-${donde}`);
    expect(await tapados(leo)).toEqual([]);

    await tira(leo).click();
    await expect(entero(leo)).toBeVisible();
    // Tocar el mapa lo recoge, y además hace lo de siempre.
    await leo.elegir(misTerritorios(leo.vista)[0]!);
    await expect(tira(leo)).toBeVisible();

    await tira(leo).click();
    await leo.page.getByRole('button', { name: 'Cerrar el aviso de traición' }).click();
    await expect(entero(leo)).toHaveCount(0);
    await expect(tira(leo)).toHaveCount(0);
  });
}
