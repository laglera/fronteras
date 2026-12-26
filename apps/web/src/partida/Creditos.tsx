import type { ReactNode } from 'react';

const Enlace = ({ a, children }: { a: string; children: ReactNode }) => (
  <a href={a} target="_blank" rel="noreferrer" className="underline underline-offset-3">
    {children}
  </a>
);

/** De quién es lo que no se ha hecho para el juego. El detalle está en `CREDITOS.md`. */
export function Creditos() {
  return (
    <dl className="grid gap-5 text-lg leading-snug [&_dd]:mt-1 [&_dd]:text-niebla [&_dt]:font-bold">
      <div>
        <dt>Mapa</dt>
        <dd>
          Contornos y fronteras de{' '}
          <Enlace a="https://www.naturalearthdata.com/">Natural Earth</Enlace>, de dominio público.
        </dd>
      </div>
      <div>
        <dt>Letra</dt>
        <dd>
          <Enlace a="https://github.com/Familjen-Sthlm/Familjen-Grotesk">Familjen Grotesk</Enlace>, con
          licencia SIL Open Font License 1.1.
        </dd>
      </div>
      <div>
        <dt>Música y efectos</dt>
        <dd>
          Originales, con muestras modificadas de{' '}
          <Enlace a="https://github.com/nbrosowsky/tonejs-instruments">tonejs-instruments</Enlace>, de
          Nicholaus P. Brosowsky (arpa, chelo, violín, trompa, flauta y contrabajo), y de{' '}
          <i>Salamander Grand Piano V3</i>, de Alexander Holm (piano). Las dos, con licencia{' '}
          <Enlace a="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</Enlace>.
        </dd>
      </div>
      <div className="text-base">
        <dt className="inline font-normal! text-niebla">Imágenes de la Tierra:</dt>{' '}
        <dd className="inline">
          NASA Earth Observatory (
          <Enlace a="https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry">
            Blue Marble
          </Enlace>{' '}
          y{' '}
          <Enlace a="https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps">
            Black Marble
          </Enlace>
          )
        </dd>
      </div>
    </dl>
  );
}
