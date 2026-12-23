import {
  MAPA,
  TERRITORIO_IDS,
  type Accion,
  type InformeCombate,
  type JugadorId,
  type TerritorioId,
  type TipoPacto,
} from '@fronteras/shared';
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { Buzon } from './buzon';
import {
  comprobarAnuncio,
  esperadoContra,
  porReclutar,
  previaDe,
  resultadoEsperado,
  type Ataque,
} from './pronostico';

export const ESCRITORIO = { viewport: { width: 1440, height: 900 } };
export const MOVIL = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};

type AccionDe<T extends Accion['tipo']> = Extract<Accion, { tipo: T }>;
export const NOMBRE_PACTO: Record<TipoPacto, string> = {
  noAgresion: 'no agresión',
  alianza: 'alianza',
};

/**
 * Un botón que cambia de función ignora medio segundo los toques, para que un doble clic no haga
 * dos cosas. Quien lee el botón nuevo antes de pulsarlo tarda más que eso.
 */
const RITMO_MS = 550;

/** Lado de la zona que ocupa un dedo, en píxeles. */
const DEDO = 44;

/** Dónde se guardan las capturas; por defecto, en una carpeta sin seguimiento. */
const CAPTURAS = process.env.CAPTURAS ?? 'capturas';

/** Botones que dan una orden: mientras se espera la respuesta están desactivados. */
const PRINCIPAL = /^(Reclutar \d|Atacar con|Mover \d+$|Terminar turno$)/;
/** Con menos tropas por comprar, terminar no pregunta nada. */
const OLVIDO_MINIMO = 3;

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
  /** Veces que ha habido que cambiar el encuadre del mapa para encontrar un territorio. */
  encuadres = 0;
  toques = 0;
  readonly ataques: { anuncio: string; informe: InformeCombate }[] = [];
  /** Cuándo pudo cambiar por última vez la función de un botón ya pulsado. */
  #cambioDeBoton = 0;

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

  /** Lo que se puede hacer con el territorio tocado: junto a él o, en un móvil, en la barra. */
  get tarjeta(): Locator {
    return this.page.getByRole('region', { name: /^Órdenes en / });
  }

  /** Lo que dice la tarjeta que pasará. */
  get frase(): Locator {
    return this.tarjeta.locator('.frase');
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
    await this.page.screenshot({ path: `${CAPTURAS}/${nombre}.png`, animations: 'disabled' });
  }

  /** Los botones de la barra y de la tarjeta se buscan por su texto, que es lo que se lee. */
  boton(nombre: string | RegExp): Locator {
    return this.barra.or(this.tarjeta).getByRole('button', { name: nombre, exact: true });
  }

  // ---------- Mapa ----------

  get mapa(): Locator {
    return this.page.getByRole('group', { name: 'Mapa del mundo' });
  }

  /** El botón de un territorio: su nombre accesible empieza por el del territorio. */
  territorio(id: TerritorioId): Locator {
    return this.mapa.getByRole('button', { name: new RegExp(`^${literal(MAPA[id].nombre)}, `) });
  }

  /** Territorios que brillan, según lo que se dice a quien no ve el brillo. */
  async activos(): Promise<TerritorioId[]> {
    const nombres = await this.mapa
      .getByRole('button', { name: /, puedes / })
      .evaluateAll((botones) => botones.map((b) => b.getAttribute('aria-label')!.split(',')[0]));
    return TERRITORIO_IDS.filter((id) => nombres.includes(MAPA[id].nombre));
  }

  /** Dónde tocar un territorio, con el mapa ya quieto, o null si algo lo tapa o queda fuera. */
  puntoDe(id: TerritorioId): Promise<{ x: number; y: number } | null> {
    // En el móvil el mapa se mueve solo a menudo, y sus rótulos se recolocan al pararse.
    return this.territorio(id).evaluate(async (el, cuadrosQuieto) => {
      const centro = () => {
        const caja = el.getBoundingClientRect();
        return { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 };
      };
      let antes = centro();
      for (let quieto = 0, i = 0; quieto < cuadrosQuieto && i < 120; i++) {
        await new Promise(requestAnimationFrame);
        const ahora = centro();
        quieto = ahora.x === antes.x && ahora.y === antes.y ? quieto + 1 : 0;
        antes = ahora;
      }
      const encima = document.elementFromPoint(antes.x, antes.y);
      return encima && el.contains(encima) ? antes : null;
    }, this.movil ? 12 : 3);
  }

  /** Espera un momento a que se pueda tocar: tras cada paso, el mapa encuadra lo que interesa. */
  async #buscar(id: TerritorioId): Promise<{ x: number; y: number } | null> {
    let punto = await this.puntoDe(id);
    if (punto) return punto;
    await expect
      .poll(async () => (punto = await this.puntoDe(id)), { timeout: 1_500 })
      .not.toBeNull()
      .catch(() => {});
    return punto;
  }

  /**
   * Toca un territorio en el mapa. Si no está a la vista, o en el móvil queda tan cerca de otro que
   * el dedo puede ir a cualquiera de los dos, antes acerca el mapa y lo arrastra.
   */
  async tocarTerritorio(id: TerritorioId): Promise<void> {
    // Tras una orden, el mapa ignora un momento los toques: serían el final de un doble clic.
    await this.leerBoton();
    let punto = await this.#buscar(id);
    if (!punto && (await this.tarjeta.isVisible())) {
      // Lo primero que hace cualquiera si la tarjeta tapa lo que busca.
      await this.cerrarTarjeta();
      punto = await this.#buscar(id);
    }
    if (!punto || (this.movil && (await this.#separacion(id)) < DEDO)) {
      await this.#encuadrar(id);
      punto = await this.#buscar(id);
    }
    if (punto) {
      this.toques++;
      if (this.movil) await this.page.touchscreen.tap(punto.x, punto.y);
      else await this.page.mouse.click(punto.x, punto.y);
      return;
    }
    this.porTeclado++;
    console.log(`  ${this.nombre} no puede tocar ${MAPA[id].nombre} y usa el teclado`);
    await this.territorio(id).evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    await this.page.keyboard.press('Enter');
  }

  async #centroDe(id: TerritorioId): Promise<{ x: number; y: number }> {
    const { x, y, width, height } = (await this.territorio(id).boundingBox())!;
    return { x: x + width / 2, y: y + height / 2 };
  }

  /** Distancia en píxeles hasta el territorio más próximo. */
  #separacion(id: TerritorioId): Promise<number> {
    return this.territorio(id).evaluate((el) => {
      const centro = (e: Element) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return [x + width / 2, y + height / 2] as const;
      };
      const [x, y] = centro(el);
      // Solo los botones: la tierra de cada territorio lleva la misma marca, y está bajo el suyo.
      const botones = [...document.querySelectorAll('button[data-territorio]')];
      const otros = botones.filter((e) => e !== el);
      return Math.min(...otros.map(centro).map(([u, v]) => Math.hypot(u - x, v - y)));
    });
  }

  /** Lo que hace una persona para llegar a un territorio: acercar el mapa y arrastrarlo. */
  async #encuadrar(id: TerritorioId): Promise<void> {
    this.encuadres++;
    const acercar = this.page.getByRole('button', { name: 'Acercar' });
    for (let i = 0; i < 5 && this.movil && (await this.#separacion(id)) < DEDO; i++) {
      await this.pulsar(acercar);
      // Hasta que el mapa se queda quieto.
      await this.puntoDe(id);
    }
    const cabecera = (await this.page.locator('main > header').boundingBox())!;
    const barra = (await this.barra.boundingBox())!;
    const arriba = cabecera.y + cabecera.height;
    const medio = { x: barra.width / 2, y: (arriba + barra.y) / 2 };
    const tope = (d: number, maximo: number) => Math.min(maximo, Math.max(-maximo, d));
    for (let i = 0; i < 8; i++) {
      const antes = await this.#centroDe(id);
      const dx = tope(medio.x - antes.x, barra.width * 0.4);
      const dy = tope(medio.y - antes.y, (barra.y - arriba) * 0.4);
      if (Math.hypot(dx, dy) < 40) return;
      await this.page.mouse.move(medio.x, medio.y);
      await this.page.mouse.down();
      await this.page.mouse.move(medio.x + dx, medio.y + dy, { steps: 4 });
      await this.page.mouse.up();
      await this.puntoDe(id);
      const ahora = await this.#centroDe(id);
      // El mapa ya no da más de sí hacia ese lado.
      if (Math.hypot(ahora.x - antes.x, ahora.y - antes.y) < 5) return;
    }
  }

  /** Toca un territorio y comprueba que ha quedado elegido. */
  async elegir(id: TerritorioId): Promise<void> {
    await this.tocarTerritorio(id);
    await expect(this.elegido, `al tocar ${MAPA[id].nombre}`).toHaveAccessibleName(
      new RegExp(`^${literal(MAPA[id].nombre)}, `),
    );
  }

  /** El territorio elegido en el mapa. */
  get elegido(): Locator {
    return this.mapa.getByRole('button', { pressed: true });
  }

  async cerrarTarjeta(): Promise<void> {
    await this.pulsar(this.boton('Cerrar la tarjeta'));
    await expect(this.tarjeta).toHaveCount(0);
  }

  // ---------- Órdenes ----------

  /** Pulsa un botón que da una orden o cambia de función, sin las prisas de un doble clic. */
  async pulsarOrden(nombre: string | RegExp): Promise<void> {
    const boton = this.boton(nombre);
    await expect(boton).toBeEnabled();
    await this.leerBoton();
    await this.pulsar(boton);
  }

  /** Hay que llamarla tras pulsar un botón que pasa a hacer otra cosa. */
  anotarCambio(): void {
    this.#cambioDeBoton = Date.now();
  }

  /** Deja pasar lo que se tarda en leer un botón que acaba de cambiar. */
  async leerBoton(): Promise<void> {
    const falta = this.#cambioDeBoton + RITMO_MS - Date.now();
    if (falta > 0) await this.page.waitForTimeout(falta);
  }

  async #ordenarCon(nombre: string | RegExp, cuantas = 1): Promise<number> {
    const desde = this.mensajes.length;
    await this.pulsarOrden(nombre);
    await this.esperarAplicadas(desde, cuantas);
    return desde;
  }

  /** Da una orden con la interfaz y espera a que el servidor la aplique. */
  async ordenar(accion: Accion): Promise<void> {
    switch (accion.tipo) {
      case 'terminarTurno':
        return this.terminarTurno();
      case 'reclutar':
        return this.reclutar(accion.territorio, accion.tropas);
      case 'fortificar':
        return this.fortificar(accion.territorio);
      case 'mover':
        return this.mover(accion);
      case 'atacar':
        return this.atacar(accion);
    }
  }

  async reclutar(territorio: TerritorioId, tropas: number): Promise<void> {
    await this.elegir(territorio);
    await this.poner(tropas);
    await this.#ordenarCon(new RegExp(`^Reclutar ${tropas} \\d+ de oro$`));
  }

  async fortificar(territorio: TerritorioId): Promise<void> {
    await this.elegir(territorio);
    await this.#ordenarCon(/^Fortificar \d+ de oro$/);
  }

  /** Llega hasta el botón que mueve las tropas, sin pulsarlo. */
  async prepararMovimiento({ origen, destino, tropas }: AccionDe<'mover'>): Promise<void> {
    await this.elegir(origen);
    await this.pulsarOrden(/^Mover tropas/);
    await this.tocarTerritorio(destino);
    await this.poner(tropas);
    await expect(this.boton(`Mover ${tropas}`)).toBeEnabled();
  }

  async mover(accion: AccionDe<'mover'>): Promise<void> {
    await this.prepararMovimiento(accion);
    await this.#ordenarCon(`Mover ${accion.tropas}`);
  }

  /**
   * Llega hasta el botón que ataca, sin pulsarlo. Si con lo que hay no basta para conquistar, la
   * tarjeta solo deja enviarlo todo: devuelve el ataque que se dará y lo que se anuncia de él.
   */
  async prepararAtaque({ origen, destino, tropas }: Omit<Ataque, 'tipo'>) {
    await this.elegir(destino);
    const desde = this.tarjeta.getByRole('combobox', { name: 'Desde' });
    if ((await desde.count()) && (await desde.inputValue()) !== origen) await desde.selectOption(origen);
    const { alcance, libres } = esperadoContra(this.vista, origen, destino)!;
    const elige = alcance === 'ya' || alcance === 'suerte';
    if (elige) await this.poner(tropas);
    const enviadas = elige ? tropas : libres;
    const boton = this.boton(new RegExp(`^Atacar con ${enviadas}\\b`));
    await expect(boton).toBeEnabled();
    const anuncio = elige
      ? await this.frase.innerText()
      : (await boton.innerText()).split('\n').at(-1)!;
    const accion: Ataque = { tipo: 'atacar', origen, destino, tropas: enviadas };
    return { accion, boton: `Atacar con ${enviadas}`, anuncio: anuncio.split('\n')[0]! };
  }

  /** Lo que se anuncia y el resultado que se enseña tienen que ser lo que ocurre. */
  async atacar(pedido: Omit<Ataque, 'tipo'>): Promise<void> {
    const { accion, boton, anuncio } = await this.prepararAtaque(pedido);
    const previa = previaDe(this.vista, accion);
    const desde = await this.#ordenarCon(new RegExp(`^${boton}\\b`));
    const informe = this.ultimoCombate(desde);
    this.ataques.push({ anuncio, informe });
    comprobarAnuncio(anuncio, accion.destino, previa, informe);
    if (this.terminada) return;
    await this.comprobarResultado(informe);
    await expect(this.tarjeta).toHaveCount(0);
  }

  /** Cambia la cantidad de tropas, si no es ya la propuesta. */
  async poner(tropas: number): Promise<void> {
    const cantidad = this.tarjeta.getByRole('spinbutton');
    await cantidad.waitFor();
    if ((await cantidad.inputValue()) === String(tropas)) return;
    await cantidad.fill(String(tropas));
    await expect(cantidad).toHaveValue(String(tropas));
  }

  /** El resultado se lee en el mapa sin tener que abrir ni cerrar nada. */
  async comprobarResultado(informe: InformeCombate): Promise<void> {
    const { titulo, texto } = resultadoEsperado(informe);
    await expect(this.mapa.getByText(titulo, { exact: true })).toBeVisible();
    await expect(this.mapa.getByText(texto)).toBeVisible();
  }

  ultimoCombate(desde: number): InformeCombate {
    const combate = this.eventos(desde).findLast(
      (e) => e.tipo === 'combate' && e.informe.atacante === this.jugadorId,
    );
    if (combate?.tipo !== 'combate') throw new Error('Se ha atacado y no hay informe del combate.');
    return combate.informe;
  }

  /** Con oro para varias tropas, la barra lo recuerda antes y hay que decir que sí. */
  async terminarTurno(): Promise<void> {
    if (this.movil && (await this.tarjeta.isVisible())) await this.cerrarTarjeta();
    const quedan = porReclutar(this.vista);
    if (quedan >= OLVIDO_MINIMO) {
      await this.pulsarOrden('Terminar turno');
      this.anotarCambio();
      const { oro } = this.jugador(this.jugadorId!);
      await expect(this.titular).toHaveText(
        `Te quedan ${oro} de oro: puedes reclutar ${quedan} tropas.`,
      );
      await this.#ordenarCon('Terminar igualmente');
    } else await this.#ordenarCon('Terminar turno');
  }

  /** Espera la respuesta a lo enviado y a que la barra vuelva a admitir órdenes. */
  async esperarAplicadas(desde: number, cuantas = 1): Promise<void> {
    await this.esperar('la respuesta a una orden', () => {
      const nuevos = this.mensajes.slice(desde);
      const cumplidas = nuevos.filter((m) => m.t === 'vista' && m.idAccion !== undefined);
      return cumplidas.length >= cuantas || nuevos.some((m) => m.t === 'error');
    });
    expect(this.errores(desde), 'el servidor acepta lo que ofrece la interfaz').toEqual([]);
    if (this.leToca) {
      const ocupados = this.barra
        .or(this.tarjeta)
        .getByRole('button', { name: PRINCIPAL, disabled: true });
      await expect(ocupados).toHaveCount(0);
    }
    this.anotarCambio();
  }

  // ---------- Pactos ----------

  async abrirPactos(): Promise<Locator> {
    const panel = this.panel('Pactos');
    if (!(await panel.isVisible())) {
      // En un móvil, la tarjeta ocupa el sitio de la barra.
      if (this.movil && (await this.tarjeta.isVisible())) await this.cerrarTarjeta();
      await this.pulsar(this.boton(/^Pactos/));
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
    await this.esperarAplicadas(desde);
    await expect(this.rival(a)).toContainText('espera su respuesta');
  }

  /**
   * Responde a una propuesta desde el aviso del mapa. En el móvil, durante el turno propio, el
   * aviso no cabe y se responde en el panel, al que se llega con el botón que lo anuncia.
   */
  async responder(de: string, respuesta: 'Aceptar' | 'Rechazar', foto?: string): Promise<void> {
    const deId = this.vista.jugadores.find((j) => j.apodo === de)!.id;
    await this.esperar(`la propuesta de ${de}`, () => this.#recibidas().some((p) => p.de === deId));
    if (this.movil && this.leToca) {
      const anuncio = this.page.getByRole('button', { name: /^(Propuesta de pacto|\d+ propuestas)$/ });
      await this.pulsar(anuncio);
      if (foto) await this.foto(foto);
      await this.#contestar(this.rival(de).getByRole('button', { name: respuesta }).first());
      return this.cerrarPanel('Pactos');
    }
    const aviso = this.page.getByRole('region', { name: 'Propuesta recibida' });
    // Solo se ve la más antigua: antes hay que apartar las de los demás.
    while (this.#recibidas()[0]!.de !== deId) {
      await this.#contestar(aviso.getByRole('button', { name: 'Rechazar' }));
    }
    await expect(aviso.getByText(de, { exact: true })).toBeVisible();
    if (foto) await this.foto(foto);
    await this.#contestar(aviso.getByRole('button', { name: respuesta }));
  }

  #recibidas() {
    return this.vista.propuestas.filter((p) => p.para === this.jugadorId);
  }

  async #contestar(boton: Locator): Promise<void> {
    const desde = this.mensajes.length;
    await this.pulsar(boton);
    await this.esperarAplicadas(desde);
  }

  /** Rechaza las propuestas de los bots. */
  async rechazarTodo(): Promise<void> {
    while (this.#recibidas().length) {
      await this.responder(this.jugador(this.#recibidas()[0]!.de).apodo, 'Rechazar');
    }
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
