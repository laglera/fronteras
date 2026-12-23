import { MAPA, TERRITORIO_IDS } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { Conexion } from '../ayudas/conexion';
import { conquistasPosibles, costeDe } from '../ayudas/conquistas';
import {
  comprobarFinales,
  comprobarLimpieza,
  empezarPartida,
  fronteras,
  jugarHastaElFinal,
} from '../ayudas/partida';
import { MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

/** Los asientos se sortean: con esta cantidad de salas es casi seguro que alguna sirva. */
const SALAS_MAXIMAS = 15;

test('cuatro participantes: alianza, traición y final', async ({ browser }) => {
  test.setTimeout(560_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  const personas = [ana, leo];

  // Hacen falta vecinos desde el principio para poder intentar un ataque a quien es aliado.
  let codigo = '';
  await test.step('sala con dos personas vecinas y dos bots', async () => {
    for (let i = 1; i <= SALAS_MAXIMAS; i++) {
      codigo = await empezarPartida(personas, 2);
      const vecinos = fronteras(ana.vista, ana.jugadorId!, leo.jugadorId!).length > 0;
      console.log(`  sala ${i}: ${vecinos ? 'son vecinos' : 'no son vecinos, se abre otra'}`);
      if (vecinos) return;
    }
    throw new Error('Ninguna sala ha sentado juntas a las dos personas.');
  });
  expect(ana.vista.jugadores.filter((j) => j.esBot)).toHaveLength(2);

  let paso: 'alianza' | 'traicion' | 'hecho' = 'alianza';
  let conquistaTrasTraicion = false;

  const firmar = () =>
    test.step('Ana propone y Leo acepta desde el móvil', async () => {
      await ana.proponer('Leo');
      await leo.responder('Ana', 'Aceptar', 'alianza-propuesta-movil');
      for (const [p, otro] of [
        [ana, leo],
        [leo, ana],
      ] as const) {
        await p.esperar('la alianza', () => p.vista.pactos.length > 0);
        const pacto = p.vista.pactos.find((x) => x.jugadores.includes(p.jugadorId!))!;
        expect(pacto).toMatchObject({ hastaRonda: p.vista.ronda + 3, canceladoPor: null });
        await p.abrirAlianzas();
        await expect(p.rival(otro.nombre)).toContainText(
          `hasta que acabe la ronda ${pacto.hastaRonda}`,
        );
        await p.foto(p.movil ? 'alianza-firmada-movil' : 'alianza-firmada');
        await p.cerrarPanel('Alianzas');
        await expect(
          p.page.getByRole('list', { name: 'Jugadores' }).getByRole('button', {
            name: new RegExp(`: ${otro.nombre},.*Alianza contigo`),
          }),
        ).toBeVisible();
      }
    });

  const atacarAlAliado = () =>
    test.step('atacar a quien es aliado está impedido', async () => {
      const { origen, destino } = fronteras(ana.vista, ana.jugadorId!, leo.jugadorId!)[0]!;
      const suyos = TERRITORIO_IDS.filter((t) => ana.vista.territorios[t].dueno === leo.jugadorId);
      // Ni al empezar ni con el origen elegido brilla nada de Leo.
      expect((await ana.activos()).filter((t) => suyos.includes(t))).toEqual([]);
      await ana.elegir(origen);
      expect((await ana.activos()).filter((t) => suyos.includes(t))).toEqual([]);
      await ana.elegir(destino);
      await expect(ana.tarjeta).toHaveAccessibleName(`Órdenes en ${MAPA[destino].nombre}`);
      await expect(ana.tarjeta).toContainText(TEXTOS.aliado('Leo'));
      await expect(ana.boton(/onquistar$|^Colocar/)).toHaveCount(0);
      await ana.foto('ataque-a-aliado-impedido');

      // Tampoco vale saltarse la interfaz.
      const token = [...ana.tokens].at(-1)!;
      const directa = await Conexion.entrar('Ana', codigo, token);
      await directa.esperar('la vista', () => directa.vistaActual !== null);
      const { version } = directa;
      const codigoError = await directa.rechazo(() =>
        directa.accion({ tipo: 'atacar', origen, destino, tropas: costeDe(ana.vista, destino) }),
      );
      expect(codigoError).toBe('pactoVigente');
      expect(directa.version).toBe(version);
      expect(directa.fugas).toEqual([]);
      directa.cerrar();
    });

  const traicionar = () =>
    test.step('Ana traiciona a Leo desde ahí y paga las consecuencias', async () => {
      await ana.pulsar(ana.boton('Ver la alianza'));
      await ana.panel('Alianzas').waitFor();
      const dialogo = ana.page.getByRole('dialog');
      await ana.rival('Leo').getByRole('button', { name: 'Traicionar…' }).click();
      await expect(dialogo).toContainText('¿Traicionar a Leo?');
      await expect(dialogo).toContainText('no podrás aliarte con nadie');
      await ana.foto('traicion-dialogo');
      await dialogo.getByRole('button', { name: 'Mantener la alianza' }).click();
      await expect(dialogo).toHaveCount(0);
      expect(ana.vista.pactos.some((p) => p.jugadores.includes(ana.jugadorId!))).toBe(true);

      const antes = ana.vista;
      const desdeAna = ana.mensajes.length;
      const desdeLeo = leo.mensajes.length;
      await ana.rival('Leo').getByRole('button', { name: 'Traicionar…' }).click();
      await dialogo.getByRole('button', { name: 'Traicionar', exact: true }).click();
      for (const [p, desde] of [
        [ana, desdeAna],
        [leo, desdeLeo],
      ] as const) {
        await p.esperar('el aviso de la traición', () =>
          p.eventos(desde).some((e) => e.tipo === 'pactoTraicionado' && e.por === ana.jugadorId),
        );
        await p.esperar('el fin de la alianza', () => p.version > antesVersion(desde, p));
      }

      for (const p of personas) {
        // Lo único que cambia es la alianza.
        expect(p.vista.territorios).toEqual(antes.territorios);
        expect(p.jugador(ana.jugadorId!).sinPactosHastaRonda).toBe(antes.ronda + 2);
        expect(
          p.vista.pactos.filter((x) => x.jugadores.includes(ana.jugadorId!)),
        ).toEqual([]);
      }

      const veto = `hasta que acabe la ronda ${antes.ronda + 2}`;
      await expect(ana.panel('Alianzas')).toContainText(
        veto,
      );
      await expect(ana.panel('Alianzas').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
      await ana.foto('traicion-consecuencias');
      await ana.cerrarPanel('Alianzas');

      await leo.abrirAlianzas();
      await expect(leo.rival('Ana')).toContainText(
        veto,
      );
      await expect(leo.rival('Ana').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
      await leo.cerrarPanel('Alianzas');
      await leo.pulsar(leo.page.getByRole('button', { name: /^Crónica/ }));
      await expect(leo.panel('Crónica')).toContainText('¡Traición! Ana ha roto la alianza contigo.');
      await leo.foto('traicion-aviso-movil');
      await leo.cerrarPanel('Crónica');
      // En el móvil, el aviso tapa parte del mapa hasta que se cierra.
      await leo.pulsar(leo.page.getByRole('button', { name: 'Cerrar el aviso de traición' }));
    });

  const antesVersion = (desde: number, p: Persona) =>
    p.mensajes.slice(0, desde).reduce((v, m) => (m.t === 'vista' ? m.version : v), -1);

  /** Sin la alianza, sus territorios ya se pueden conquistar. */
  const conquistarTrasLaTraicion = async () => {
    const ataque = conquistasPosibles(ana.vista).find(
      ({ destino }) => ana.vista.territorios[destino].dueno === leo.jugadorId,
    );
    if (!ataque) return;
    await test.step('Ana ya puede conquistar a Leo', async () => {
      const { origen, destino, coste } = ataque;
      // La tarjeta del territorio sigue abierta desde que estaba prohibido.
      if (await ana.tarjeta.isVisible()) await ana.cerrarTarjeta();
      expect(await ana.activos()).toContain(destino);
      await ana.atacar({ origen, destino, tropas: coste });
      await ana.foto('conquista-tras-la-traicion');
      expect(ana.conquistas.at(-1)!.defensor).toBe(leo.jugadorId);
      conquistaTrasTraicion = true;
    });
  };

  await jugarHastaElFinal(personas, {
    // La partida entera debe caber en el tiempo de la prueba, y en el móvil se tarda más.
    ordenesDespues: 2,
    alTurno: async (p) => {
      if (p !== ana) {
        if (p.vista.ronda === 2) await p.foto('partida-movil');
        return;
      }
      if (paso === 'alianza') {
        await firmar();
        paso = 'traicion';
      } else if (paso === 'traicion') {
        await atacarAlAliado();
        await traicionar();
        paso = 'hecho';
      }
      // No siempre se llega a Leo en el mismo turno.
      if (paso === 'hecho' && !conquistaTrasTraicion) await conquistarTrasLaTraicion();
    },
  });
  expect(paso).toBe('hecho');
  expect(conquistaTrasTraicion).toBe(true);

  await comprobarFinales(personas);
  await ana.foto('final-escritorio');
  await leo.foto('final-movil');
  comprobarLimpieza(personas);
});
