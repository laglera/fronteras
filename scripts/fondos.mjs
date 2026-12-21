/**
 * Genera los fondos de día y de noche del mapa a partir de imágenes de la NASA.
 *
 *   npm install --no-save sharp
 *   node scripts/fondos.mjs [carpeta-de-descargas]
 *
 * Fuentes: Blue Marble Next Generation (octubre de 2004, con relieve y
 * batimetría) y Black Marble 2016, en escala de grises. Las descargas ocupan
 * unos 30 MB y se reutilizan si ya están en la carpeta.
 *
 * El resultado usa la proyección de Miller del lienzo de 1440 × 900: la
 * longitud -169 cae en x = 0 y la latitud 80, en y = 66.
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const BASE = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images';
const FUENTES = {
  dia: `${BASE}/bmng/bmng-topography-bathymetry/october/world.topo.bathy.200410.3x21600x10800.jpg`,
  luces: `${BASE}/imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg`,
};

const LIENZO = { ancho: 1440, alto: 900 };
/** El triple del lienzo, para que el mapa siga nítido al acercarse. */
const ANCHO = 4320;
const ALTO = (ANCHO * LIENZO.alto) / LIENZO.ancho;
const SALIDA = fileURLToPath(new URL('../apps/web/public/fondos/', import.meta.url));

const RAD = Math.PI / 180;
const ESCALA = LIENZO.ancho / (2 * Math.PI);
const LONGITUD_IZQUIERDA = -169;
const miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD)) * ESCALA;
const Y0 = 66 + miller(80);
const latitudEn = (y) =>
  (2.5 * (Math.atan(Math.exp((Y0 - y) / (1.25 * ESCALA))) - Math.PI / 4)) / RAD;

const limitar = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const suavizar = (desde, hasta, v) => {
  const t = limitar((v - desde) / (hasta - desde));
  return t * t * (3 - 2 * t);
};

async function descargar(url, carpeta) {
  const destino = join(carpeta, url.slice(url.lastIndexOf('/') + 1));
  if (existsSync(destino)) return destino;
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`No se pudo descargar ${url}: ${respuesta.status}`);
  await writeFile(destino, Buffer.from(await respuesta.arrayBuffer()));
  return destino;
}

/** Pasa una imagen equirrectangular a la proyección del lienzo. */
async function proyectar(archivo, canales) {
  const w = ANCHO * 2;
  const h = ANCHO;
  const imagen = sharp(archivo, { limitInputPixels: false }).resize(w, h, { fit: 'fill' });
  const origen = await (canales === 1 ? imagen.greyscale() : imagen.toColourspace('srgb'))
    .raw()
    .toBuffer();
  const salida = new Uint8Array(ANCHO * ALTO * canales);
  for (let j = 0; j < ALTO; j++) {
    const lat = latitudEn(((j + 0.5) * LIENZO.alto) / ALTO);
    const v = limitar(((90 - lat) / 180) * h - 0.5, 0, h - 1.001);
    const fila = Math.floor(v);
    const resto = v - fila;
    for (let i = 0; i < ANCHO; i++) {
      const u = Math.round((((LONGITUD_IZQUIERDA + 180) / 360 + i / ANCHO) % 1) * w);
      const a = u % w;
      const b = (u + 1) % w;
      for (let k = 0; k < canales; k++) {
        const arriba = origen[(fila * w + a) * canales + k] + origen[(fila * w + b) * canales + k];
        const abajo =
          origen[((fila + 1) * w + a) * canales + k] + origen[((fila + 1) * w + b) * canales + k];
        salida[(j * ANCHO + i) * canales + k] = (arriba * (1 - resto) + abajo * resto) / 2;
      }
    }
  }
  return salida;
}

const desenfocar = (datos, radio) =>
  sharp(datos, { raw: { width: ANCHO, height: ALTO, channels: 1 } })
    .blur(radio)
    .toColourspace('b-w')
    .raw()
    .toBuffer();

const guardar = (datos, nombre) =>
  sharp(datos, { raw: { width: ANCHO, height: ALTO, channels: 3 } })
    .webp({ quality: 78, effort: 6, smartSubsample: true })
    .toFile(join(SALIDA, nombre));

const carpeta = process.argv[2] ?? join(tmpdir(), 'fondos-nasa');
await mkdir(carpeta, { recursive: true });
await mkdir(SALIDA, { recursive: true });

const tierra = await proyectar(await descargar(FUENTES.dia, carpeta), 3);
const luces = await proyectar(await descargar(FUENTES.luces, carpeta), 1);

const total = ANCHO * ALTO;
const luminancia = new Uint8Array(total);
/** 1 en el mar, 0 en tierra: el agua es la única zona oscura y azulada. */
const agua = new Float32Array(total);
for (let p = 0; p < total; p++) {
  const [r, g, b] = [tierra[p * 3], tierra[p * 3 + 1], tierra[p * 3 + 2]];
  luminancia[p] = 0.3 * r + 0.59 * g + 0.11 * b;
  agua[p] = suavizar(2, 14, b - Math.max(r, g)) * suavizar(110, 60, r);
}
const entorno = await desenfocar(luminancia, 6);
const halo = await desenfocar(luces, 5);

const dia = new Uint8Array(total * 3);
const noche = new Uint8Array(total * 3);
for (let p = 0; p < total; p++) {
  const y = (Math.floor(p / ANCHO) * LIENZO.alto) / ALTO;
  // La Antártida no se juega: se oscurece para que no compita con el mapa.
  const sur = 1 - 0.78 * suavizar(715, 805, y);
  const mar = agua[p];
  const relieve = luminancia[p] - entorno[p];

  // Día: sombras más abiertas y un mar menos negro que en el original.
  const base = [22, 25, 24];
  const extraMar = [2, 26, 42];
  for (let k = 0; k < 3; k++) {
    const v =
      base[k] + tierra[p * 3 + k] * (0.78 - 0.2 * mar) + extraMar[k] * mar + relieve * 0.25 * (1 - mar);
    dia[p * 3 + k] = limitar(v * sur, 0, 255);
  }

  // Noche: relieve azul oscuro y luces cálidas con un halo suave.
  const luz = limitar((luces[p] / 255) * 1.5 + (halo[p] / 255) * 0.9);
  const fondoMar = [12, 26, 52];
  const fondoTierra = [16, 27, 45];
  const brillo = [0.06, 0.095, 0.14];
  const calido = [255, 190, 112];
  for (let k = 0; k < 3; k++) {
    const suelo = fondoTierra[k] + luminancia[p] * brillo[k] + relieve * (0.2 + 0.1 * k);
    const v = (suelo * (1 - mar) + fondoMar[k] * mar) * sur;
    noche[p * 3 + k] = limitar(v + (calido[k] - v) * luz, 0, 255);
  }
}

for (const [datos, nombre] of [
  [dia, 'dia.webp'],
  [noche, 'noche.webp'],
]) {
  const { size } = await guardar(datos, nombre);
  console.log(`${nombre}: ${ANCHO} × ${ALTO}, ${(size / 1e6).toFixed(2)} MB`);
}
