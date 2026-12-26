![Fronteras: el nombre del juego en letras partidas en varios colores sobre un mapa del mundo, con peones y dos tanques enfrentados](docs/imagenes/readme-cabecera.jpg)

# Fronteras

**Alíate. Conquista. Traiciona.**

Se juega en **<https://fronterasgame.pages.dev>**

Juego de estrategia por turnos para el navegador, de 2 a 4 jugadores.

Todo el mapa está repartido desde el principio, y cada partida empieza con un reparto distinto. El número de cada territorio son sus tropas. Se pasa de uno a otro si se tocan o si los une una ruta marítima, y conquistarlo cuesta las tropas que tenga más tres, que son las que se quedan siempre en cada territorio. En la primera ronda no se ataca.

En cada turno llegan tropas nuevas: dos por cada territorio grande, una por cada pequeño y algunas más por cada continente entero. Gana quien llega a 18 territorios (24 si juegan dos) o tiene más que nadie al acabar la ronda 10. Los jugadores pueden aliarse, y traicionarse.

- Partidas privadas con amigos mediante un enlace
- Partidas aleatorias
- Revancha en la misma sala, con otro reparto
- 32 territorios, 6 continentes y 10 rondas

![Una partida en el ordenador y en el móvil: el mapa del mundo repartido entre cuatro jugadores y, sobre el territorio elegido, una rueda con lo que se puede hacer con él](docs/imagenes/readme-partida.png)

**Estado:** primera versión publicada.

## Cómo está hecho

- **TypeScript de punta a punta.** Las reglas están en un paquete común, `packages/engine`, sin red ni reloj. El servidor juega con ellas, y la web las consulta para enseñar lo que se puede hacer.
- **Web:** React y Vite, en Cloudflare Pages.
- **Servidor:** Cloudflare Workers. Cada partida es un Durable Object que guarda su estado.
- **Tiempo real por WebSocket.** Quien recarga o pierde la conexión vuelve a su sitio en la misma partida.
- **Decide el servidor.** Comprueba cada orden con las reglas antes de aplicarla: la web no puede saltárselas.
- **Equilibrio con simulaciones.** Los repartos iniciales se han comprobado con partidas entre bots, para que ninguna zona salga con ventaja.
- **Pruebas:** más de 500 de unidad y de integración, partidas completas en Chromium y pruebas más cortas en Firefox y en WebKit, el motor de Safari.

## Ponerlo en marcha

Hace falta Node 24 o posterior.

```sh
git clone https://github.com/laglera/fronteras.git
cd fronteras
npm ci
npm run dev
```

El juego se abre en <http://localhost:5173>. No hace falta ninguna cuenta. `npm run check` pasa los tipos, el estilo del código y las pruebas.

## Créditos

Los fondos del mapa se generan con `scripts/fondos.mjs` a partir de imágenes de la NASA:

- Día: [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry), octubre de 2004. NASA Earth Observatory.
- Noche: [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps). NASA Earth Observatory.

La NASA no patrocina ni respalda este juego.

La música y los efectos son originales, con muestras modificadas de dos colecciones de instrumentos, las dos con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/):

- Arpa, chelo, violín, trompa, flauta y contrabajo: [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments), de Nicholaus P. Brosowsky.
- Piano: *Salamander Grand Piano V3*, de Alexander Holm.

El resto de los créditos está en [`apps/web/CREDITOS.md`](apps/web/CREDITOS.md).
