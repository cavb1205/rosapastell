"use client";

import { useSyncExternalStore } from "react";

/**
 * Guirnalda de luces navideñas (alumbrado) sobre el encabezado.
 *
 * - Solo en temporada: del 1 de diciembre al 6 de enero (Reyes), según la
 *   fecha del navegador. Fuera de temporada no renderiza nada, así que no hace
 *   falta quitarla del código cada año.
 * - Va en posición absoluta sobre el relleno superior del encabezado: no
 *   desplaza el contenido (sin CLS) y no recibe clics.
 * - Se renderiza solo en el cliente para que una página en caché no la
 *   muestre fuera de temporada.
 */

const COLORS = ["#F89BBB", "#7A9B8A", "#D9B26F", "#CC5688"];
const BULBS = 48; // cubre hasta ~2700 px de ancho en escritorio

export function isChristmasSeason(date: Date): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

const noopSubscribe = () => () => {};

export function ChristmasLights() {
  const inSeason = useSyncExternalStore(
    noopSubscribe,
    () => isChristmasSeason(new Date()),
    () => false,
  );
  if (!inSeason) return null;

  return (
    <div
      aria-hidden="true"
      className="rp-xmas-lights pointer-events-none absolute inset-x-0 top-0 z-10 flex overflow-hidden"
    >
      {Array.from({ length: BULBS }, (_, i) => {
        const color = COLORS[i % COLORS.length];
        return (
          <svg
            key={i}
            viewBox="0 0 56 28"
            className="h-4 w-8 shrink-0 md:h-7 md:w-14"
          >
            <path d="M0 2 Q28 12 56 2" fill="none" stroke="#B8AFA4" strokeWidth="1" />
            <g
              className="rp-xmas-bulb"
              style={{ animationDelay: `${((i * 0.37) % 2.4).toFixed(2)}s` }}
            >
              <circle cx="28" cy="16" r="8" fill={color} opacity="0.18" />
              <ellipse cx="28" cy="16" rx="4" ry="5.5" fill={color} />
              <ellipse cx="26.6" cy="14" rx="1.1" ry="1.8" fill="#fff" opacity="0.7" />
            </g>
            <rect x="25.5" y="6.5" width="5" height="3.5" rx="1" fill="#8A8078" />
          </svg>
        );
      })}
    </div>
  );
}
