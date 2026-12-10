export interface VectorMapSpec {
  seedHash: number;
  streets: Array<{ x1: number; y1: number; x2: number; y2: number; major: boolean }>;
  parkPolygon: string;
  riverPath: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a deterministic muted street-grid + park/river SVG geometry
 * seeded strictly from an Indian PIN code or address string (zero network cost).
 */
export function buildDeterministicVectorMapSpec(
  seedInput: string,
): VectorMapSpec {
  const cleanSeed = seedInput.trim() || "110001";
  const h = hashSeed(cleanSeed);
  const streets: VectorMapSpec["streets"] = [];

  const angleShift = (h % 25) - 12;
  const colBase = 48 + ((h >>> 3) % 24);
  for (let i = 0; i < 6; i += 1) {
    const x = 35 + i * colBase + (((h >>> (i * 2)) & 7) - 3);
    streets.push({
      x1: x,
      y1: -10,
      x2: x + angleShift,
      y2: 210,
      major: i % 2 === 1,
    });
  }

  const rowBase = 30 + ((h >>> 6) % 14);
  for (let j = 0; j < 6; j += 1) {
    const y = 18 + j * rowBase + (((h >>> (j + 7)) & 7) - 3);
    streets.push({
      x1: -10,
      y1: y,
      x2: 370,
      y2: y - Math.trunc(angleShift / 2),
      major: j === 1 || j === 3,
    });
  }

  const parkX = 185 + ((h >>> 11) % 70);
  const parkY = 30 + ((h >>> 15) % 55);
  const parkW = 46 + ((h >>> 18) % 28);
  const parkH = 34 + ((h >>> 21) % 22);
  const parkPolygon = [
    `${parkX},${parkY + 8}`,
    `${parkX + parkW - 10},${parkY}`,
    `${parkX + parkW},${parkY + parkH - 6}`,
    `${parkX + 12},${parkY + parkH}`,
  ].join(" ");

  const riverTop = 10 + ((h >>> 9) % 45);
  const riverEnd = 115 + ((h >>> 13) % 60);
  const riverPath = `M 120,${riverTop} C 190,${riverTop + 38} 255,${riverEnd - 35} 375,${riverEnd}`;

  return {
    seedHash: h,
    streets,
    parkPolygon,
    riverPath,
  };
}

export function DeterministicVectorMap({
  seed,
  title,
}: {
  seed: string;
  title?: string;
}) {
  const spec = buildDeterministicVectorMapSpec(seed);

  return (
    <svg
      data-testid="vector-pseudo-map"
      viewBox="0 0 360 215"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
      className="h-full w-full"
    >
      {title ? <title>{title}</title> : null}
      <rect
        x="0"
        y="0"
        width="360"
        height="215"
        fill="var(--surface-secondary)"
        fillOpacity="0.6"
      />
      <polygon
        points={spec.parkPolygon}
        fill="var(--success)"
        fillOpacity="0.18"
      />
      <path
        d={spec.riverPath}
        fill="none"
        stroke="var(--info)"
        strokeOpacity="0.28"
        strokeWidth="16"
        strokeLinecap="round"
      />
      {spec.streets.map((s, idx) => (
        <g key={`${spec.seedHash}-${idx}`}>
          {s.major ? (
            <>
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="var(--border)"
                strokeOpacity="0.85"
                strokeWidth="4.5"
              />
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="var(--card)"
                strokeOpacity="0.95"
                strokeWidth="2.5"
              />
            </>
          ) : (
            <line
              x1={s.x1}
              y1={s.y1}
              x2={s.x2}
              y2={s.y2}
              stroke="var(--border)"
              strokeOpacity="0.55"
              strokeWidth="1.25"
            />
          )}
        </g>
      ))}
    </svg>
  );
}
