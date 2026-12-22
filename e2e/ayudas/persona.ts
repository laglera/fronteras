import {
  MAPA,
  type Accion,
  type InformeCombate,
  type JugadorId,
  type TerritorioId,
  type TipoPacto,
} from '@fronteras/shared';
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { Buzon } from './buzon';

export const ESCRITORIO = { viewport: { width: 1440, height: 900 } };
export const MOVIL = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};

type AccionConDestino = Extract<Accion, { destino: TerritorioId }>;
type AccionDe<T extends Accion['tipo']> = Extract<Accion, { tipo: T }>;

/** Lo que la interfaz promete antes de atacar. */
export interface Pronostico {
  ganar: number;
  ocupar: number;
  titular: string;
  explicacion: string;
}

export const NOMBRE_PACTO: Record<TipoPacto, string> = {
  noAgresion: 'no agresión',
  alianza: 'alianza',
};

const BOTON: Record<Exclude<Accion['tipo'], 'terminarTurno'>, string> = {
  reclutar: 'Reclutar',
  fortificar: 'Fortificar',
  mover: 'Mover',
  atacar: 'Atacar',
};

const literal = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Una persona que juega con la interfaz real. */
export class Persona extends Buzon {
  /** Errores de la consola y excepciones sin capturar. */
  readonly fallos: string[] = [];
  readonly avisosConsola: string[] = [];
  /** Mensajes enviados por la página. */
  readonly enviados: { t: string; accion?: Accion }[] = [];
  /** Veces que no se ha podido tocar un territorio y se ha elegido con el teclado. */
  porTeclado = 0;
  /** Veces que ha habido que ver todo el mundo para encontrar un territorio. */
  alejamientos = 0;
  toques = 0;
  readonly ataques: { pronostico: Pronostico; informe: InformeCombate }[] = [];

  private constructor(
    nombre: string,
    readonly page: Page,
    readonly movil: boolean,
  ) {
    super(nombre);
    page.on('console', (m) => {
      if (m.type() === 'error') this.fallos.push(`consola: ${m.text()}`);
      // En desarrollo, React monta cada pantalla dos veces y la primera conexión se descarta.
      if (m.type() === 'warning' && !m.text().includes('closed before the connection')) {
        this.avisosConsola.push(m.text());
      }
    });
    page.on('pageerror', (e) => this.fallos.push(`excepción: ${e.message}`));
    page.on('websocket', (ws) => {
      if (!ws.url().includes('/api/partidas/')) return;
      ws.on('framereceived', ({ payload }) => this.recibir(String(payload)));
      ws.on('framesent', ({ payload }) => {
        if (payload !== 'ping') this.enviados.push(JSON.parse(String(payload)));
      });
    });
  }

  static async nueva(
    navegador: Browser,
    nombre: string,
    opciones: typeof ESCRITORIO | typeof MOVIL = ESCRITORIO,
  ): Promise<Persona> {
    return Persona.enContexto(await navegador.newContext(opciones), nombre, opciones === MOVIL);
  }

  /** Otra pestaña del mismo navegador comparte lo guardado, también el sitio en la partida. */
  static async enContexto(
    contexto: BrowserContext,
    nombre: string,
    movil = false,
  ): Promise<Persona> {
    return new Persona(nombre, await contexto.newPage(), movil);
  }

  // ---------- Entrar ----------

  async crearPartida(): Promise<string> {
    this.olvidarPartida();
    await this.page.goto('/');
    await this.page.getByLabel('Tu apodo').fill(this.nombre);
    await this.pulsar(this.page.getByRole('button', { name: 'Jugar con amigos' }));
    await this.page.waitForURL(/\/p\/[A-Z0-9]{6}$/);
    // Quien entra primero es el anfitrión.
    await this.esperar('entrar en la sala', () => this.jugadorId !== null);
    return this.page.url().split('/').at(-1)!;
  }

  async entrarPorEnlace(codigo: string): Promise<void> {
    this.olvidarPartida();
    await this.page.goto(`/p/${codigo}`);
    await this.page.getByLabel('Tu apodo').fill(this.nombre);
    await this.pulsar(this.page.getByRole('button', { name: 'Entrar', exact: true }));
  }

  // ---------- Piezas de la pantalla ----------

