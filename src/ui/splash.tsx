/**
 * Startbild: Logo der Planwerkstatt mit kurzer Bewegung, rund zwei Sekunden beim Öffnen der App.
 *
 * Der dunkle Hintergrund steht schon in index.html (#splash), damit beim Start nichts aufblitzt;
 * hier kommen Logo und Linien dazu. Die App lädt währenddessen dahinter. Ein Klick oder Tastendruck
 * überspringt das Startbild; wer im System „Bewegung reduzieren“ eingestellt hat, sieht nur ein kurzes Einblenden.
 */
import { render } from 'preact';
import { Logo } from './components/Logo';

const DURATION = 2300;
const FADE = 520;

/** Geschwungene Linien, die an den Bogen der Bildmarke anknüpfen und sich von links nach rechts zeichnen. */
const FLOW = [
  'M-40 372 C 180 250, 420 470, 640 352 S 1020 214, 1240 318',
  'M-40 420 C 210 306, 430 506, 660 398 S 1040 268, 1240 372',
  'M-40 470 C 240 366, 450 540, 690 446 S 1050 330, 1240 428',
  'M-40 524 C 270 430, 470 572, 720 496 S 1070 396, 1240 486',
];

function Splash() {
  return (
    <>
      <div class="splash-glow" aria-hidden="true" />
      <svg class="splash-flow" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* nach unten versetzt, damit die Linien unter dem Logo verlaufen */}
        <g transform="translate(0 96)">
          {FLOW.map((d, i) => (
            <path key={d} d={d} pathLength={1} style={{ animationDelay: `${i * 110}ms` }} />
          ))}
        </g>
      </svg>
      <div class="splash-center">
        <Logo class="splash-logo" />
        <div class="splash-line" aria-hidden="true" />
        <p class="splash-caption">Angebote &amp; Rechnungen</p>
      </div>
    </>
  );
}

export function showSplash(): void {
  const root = document.getElementById('splash');
  if (!root) return;
  render(<Splash />, root);
  root.classList.add('splash-run');

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    root.classList.add('splash-out');
    window.removeEventListener('pointerdown', close);
    window.removeEventListener('keydown', close);
    window.setTimeout(() => {
      render(null, root);
      root.remove();
    }, FADE);
  };
  window.addEventListener('pointerdown', close);
  window.addEventListener('keydown', close);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.setTimeout(close, reduced ? 900 : DURATION);
}
