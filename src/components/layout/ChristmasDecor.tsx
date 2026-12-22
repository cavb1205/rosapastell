"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/**
 * Decoración navideña del encabezado: guirnalda, gorrito sobre el corazón del
 * logo y nieve suave.
 *
 * - Solo del 1 de diciembre al 6 de enero (Reyes), según la fecha del
 *   navegador. Fuera de temporada no renderiza nada.
 * - Todo va en posición absoluta y sin eventos de puntero: no desplaza el
 *   contenido (sin CLS) ni tapa controles.
 * - Solo se animan `transform` y `opacity` de elementos HTML, que resuelve el
 *   compositor sin repintar. La nieve cae unas pocas veces y se detiene.
 */

const COLORS = ["#F89BBB", "#7A9B8A", "#D9B26F", "#CC5688"];
const BULBS = 34; // 80 px cada uno: cubre hasta 2720 px
const MOBILE_BULBS = 20; // 40 px cada uno: cubre hasta 768 px

// [posición %, tamaño px, duración s, retraso s]
const FLAKES: [number, number, number, number][] = [
  [4, 14, 11, 0], [13, 10, 9, 3.5], [21, 18, 13, 1.2], [30, 11, 10, 5.5],
  [38, 14, 12, 2.4], [47, 10, 9.5, 6.5], [55, 16, 12.5, 0.6], [64, 11, 10, 4.2],
  [72, 18, 13.5, 2], [80, 12, 9.5, 5], [88, 15, 11.5, 1.5], [95, 10, 10.5, 3],
];

export function isChristmasSeason(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

const noopSubscribe = () => () => {};

function useChristmasSeason(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => isChristmasSeason(new Date()),
    () => false,
  );
}

/** Guirnalda y nieve. Va como hijo directo del encabezado (`relative`). */
export function ChristmasDecor() {
  const inSeason = useChristmasSeason();
  const pathname = usePathname();
  if (!inSeason) return null;

  return (
    <div
      aria-hidden="true"
      className="rp-xmas-decor pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {/* Sin nieve en el checkout: ahí nada debe distraer de la compra. */}
      {!pathname.startsWith("/checkout") &&
        FLAKES.map(([left, size, duration, delay], i) => (
          <span
            key={left}
            className={`rp-xmas-flake absolute inset-y-0 ${i % 2 ? "hidden md:block" : ""}`}
            style={{
              left: `${left}%`,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width={size}
              height={size}
              fill="none"
              stroke="#F8A4BE"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 3.5l3 3 3-3M9 20.5l3-3 3 3" />
            </svg>
          </span>
        ))}

      <div className="absolute left-0 top-0 flex">
        {Array.from({ length: BULBS }, (_, i) => {
          const color = COLORS[i % COLORS.length];
          return (
            <span
              key={i}
              className={`relative h-5 w-10 shrink-0 md:h-10 md:w-20 ${
                i >= MOBILE_BULBS ? "hidden md:block" : "block"
              }`}
            >
              <svg viewBox="0 0 80 40" className="absolute inset-0 h-full w-full">
                <path d="M0 2Q40 20 80 2" fill="none" stroke="#8A8078" strokeWidth="1.4" />
                <path d="M40 15c5 3 8 8 8 12.500a8 8 0 0 1-16 0c0-4.5 3-9.5 8-12.500z" fill={color} />
                <ellipse cx="37" cy="25" rx="1.7" ry="3.2" fill="#fff" opacity="0.75" />
                <rect x="36" y="9.5" width="8" height="6.5" rx="1.5" fill="#5E5550" />
              </svg>
              <span
                className="rp-xmas-glow absolute inset-x-0 top-0 h-[140%]"
                style={{
                  background: `radial-gradient(circle closest-side at 50% 46%, ${color}99, transparent 80%)`,
                  animationDelay: `${-((i * 7) % 5) * 0.5}s`,
                }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Gorrito ladeado sobre el lado derecho del corazón del logo, para que el
 * corazón se siga reconociendo. Las medidas son porcentajes de
 * `/logo-rosapastell.png`: el corazón ocupa del 40 % al 48 % del ancho.
 */
export function ChristmasLogoHat() {
  if (!useChristmasSeason()) return null;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 80"
      className="rp-xmas-decor pointer-events-none absolute z-20"
      style={{ left: "43.7%", top: "-6.5%", width: "5.8%", rotate: "24deg" }}
    >
      <path d="M12 60C16 28 36 6 60 8c18 2 28 16 30 36-6-8-12-11-17-10 5 8 8 16 9 26z" fill="#CC5688" />
      <path d="M58 16c8 5 13 11 15 18 3 8 7 16 8 24" fill="none" stroke="#A83368" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
      <rect x="5" y="55" width="84" height="19" rx="9.5" fill="#fff" stroke="#FBCAD8" strokeWidth="2.5" />
      <circle cx="90" cy="47" r="8.5" fill="#fff" stroke="#FBCAD8" strokeWidth="2.5" />
    </svg>
  );
}
