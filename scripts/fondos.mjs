/**
 * Genera los fondos de día y de noche del mapa a partir de imágenes de la NASA.
 *
 *   npm install --no-save sharp
 *   node scripts/fondos.mjs [carpeta-de-descargas] [dia] [noche]
 *
 * Fuentes: Blue Marble Next Generation (octubre de 2004, con relieve y
 * batimetría) y Black Marble 2016, en escala de grises. Las descargas ocupan
 * unos 30 MB y se reutilizan si ya están en la carpeta.
 *
 * El resultado usa la proyección de Miller del lienzo de 1440 × 900: la
 * longitud -169 cae en x = 0 y la latitud 80, en y = 66.
 *
 * El de noche sale en teselas y a dos tamaños: el inicio solo carga lo que se
 * ve, con el detalle que pide cada pantalla. Su cuadrícula es la de Noche.tsx.
 */
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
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
/** Píxeles por unidad del lienzo: el mapa sigue nítido al acercarse, y el inicio, en pantallas grandes. */
const DETALLE_DIA = 3;
/** Con más detalle, la compresión se nota menos. */
const DETALLES_NOCHE = [
  { detalle: 3, calidad: 78 },
  { detalle: 6, calidad: 56 },
];
const TESELA = { lado: 180, columnas: 8, filas: 4, arriba: 30 };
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
async function proyectar(archivo, canales, ancho, alto) {
  const w = ancho * 2;
  const h = ancho;
  const imagen = sharp(archivo, { limitInputPixels: false }).resize(w, h, {
    fit: 'fill',
  });
  const origen = await (canales === 1 ? imagen.greyscale() : imagen.toColourspace('srgb'))
    .raw()
    .toBuffer();
  const salida = new Uint8Array(ancho * alto * canales);
  for (let j = 0; j < alto; j++) {
    const lat = latitudEn(((j + 0.5) * LIENZO.alto) / alto);
    const v = limitar(((90 - lat) / 180) * h - 0.5, 0, h - 1.001);
    const fila = Math.floor(v);
    const resto = v - fila;
    for (let i = 0; i < ancho; i++) {
      const u = Math.round((((LONGITUD_IZQUIERDA + 180) / 360 + i / ancho) % 1) * w);
      const a = u % w;
      const b = (u + 1) % w;
      for (let k = 0; k < canales; k++) {
        const arriba = origen[(fila * w + a) * canales + k] + origen[(fila * w + b) * canales + k];
        const abajo =
          origen[((fila + 1) * w + a) * canales + k] + origen[((fila + 1) * w + b) * canales + k];
        salida[(j * ancho + i) * canales + k] = (arriba * (1 - resto) + abajo * resto) / 2;
      }
    }
  }
  return salida;
}

/** El mundo es redondo: cada borde se desenfoca con lo que hay al otro lado, para que casen. */
async function desenfocar(datos, radio, ancho, alto) {
  const margen = Math.ceil(radio * 4);
  const redondo = await sharp(datos, {
    raw: { width: ancho, height: alto, channels: 1 },
  })
    .extend({ left: margen, right: margen, extendWith: 'repeat' })
    .toColourspace('b-w')
    .raw()
    .toBuffer();
  return sharp(redondo, {
    raw: { width: ancho + margen * 2, height: alto, channels: 1 },
  })
    .blur(radio)
    .extract({ left: margen, top: 0, width: ancho, height: alto })
    .toColourspace('b-w')
    .raw()
    .toBuffer();
}

const enWebp = (imagen, destino, quality = 78) =>
  imagen.webp({ quality, effort: 6, smartSubsample: true }).toFile(destino);
const enMB = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;

const carpeta = process.argv[2] ?? join(tmpdir(), 'fondos-nasa');
await mkdir(carpeta, { recursive: true });
const fuenteDia = await descargar(FUENTES.dia, carpeta);
const fuenteLuces = await descargar(FUENTES.luces, carpeta);

