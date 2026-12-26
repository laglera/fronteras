import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Noche } from '../src/mapa/Noche';
import { PAUSA_MS } from '../src/mapa/giro';

/** Animaciones en marcha: jsdom no sabe animar. */
let enMarcha = 0;

beforeEach(() => {
  enMarcha = 0;
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 940,
    height: 900,
  } as DOMRect);
  Element.prototype.animate = () => {
    enMarcha++;
    return { currentTime: 0, onfinish: null, cancel: () => enMarcha-- } as unknown as Animation;
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

function ocultar(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
}

it('se para con la pestaña oculta y sigue al volver', () => {
  const { unmount } = render(<Noche />);
  expect(enMarcha).toBe(1);
  ocultar(true);
  expect(enMarcha).toBe(0);
  ocultar(false);
  expect(enMarcha).toBe(1);
  unmount();
  expect(enMarcha).toBe(0);
});

it('se para al agarrarlo y sigue un rato después de soltarlo', () => {
  const { container } = render(<Noche />);
  const mapa = container.firstElementChild!;
  fireEvent.pointerDown(mapa, { pointerId: 1, isPrimary: true, button: 0 });
  expect(enMarcha).toBe(0);
  fireEvent.pointerUp(mapa, { pointerId: 1 });
  act(() => void vi.advanceTimersByTime(PAUSA_MS - 1));
  expect(enMarcha).toBe(0);
  act(() => void vi.advanceTimersByTime(1));
  expect(enMarcha).toBe(1);
});

it('no añade nada que leer ni que pulsar', () => {
  const { container } = render(<Noche />);
  expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('button, a, [tabindex]')).toBeNull();
  expect(container.textContent).toBe('');
});