  get barra(): Locator {
    return this.page.getByRole('region', { name: 'Órdenes y situación' });
  }

  get titular(): Locator {
    return this.barra.locator('h2').first();
  }

  panel(nombre: string): Locator {
    return this.page.getByRole('complementary', { name: nombre });
  }

  /** Con el dedo o con el ratón, según el dispositivo. */
  async pulsar(boton: Locator): Promise<void> {
    if (this.movil) await boton.tap();
    else await boton.click();
  }

  async foto(nombre: string): Promise<void> {
    await this.page.screenshot({ path: `capturas/${nombre}.png`, animations: 'disabled' });
  }

  // ---------- Mapa ----------

  /** Dónde tocar un territorio, o null si algo lo tapa o está fuera de la pantalla. */
  private puntoDe(id: TerritorioId): Promise<{ x: number; y: number } | null> {
    return this.page.locator(`button[data-territorio="${id}"]`).evaluate((el) => {
      const caja = (el.querySelector('.pastilla') ?? el).getBoundingClientRect();
      const x = caja.x + caja.width / 2;
      const y = caja.y + caja.height / 2;
      const encima = document.elementFromPoint(x, y);
      return encima && el.contains(encima) ? { x, y } : null;
    });
  }

  /** Toca un territorio en el mapa. En el móvil aleja antes el mapa si no está a la vista. */
  async tocarTerritorio(id: TerritorioId): Promise<void> {
    let punto = await this.puntoDe(id);
    const alejar = this.page.getByRole('button', { name: 'Ver todo el mundo' });
    if (!punto && (await alejar.isVisible())) {
      this.alejamientos++;
      await this.pulsar(alejar);
      await expect
        .poll(async () => (punto = await this.puntoDe(id)), { timeout: 1_500 })
        .not.toBeNull()
        .catch(() => {});
    }
    if (punto) {
      this.toques++;
      if (this.movil) await this.page.touchscreen.tap(punto.x, punto.y);
      else await this.page.mouse.click(punto.x, punto.y);
      return;
    }
    this.porTeclado++;
    await this.page
      .locator(`button[data-territorio="${id}"]`)
      .evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    await this.page.keyboard.press('Enter');
  }

  /** Deja elegido un territorio, sin ninguna orden a medias. */
  async elegir(id: TerritorioId): Promise<void> {
    const boton = this.page.locator(`button[data-territorio="${id}"]`);
    await expect(async () => {
      if ((await boton.getAttribute('aria-pressed')) !== 'true') await this.tocarTerritorio(id);
      await expect(boton).toHaveAttribute('aria-pressed', 'true', { timeout: 700 });
      await expect(this.titular).toHaveText(MAPA[id].nombre, { timeout: 700 });
    }).toPass({ timeout: 10_000 });
  }

  // ---------- Órdenes ----------

  /** Da una orden paso a paso con la interfaz y espera a que el servidor la aplique. */
  async ordenar(accion: Accion): Promise<void> {
    if (accion.tipo === 'terminarTurno') return this.terminarTurno();
    await this.preparar(accion);
    const pronostico = accion.tipo === 'atacar' ? await this.leerPronostico() : null;
    const desde = this.mensajes.length;
    await this.pulsar(this.botonConfirmar(accion.tipo));
    await this.esperarAplicada(desde);
    if (pronostico) await this.comprobarAtaque(accion as AccionDe<'atacar'>, pronostico, desde);
    else await expect(this.botonConfirmar(accion.tipo)).toHaveCount(0);
  }

  botonConfirmar(tipo: Exclude<Accion['tipo'], 'terminarTurno'>): Locator {
    return this.barra.getByRole('button', { name: BOTON[tipo], exact: true });
  }

  /** Llega hasta el botón que confirma la orden, sin pulsarlo. */
  async preparar(accion: Exclude<Accion, { tipo: 'terminarTurno' }>): Promise<void> {
    const origen = 'origen' in accion ? accion.origen : accion.territorio;
    await this.elegir(origen);
    const ordenes = this.barra.getByRole('list', { name: 'Órdenes' });
    await this.pulsar(ordenes.getByRole('button', { name: new RegExp(`^${BOTON[accion.tipo]}`) }));
    if ('destino' in accion) await this.elegirDestino(accion);
    if ('tropas' in accion) {
      const cantidad = this.barra.getByRole('spinbutton');
      await cantidad.fill(String(accion.tropas));
      await expect(cantidad).toHaveValue(String(accion.tropas));
    }
    await expect(this.botonConfirmar(accion.tipo)).toBeEnabled();
  }

