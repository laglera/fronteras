import { motor } from '@fronteras/engine';
import { MAPA, TERRITORIO_IDS } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { Conexion } from '../ayudas/conexion';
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

test('cuatro participantes: pacto, traición y final', async ({ browser }) => {
  test.setTimeout(560_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  const personas = [ana, leo];

  // Hacen falta vecinos desde el principio para poder intentar un ataque al socio.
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

  let paso: 'pacto' | 'traicion' | 'hecho' = 'pacto';

  const firmar = () =>
    test.step('Ana propone y Leo acepta desde el móvil', async () => {
      await ana.proponer('Leo', 'noAgresion');
      await leo.responder('Ana', 'Aceptar', 'pacto-propuesta-movil');
      for (const [p, otro] of [
        [ana, leo],
        [leo, ana],
      ] as const) {
        await p.esperar('el pacto', () => p.vista.pactos.length > 0);
        const pacto = p.vista.pactos.find((x) => x.jugadores.includes(p.jugadorId!))!;
        expect(pacto).toMatchObject({ tipo: 'noAgresion', hastaRonda: p.vista.ronda + 2 });
        await p.abrirPactos();
        await expect(p.rival(otro.nombre)).toContainText(
          `No agresión hasta que acabe la ronda ${pacto.hastaRonda}`,
          { useInnerText: true },
        );
        await p.foto(p.movil ? 'pacto-firmado-movil' : 'pacto-firmado');
        await p.cerrarPanel('Pactos');
        await expect(
          p.page.getByRole('list', { name: 'Jugadores' }).getByRole('button', {
            name: new RegExp(`: ${otro.nombre},.*No agresión`),
          }),
        ).toBeVisible();
      }
    });

  const atacarAlSocio = () =>
    test.step('atacar al socio está impedido', async () => {
      const { origen, destino } = fronteras(ana.vista, ana.jugadorId!, leo.jugadorId!)[0]!;
      await ana.irAlPaso('Atacar');
      const suyos = TERRITORIO_IDS.filter((t) => ana.vista.territorios[t].dueno === leo.jugadorId);
      // Ni al empezar ni con el origen elegido brilla nada de Leo.
      expect((await ana.activos()).filter((t) => suyos.includes(t))).toEqual([]);
      if ((await ana.activos()).includes(origen)) {
        await ana.elegir(origen);
        expect((await ana.activos()).filter((t) => suyos.includes(t))).toEqual([]);
      }
      await ana.elegir(destino);
      await expect(ana.titular).toHaveText(MAPA[destino].nombre);
      await expect(ana.barra).toContainText(TEXTOS.socio('Leo'));
      await expect(ana.boton('Atacar')).toHaveCount(0);
      await ana.foto('ataque-al-socio-impedido');

      // Tampoco vale saltarse la interfaz.
      const token = [...ana.tokens].at(-1)!;
      const directa = await Conexion.entrar('Ana', codigo, token);
      await directa.esperar('la vista', () => directa.vistaActual !== null);
      const { version } = directa;
      const codigoError = await directa.rechazo(() =>
        directa.accion({ tipo: 'atacar', origen, destino, tropas: 1 }),
      );
      expect(codigoError).toBe('pactoVigente');
      expect(directa.version).toBe(version);
      expect(directa.fugas).toEqual([]);
      directa.cerrar();
    });

  const traicionar = () =>
    test.step('Ana traiciona a Leo desde ahí y paga las consecuencias', async () => {
      await ana.pulsar(ana.boton('Romper el pacto…'));
      await ana.panel('Pactos').waitFor();
      const dialogo = ana.page.getByRole('dialog');
      await ana.rival('Leo').getByRole('button', { name: 'Traicionar…' }).click();
      await expect(dialogo).toContainText('¿Traicionar a Leo?');
      await expect(dialogo).toContainText('Pierdes 25 de lealtad en todos tus territorios.');
      await ana.foto('traicion-dialogo');
      await dialogo.getByRole('button', { name: 'Mantener el pacto' }).click();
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
        await p.esperar('el fin del pacto', () => p.version > antesVersion(desde, p));
      }

      const mios = Object.values(antes.territorios).filter((t) => t.dueno === ana.jugadorId);
      expect(mios.length).toBeGreaterThan(0);
      for (const p of personas) {
        for (const t of mios) {
          expect(p.vista.territorios[t.id].lealtad, MAPA[t.id].nombre).toBe(
            Math.max(0, t.lealtad - 25),
          );
        }
        expect(p.jugador(ana.jugadorId!).sinPactosHastaRonda).toBe(antes.ronda + 2);
        expect(
          p.vista.pactos.filter((x) => x.jugadores.includes(ana.jugadorId!)),
        ).toEqual([]);
      }

      const veto = `hasta que acabe la ronda ${antes.ronda + 2}`;
      await expect(ana.panel('Pactos')).toContainText(
        `Has traicionado un pacto y no puedes firmar otro ${veto}`,
      );
      await expect(ana.panel('Pactos').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
      await ana.foto('traicion-consecuencias');
      await ana.cerrarPanel('Pactos');

      await leo.abrirPactos();
      await expect(leo.rival('Ana')).toContainText(
        `Ana ha traicionado un pacto y no puede firmar otro ${veto}`,
      );
      await expect(leo.rival('Ana').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
      await leo.cerrarPanel('Pactos');
      await leo.pulsar(leo.page.getByRole('button', { name: /^Crónica/ }));
      await expect(leo.panel('Crónica')).toContainText('¡Traición! Ana ha roto el pacto contigo.');
      await leo.foto('traicion-aviso-movil');
      await leo.cerrarPanel('Crónica');
      // En el móvil, el aviso tapa parte del mapa hasta que se cierra.
      await leo.pulsar(leo.page.getByRole('button', { name: 'Cerrar el aviso de traición' }));
    });

  const antesVersion = (desde: number, p: Persona) =>
    p.mensajes.slice(0, desde).reduce((v, m) => (m.t === 'vista' ? m.version : v), -1);

  /** Con el pacto roto, el mismo ataque ya se puede dar. */
  const atacarTrasLaTraicion = () =>
    test.step('Ana ya puede atacar a Leo', async () => {
      const posibles = fronteras(ana.vista, ana.jugadorId!, leo.jugadorId!).flatMap((f) => {
        const { atacar } = motor.opcionesTerritorio(ana.vista, ana.jugadorId!, f.origen);
        return atacar.motivo ? [] : [{ ...f, tropas: atacar.maximo }];
      });
      const ataque = posibles.sort((a, b) => b.tropas - a.tropas)[0];
      expect(ataque, 'Ana tiene tropas en la frontera con Leo').toBeDefined();
      await ana.elegir(ataque!.origen);
      expect(await ana.activos()).toContain(ataque!.destino);
      await ana.ordenar({ tipo: 'atacar', ...ataque! });
      await ana.foto('ataque-tras-la-traicion');
      expect(ana.ataques.at(-1)!.informe.defensor).toBe(leo.jugadorId);
    });

  await jugarHastaElFinal(personas, {
    // La partida entera debe caber en el tiempo de la prueba, y en el móvil se tarda más.
    ordenesDespues: 2,
    alTurno: async (p) => {
      if (p !== ana) {
        if (p.vista.ronda === 2) await p.foto('partida-movil');
        return;
      }
      if (paso === 'pacto') {
        await firmar();
        paso = 'traicion';
      } else if (paso === 'traicion') {
        await atacarAlSocio();
        await traicionar();
        await atacarTrasLaTraicion();
        paso = 'hecho';
      }
    },
  });
  expect(paso).toBe('hecho');

  await comprobarFinales(personas);
  await ana.foto('final-escritorio');
  await leo.foto('final-movil');
  comprobarLimpieza(personas);
});
