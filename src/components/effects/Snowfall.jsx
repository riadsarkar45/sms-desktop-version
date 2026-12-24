import { useMemo } from "react";
import "./Snowfall.css";

/**
 * Lightweight decorative snowfall. The overlay never intercepts input,
 * and the user's reduced-motion preference is respected in CSS.
 */
export default function Snowfall() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 42 }, (_, index) => ({
        id: index,
        left: (index * 37) % 100,
        delay: -((index * 7) % 19),
        duration: 13 + ((index * 11) % 16),
        size: 5 + ((index * 13) % 9),
        drift: ((index * 17) % 81) - 40,
        opacity: 0.28 + (((index * 19) % 58) / 100),
        glyph: ["❄", "❅", "❆"][index % 3],
      })),
    [],
  );

  return (
    <div className="sm-snowfall" aria-hidden="true">
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="sm-snowfall__flake"
          style={{
            left: `${flake.left}%`,
            animationDelay: `${flake.delay}s`,
            animationDuration: `${flake.duration}s`,
            fontSize: `${flake.size}px`,
            opacity: flake.opacity,
            "--snow-drift": `${flake.drift}px`,
          }}
        >
          {flake.glyph}
        </span>
      ))}
    </div>
  );
}