  /** En escritorio, sobre el mapa; en el móvil, con la lista del panel. */
  private async elegirDestino({ destino }: AccionConDestino): Promise<void> {
    const cantidad = this.barra.getByRole('spinbutton');
    if (!this.movil) {
      await this.tocarTerritorio(destino);
      const elegido = await cantidad.waitFor({ timeout: 1_000 }).then(
        () => true,
        () => false,
      );
      if (elegido) return;
    }
    const nombre = new RegExp(`^${literal(MAPA[destino].nombre)}\\s*\\d+$`);
    await this.pulsar(this.barra.getByRole('button', { name: nombre }));
    await cantidad.waitFor();
  }

  async terminarTurno(): Promise<void> {
    const desde = this.mensajes.length;
    await this.pulsar(this.barra.getByRole('button', { name: 'Terminar turno' }));
    await this.esperarAplicada(desde);
  }

  private async esperarAplicada(desde: number): Promise<void> {
    await this.esperar('la respuesta a una orden', () =>
      this.mensajes
        .slice(desde)
        .some((m) => (m.t === 'vista' && m.idAccion !== undefined) || m.t === 'error'),
    );
    expect(this.errores(desde), 'el servidor acepta lo que ofrece la interfaz').toEqual([]);
  }

  async leerPronostico(): Promise<Pronostico> {
    const texto = await this.barra.getByLabel('Probabilidades').innerText();
    const numero = (nombre: string) =>
      Number(new RegExp(`${nombre}\\s+(\\d+)\\s*%`).exec(texto)?.[1] ?? NaN);
    return {
      ganar: numero('Ganar'),
      ocupar: numero('Ocupar'),
      titular: await this.titular.innerText(),
      explicacion: (await this.barra.innerText()).replace(/\s+/g, ' '),
    };
  }

  /** Lo anunciado, lo ocurrido y el informe posterior tienen que contar lo mismo. */
  private async comprobarAtaque(
    { destino }: AccionDe<'atacar'>,
    pronostico: Pronostico,
    desde: number,
  ): Promise<void> {
    const combate = this.eventos(desde).find(
      (e) => e.tipo === 'combate' && e.informe.atacante === this.jugadorId,
    );
    if (combate?.tipo !== 'combate') throw new Error('Se ha atacado y no hay informe del combate.');
    const { informe } = combate;
    this.ataques.push({ pronostico, informe });
    comprobarPronostico(pronostico, informe);
    if (this.terminada) return;
    const lugar = MAPA[destino].nombre;
    await expect(this.titular).toHaveText(
      {
        conquista: `Has ocupado ${lugar}`,
        victoriaSinOcupacion: `Ganas, pero no ocupas ${lugar}`,
        derrota: `Tu ataque a ${lugar} fracasa`,
      }[informe.resultado],
    );
  }

  // ---------- Pactos ----------

  async abrirPactos(): Promise<Locator> {
    const panel = this.panel('Pactos');
    if (!(await panel.isVisible())) {
      await this.pulsar(this.barra.getByRole('button', { name: /^Pactos/ }));
      await panel.waitFor();
    }
    return panel;
  }

  async cerrarPanel(nombre: string): Promise<void> {
    await this.pulsar(this.panel(nombre).getByRole('button', { name: 'Cerrar' }));
    await expect(this.panel(nombre)).toHaveCount(0);
  }

