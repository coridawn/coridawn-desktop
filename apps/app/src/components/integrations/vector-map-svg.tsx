export interface VectorMapSpec {
  seedHash: number;
  streets: Array<{ x1: number; y1: number; x2: number; y2: number; major: boolean }>;
  buildings: Array<{ x: number; y: number; w: number; h: number; depth: number }>;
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
 * Generates a deterministic 2.5D/3D-styled street-grid + building blocks + park/river SVG
 * seeded strictly from an Indian PIN code or address string (zero network cost).
 */
export function buildDeterministicVectorMapSpec(
  seedInput: string,
): VectorMapSpec {
  const cleanSeed = seedInput.trim() || "110001";
  const h = hashSeed(cleanSeed);
  const streets: VectorMapSpec["streets"] = [];
  const buildings: VectorMapSpec["buildings"] = [];

  const angleShift = (h % 25) - 12;
  const colBase = 48 + ((h >>> 3) % 24);
  for (let i = 0; i < 6; i += 1) {
    const x = 35 + i * colBase + (((h >>> (i * 2)) & 7) - 3);
    streets.push({
      x1: x,
      y1: -10,
      x2: x + angleShift,
      y2: 225,
      major: i % 2 === 1,
    });
  }

  const rowBase = 32 + ((h >>> 6) % 14);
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

  // Subtle 2.5D/3D building footprints inside city blocks
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      const bit = (h >>> ((i * 4 + j) % 24)) & 3;
      if (bit === 0) continue;
      const bx = 95 + i * 56 + ((h >>> (i + 2)) % 10);
      const by = 18 + j * 42 + ((h >>> (j + 5)) % 8);
      const bw = 22 + ((h >>> (i + j + 1)) % 18);
      const bh = 16 + ((h >>> (i * 2 + j)) % 14);
      const depth = 2 + (bit % 3);
      buildings.push({ x: bx, y: by, w: bw, h: bh, depth });
    }
  }

  const parkX = 195 + ((h >>> 11) % 70);
  const parkY = 38 + ((h >>> 15) % 55);
  const parkW = 52 + ((h >>> 18) % 28);
  const parkH = 38 + ((h >>> 21) % 22);
  const parkPolygon = [
    `${parkX},${parkY + 8}`,
    `${parkX + parkW - 10},${parkY}`,
    `${parkX + parkW},${parkY + parkH - 6}`,
    `${parkX + 12},${parkY + parkH}`,
  ].join(" ");

  const riverTop = 12 + ((h >>> 9) % 45);
  const riverEnd = 120 + ((h >>> 13) % 60);
  const riverPath = `M 110,${riverTop} C 185,${riverTop + 36} 255,${riverEnd - 35} 375,${riverEnd}`;

  return {
    seedHash: h,
    streets,
    buildings,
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
      viewBox="0 0 360 220"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
      className="h-full w-full"
    >
      {title ? <title>{title}</title> : null}
      <rect
        x="0"
        y="0"
        width="360"
        height="220"
        fill="var(--surface-secondary)"
        fillOpacity="0.65"
      />
      <polygon
        points={spec.parkPolygon}
        fill="var(--success)"
        fillOpacity="0.2"
      />
      <path
        d={spec.riverPath}
        fill="none"
        stroke="var(--info)"
        strokeOpacity="0.28"
        strokeWidth="18"
        strokeLinecap="round"
      />
      {spec.buildings.map((b, idx) => (
        <g key={`${spec.seedHash}-bld-${idx}`}>
          <rect
            x={b.x + b.depth}
            y={b.y + b.depth}
            width={b.w}
            height={b.h}
            rx="2"
            fill="var(--border)"
            fillOpacity="0.45"
          />
          <rect
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx="2"
            fill="var(--card)"
            fillOpacity="0.88"
            stroke="var(--border)"
            strokeOpacity="0.5"
            strokeWidth="0.8"
          />
        </g>
      ))}
      {spec.streets.map((s, idx) => (
        <g key={`${spec.seedHash}-${idx}`}>
          {s.major ? (
            <>
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="var(--info)"
                strokeOpacity="0.32"
                strokeWidth="5.5"
              />
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="var(--card)"
                strokeOpacity="0.96"
                strokeWidth="3"
              />
            </>
          ) : (
            <line
              x1={s.x1}
              y1={s.y1}
              x2={s.x2}
              y2={s.y2}
              stroke="var(--border)"
              strokeOpacity="0.6"
              strokeWidth="1.4"
            />
          )}
        </g>
      ))}
    </svg>
  );
}