/** Dibuja uno de los fondos, en RGB. */
async function componer(cual, detalle) {
  const ancho = LIENZO.ancho * detalle;
  const alto = LIENZO.alto * detalle;
  const total = ancho * alto;
  const tierra = await proyectar(fuenteDia, 3, ancho, alto);
  const luminancia = new Uint8Array(total);
  /** 1 en el mar, 0 en tierra: el agua es la única zona oscura y azulada. */
  const agua = new Float32Array(total);
  for (let p = 0; p < total; p++) {
    const [r, g, b] = [tierra[p * 3], tierra[p * 3 + 1], tierra[p * 3 + 2]];
    luminancia[p] = 0.3 * r + 0.59 * g + 0.11 * b;
    agua[p] = suavizar(2, 14, b - Math.max(r, g)) * suavizar(110, 60, r);
  }
  const entorno = await desenfocar(luminancia, 2 * detalle, ancho, alto);
  const luces = cual === 'noche' && (await proyectar(fuenteLuces, 1, ancho, alto));
  const halo = luces && (await desenfocar(luces, (5 / 3) * detalle, ancho, alto));

  const salida = new Uint8Array(total * 3);
  for (let p = 0; p < total; p++) {
    const y = Math.floor(p / ancho) / detalle;
    // La Antártida no se juega: se oscurece para que no compita con el mapa.
    const sur = 1 - 0.78 * suavizar(715, 805, y);
    const mar = agua[p];
    const relieve = luminancia[p] - entorno[p];

    if (cual === 'dia') {
      // Sombras más abiertas y un mar menos negro que en el original.
      const base = [22, 25, 24];
      const extraMar = [2, 26, 42];
      for (let k = 0; k < 3; k++) {
        const v =
          base[k] +
          tierra[p * 3 + k] * (0.78 - 0.2 * mar) +
          extraMar[k] * mar +
          relieve * 0.25 * (1 - mar);
        salida[p * 3 + k] = limitar(v * sur, 0, 255);
      }
      continue;
    }

    // Relieve azul oscuro y luces cálidas con un halo suave.
    const luz = limitar((luces[p] / 255) * 1.5 + (halo[p] / 255) * 0.9);
    const fondoMar = [12, 26, 52];
    const fondoTierra = [16, 27, 45];
    const brillo = [0.06, 0.095, 0.14];
    const calido = [255, 190, 112];
    for (let k = 0; k < 3; k++) {
      const suelo = fondoTierra[k] + luminancia[p] * brillo[k] + relieve * (0.2 + 0.1 * k);
      const v = (suelo * (1 - mar) + fondoMar[k] * mar) * sur;
      salida[p * 3 + k] = limitar(v + (calido[k] - v) * luz, 0, 255);
    }
  }
  return sharp(salida, {
    raw: { width: ancho, height: alto, channels: 3 },
    limitInputPixels: false,
  });
}

const pedidos = process.argv.slice(3);
const toca = (cual) => !pedidos.length || pedidos.includes(cual);

if (toca('dia')) {
  const { size } = await enWebp(await componer('dia', DETALLE_DIA), join(SALIDA, 'dia.webp'));
  console.log(`dia.webp: ${enMB(size)}`);
}

if (toca('noche')) {
  const destino = join(SALIDA, 'noche');
  await rm(destino, { recursive: true, force: true });
  await mkdir(destino, { recursive: true });
  for (const { detalle, calidad } of DETALLES_NOCHE) {
    const mundo = await componer('noche', detalle);
    const lado = TESELA.lado * detalle;
    let bytes = 0;
    for (let f = 0; f < TESELA.filas; f++)
      for (let c = 0; c < TESELA.columnas; c++) {
        const zona = {
          left: c * lado,
          top: TESELA.arriba * detalle + f * lado,
          width: lado,
          height: lado,
        };
        const { size } = await enWebp(
          mundo.clone().extract(zona),
          join(destino, `${c}-${f}-${lado}.webp`),
          calidad,
        );
        bytes += size;
      }
    console.log(`noche, teselas de ${lado} px: ${enMB(bytes)}`);
  }
}