  /** Apartado de un rival en el panel de pactos, que debe estar abierto. */
  rival(apodo: string): Locator {
    return this.panel('Pactos')
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('heading', { name: apodo }) });
  }

  async proponer(a: string, tipo: TipoPacto): Promise<void> {
    await this.abrirPactos();
    const desde = this.mensajes.length;
    await this.pulsar(
      this.rival(a).getByRole('button', { name: `Proponer ${NOMBRE_PACTO[tipo]}` }),
    );
    await this.esperarAplicada(desde);
    await expect(this.rival(a)).toContainText('espera su respuesta');
  }

  /** Responde desde el aviso del mapa. Rechaza antes las propuestas de otros que lo tapen. */
  async responder(de: string, respuesta: 'Aceptar' | 'Rechazar', foto?: string): Promise<void> {
    const aviso = this.page.getByRole('region', { name: 'Propuesta recibida' });
    await aviso.waitFor();
    for (let i = 0; i < 4; i++) {
      const esSuya = await aviso.getByText(de, { exact: true }).isVisible();
      if (esSuya && foto) await this.foto(foto);
      const desde = this.mensajes.length;
      await this.pulsar(aviso.getByRole('button', { name: esSuya ? respuesta : 'Rechazar' }));
      await this.esperarAplicada(desde);
      if (esSuya) return;
    }
    throw new Error(`No ha aparecido la propuesta de ${de}.`);
  }

  /** Aparta las propuestas de los bots, que en el móvil tapan parte del mapa. */
  async rechazarTodo(): Promise<number> {
    const aviso = this.page.getByRole('region', { name: 'Propuesta recibida' });
    let rechazadas = 0;
    while (this.vista.propuestas.some((p) => p.para === this.jugadorId)) {
      const desde = this.mensajes.length;
      await this.pulsar(aviso.getByRole('button', { name: 'Rechazar' }));
      await this.esperarAplicada(desde);
      rechazadas++;
    }
    return rechazadas;
  }

  // ---------- Consultas ----------

  /** Espera a tener el turno. Las otras personas terminan el suyo sin hacer nada. */
  async esperarTurno(otras: readonly Persona[] = []): Promise<void> {
    while (!this.leToca) {
      const otra = otras.find((p) => p.leToca);
      if (otra) await otra.terminarTurno();
      else await alguienPuedeSeguir([this, ...otras]);
    }
  }

  jugador(id: JugadorId) {
    return this.vista.jugadores.find((j) => j.id === id)!;
  }

  /** Clasificación de la pantalla final, con los apodos de todos. */
  async leerFinal(): Promise<{ titulo: string; motivo: string; filas: string[][] }> {
    await expect(this.page.getByText('Fin de la partida', { exact: true })).toBeVisible();
    const filas = await this.page
      .getByRole('table')
      .locator('tbody tr')
      .evaluateAll((trs) =>
        trs.map((tr) =>
          [...tr.querySelectorAll('th span span:not(:has(*)), td')].map(
            (celda) => celda.textContent ?? '',
          ),
        ),
      );
    return {
      titulo: (await this.page.getByRole('heading', { level: 1 }).innerText()).trim(),
      motivo: await this.page.locator('h1 + p').innerText(),
      filas,
    };
  }
}

export function comprobarPronostico(p: Pronostico, informe: InformeCombate): void {
  const { resultado, supervivientes, guarnicionNecesaria } = informe;
  const caso = `${p.titular} (${p.ganar} % y ${p.ocupar} %) → ${resultado}`;
  expect(p.ocupar, 'ocupar nunca es más fácil que ganar').toBeLessThanOrEqual(p.ganar);
  if (p.ganar === 100) expect(resultado, caso).not.toBe('derrota');
  if (p.ganar === 0) expect(resultado, caso).toBe('derrota');
  if (p.ocupar === 100) expect(resultado, caso).toBe('conquista');
  if (p.ocupar === 0) expect(resultado, caso).not.toBe('conquista');
  const guarnicion = /exige (\d+) tropas?/.exec(p.explicacion);
  if (guarnicion) expect(Number(guarnicion[1]), caso).toBe(guarnicionNecesaria);
  const rango = /quedarían? (?:entre (\d+) y (\d+)|(\d+))\./.exec(p.explicacion);
  if (rango && resultado !== 'derrota') {
    expect(supervivientes, caso).toBeGreaterThanOrEqual(Number(rango[1] ?? rango[3]));
    expect(supervivientes, caso).toBeLessThanOrEqual(Number(rango[2] ?? rango[3]));
  }
}

/** Espera a que le toque a alguna de estas personas; los mensajes no llegan a todas a la vez. */
export async function alguienPuedeSeguir(personas: readonly Persona[]): Promise<void> {
  await expect
    .poll(() => personas.some((p) => p.leToca || p.terminada), {
      timeout: 200_000,
      intervals: [30],
      message: 'ninguna persona ha recibido el turno',
    })
    .toBe(true);
}
