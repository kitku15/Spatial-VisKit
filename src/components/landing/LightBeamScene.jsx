"use client";

/**
 * Editorial light-and-shadow flat-vector SVG scene for the Spatial-VisKit landing page.
 *
 * Uses a SINGLE shared side-profile sitting cat silhouette (`#svk-cat-silhouette`)
 * for both the small foreground matte-black cat (Stage 2) and the large projected
 * shadow cat (Stage 3), ensuring exact 1:1 geometric correspondence.
 *
 * All 3 elements + their minimalist labels are interactive buttons (`onSelectStage`).
 */

// Single shared side-profile sitting cat path in normalized 0..110 x 0..135 coordinates (facing right)
const CAT_SILHOUETTE_PATH = `
  M 20 128
  C 11 127, 4 119, 4 107
  C 4 95, 11 86, 17 86
  C 21 86, 22 90, 19 93
  C 15 96, 13 102, 14 109
  C 15 116, 20 120, 26 120
  C 24 104, 28 84, 39 68
  C 46 57, 50 47, 51 37
  C 48 31, 48 23, 51 17
  L 53 7
  C 54 4, 57 4, 59 7
  L 64 15
  C 66 15, 68 15, 70 15
  L 74 8
  C 76 5, 79 5, 79 9
  L 79 19
  C 83 22, 85 26, 86 29
  C 90 31, 92 33, 91 36
  C 90 38, 86 39, 83 40
  C 82 43, 79 45, 75 46
  C 78 55, 80 68, 79 84
  C 79 98, 78 111, 80 121
  C 83 122, 86 124, 86 127
  C 86 128, 84 128, 81 128
  L 66 128
  C 64 128, 63 126, 63 124
  L 63 114
  C 58 118, 52 121, 47 123
  L 54 124
  C 57 124, 58 126, 58 128
  Z
`;

// Subtle pinpoint raw-transcript specks inside the matte-black cat (local 0..110 x 0..135)
const RAW_TRANSCRIPT_SPECKS = [
  { cx: 64, cy: 33, r: 1.35, c: "#f48fb1", o: 0.9 },
  { cx: 58, cy: 56, r: 1.6, c: "#d81b60", o: 0.95 },
  { cx: 69, cy: 66, r: 1.25, c: "#ffd9da", o: 0.85 },
  { cx: 47, cy: 84, r: 1.75, c: "#d81b60", o: 0.9 },
  { cx: 63, cy: 92, r: 1.35, c: "#eb638b", o: 0.9 },
  { cx: 41, cy: 106, r: 1.5, c: "#f48fb1", o: 0.8 },
];

// Deterministic hash in [-1, 1] for organic Voronoi-like cell vertex jitter
function jitter(a, b, seed) {
  const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

// Build gap-free organic cellular mosaic (jittered dual hex/Voronoi polygons) in 0..110 x 0..135
function buildCellularMosaic() {
  const dx = 11.5;
  const dy = 10.0;
  const cols = 11;
  const rows = 15;

  // Jittered vertex grid for seamless shared edges between neighboring cells
  const vertex = (r, c) => {
    const xBase = c * dx + (r % 2 === 0 ? 0 : dx * 0.5) - 6;
    const yBase = r * dy - 4;
    const jx = jitter(r, c, 1) * 2.1;
    const jy = jitter(r, c, 2) * 1.9;
    return [+(xBase + jx).toFixed(2), +(yBase + jy).toFixed(2)];
  };

  // Spatial domain assignment -> 4 muted editorial cluster tints
  const clusterFor = (cx, cy) => {
    // Upper torso / chest focal cluster (berry-rose + neighbor network)
    if (cx >= 52 && cx <= 82 && cy >= 44 && cy <= 86) {
      return { fill: "#d81b60", fillOpacity: 0.13, group: "berry" };
    }
    // Head & ears (cool slate)
    if (cy < 46) {
      return { fill: "#64748b", fillOpacity: 0.12, group: "slate" };
    }
    // Haunch / lower back (faint warm amber)
    if (cx < 54 && cy >= 70 && cy <= 112) {
      return { fill: "#d97706", fillOpacity: 0.11, group: "amber" };
    }
    // Remaining tissue base (soft neutral slate-rose)
    return { fill: "#94a3b8", fillOpacity: 0.08, group: "mist" };
  };

  const cells = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      // Build organic 6-sided cell using midpoints + jittered vertices
      const p0 = vertex(r, c);
      const p1 = vertex(r, c + 1);
      const p2 = vertex(r + 1, c + 1);
      const p3 = vertex(r + 1, c);

      // Subdivide into a clean organic pentagon/hexagon by offsetting edges slightly
      const mTop = [
        +((p0[0] + p1[0]) * 0.5 + jitter(r, c, 3) * 1.1).toFixed(2),
        +((p0[1] + p1[1]) * 0.5 - 1.2).toFixed(2),
      ];
      const mBot = [
        +((p2[0] + p3[0]) * 0.5 + jitter(r + 1, c, 3) * 1.1).toFixed(2),
        +((p2[1] + p3[1]) * 0.5 - 1.2).toFixed(2),
      ];
      const pts = [p0, mTop, p1, p2, mBot, p3];
      const cx = +(pts.reduce((s, p) => s + p[0], 0) / pts.length).toFixed(2);
      const cy = +(pts.reduce((s, p) => s + p[1], 0) / pts.length).toFixed(2);

      // Keep only cells overlapping the cat's bounding box
      if (cx < 0 || cx > 102 || cy < 2 || cy > 134) continue;

      const style = clusterFor(cx, cy);
      cells.push({
        id: `${r}-${c}`,
        points: pts.map((p) => `${p[0]},${p[1]}`).join(" "),
        cx,
        cy,
        ...style,
      });
    }
  }

  // Build crisp spatial neighbor network inside the berry-rose cluster region
  // Build organic spatial neighbor network inside the berry-rose cluster region
  const berryNodes = cells
    .filter(
      (cell) =>
        cell.group === "berry" &&
        cell.cx >= 54 &&
        cell.cx <= 80 &&
        cell.cy >= 46 &&
        cell.cy <= 85,
    )
    .map((cell, idx) => ({
      ...cell,
      nx: +(cell.cx + jitter(idx, 5, 9) * 3.2).toFixed(2),
      ny: +(cell.cy + jitter(idx, 7, 11) * 2.6).toFixed(2),
    }));

  const edges = [];
  for (let i = 0; i < berryNodes.length; i++) {
    for (let j = i + 1; j < berryNodes.length; j++) {
      const a = berryNodes[i];
      const b = berryNodes[j];
      const dist = Math.hypot(a.nx - b.nx, a.ny - b.ny);
      if (dist > 6 && dist < 15.2) {
        edges.push({
          id: `${a.id}_${b.id}`,
          x1: a.nx,
          y1: a.ny,
          x2: b.nx,
          y2: b.ny,
        });
      }
    }
  }

  return { cells, berryNodes, edges };
}

const MOSAIC = buildCellularMosaic();

export default function LightBeamScene({
  hoveredStage = null,
  activeStage = null,
  onHoverStage,
  onSelectStage,
}) {
  const isConfigure =
    hoveredStage === "configure" || activeStage === "configure";
  const isLite = hoveredStage === "lite" || activeStage === "lite";
  const isFull = hoveredStage === "full" || activeStage === "full";

  const handleKeyDown = (stage) => (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectStage?.(stage);
    }
  };

  return (
    <svg
      viewBox="0 0 1200 560"
      preserveAspectRatio="xMidYMid meet"
      aria-label="Interactive Spatial-VisKit workflow scene"
      className="w-full h-full select-none"
    >
      <defs>
        {/* Single shared side-profile cat silhouette reused for both cats */}
        <path id="svk-cat-silhouette" d={CAT_SILHOUETTE_PATH} />

        {/* ClipPath for the Voronoi cellular mosaic & neighbor network inside the shadow cat */}
        <clipPath id="svk-shadow-cat-clip">
          <use href="#svk-cat-silhouette" />
        </clipPath>

        {/* Soft diagonal berry-pink light beam */}
        <linearGradient id="svk-beam-grad" x1="14%" y1="78%" x2="82%" y2="18%">
          <stop
            offset="0%"
            stopColor="var(--primary)"
            stopOpacity={isConfigure ? 0.28 : 0.18}
          />
          <stop
            offset="40%"
            stopColor="#eb638b"
            stopOpacity={isLite ? 0.15 : 0.09}
          />
          <stop
            offset="76%"
            stopColor="#ffd9da"
            stopOpacity={isFull ? 0.2 : 0.1}
          />
          <stop offset="100%" stopColor="#ffd9da" stopOpacity="0" />
        </linearGradient>

        {/* Tight glow near the flashlight lens */}
        <linearGradient id="svk-lens-cone" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop
            offset="0%"
            stopColor="var(--primary)"
            stopOpacity={isConfigure ? 0.42 : 0.26}
          />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>

        {/* Soft translucent rose/gray fill for the projected cat shadow */}
        <linearGradient
          id="svk-shadow-grad"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop
            offset="0%"
            stopColor="#efe9ee"
            stopOpacity={isFull ? 0.92 : 0.78}
          />
          <stop
            offset="100%"
            stopColor="#f9ecef"
            stopOpacity={isFull ? 0.85 : 0.65}
          />
        </linearGradient>

        {/* Soft floor ground shadow */}
        <radialGradient id="svk-ground-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#18181b" stopOpacity="0.11" />
          <stop offset="100%" stopColor="#18181b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ================================================================
          LIGHT BEAM CONE (non-interactive background atmosphere)
          ================================================================ */}
      <g className="pointer-events-none transition-opacity duration-300">
        <polygon
          points="224,412 855,34 965,382 238,442"
          fill="url(#svk-beam-grad)"
        />
        <polygon
          points="224,412 365,332 390,425 238,442"
          fill="url(#svk-lens-cone)"
        />
        {/* Crisp architectural guide rays */}
        <line
          x1="224"
          y1="412"
          x2="855"
          y2="34"
          stroke="var(--primary)"
          strokeOpacity={isConfigure || isFull ? 0.24 : 0.11}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <line
          x1="238"
          y1="442"
          x2="965"
          y2="382"
          stroke="var(--primary)"
          strokeOpacity={isConfigure || isLite ? 0.2 : 0.09}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
      </g>

      {/* ================================================================
          STAGE 3 (UPPER-RIGHT): LARGE PROJECTED SHADOW CAT (FULL MODE)
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore your analysis — Full Mode"
        onMouseEnter={() => onHoverStage?.("full")}
        onMouseLeave={() => onHoverStage?.(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectStage?.("full");
        }}
        onKeyDown={handleKeyDown("full")}
        className="cursor-pointer outline-none focus-visible:opacity-100"
      >
        {/* Invisible generous hit area around shadow cat + label */}
        <rect x="650" y="40" width="420" height="355" fill="transparent" />

        {/* Soft ground reflection */}
        <ellipse
          cx="788"
          cy="374"
          rx="116"
          ry="11"
          fill="url(#svk-ground-shadow)"
          className="pointer-events-none"
        />

        {/* Exact same side-profile cat silhouette scaled 2.38x */}
        <g
          transform="translate(676, 66) scale(2.38)"
          className="transition-all duration-300"
        >
          {/* Soft shadow fill */}
          <use href="#svk-cat-silhouette" fill="url(#svk-shadow-grad)" />

          {/* Clipped Voronoi cellular segmentation mosaic + neighbor network */}
          <g clipPath="url(#svk-shadow-cat-clip)">
            {/* Organic cell-segmentation polygons */}
            <g style={{ opacity: isFull ? 1 : 0.85 }}>
              {MOSAIC.cells.map((cell) => (
                <polygon
                  key={cell.id}
                  points={cell.points}
                  fill={cell.fill}
                  fillOpacity={
                    isFull
                      ? Math.min(0.28, cell.fillOpacity + 0.06)
                      : cell.fillOpacity
                  }
                  stroke="#64748b"
                  strokeOpacity={isFull ? 0.28 : 0.17}
                  strokeWidth="0.42"
                />
              ))}
            </g>

            {/* Spatial neighbor network edges + centroid nodes in focal berry cluster */}
            <g style={{ opacity: isFull ? 0.95 : 0.65 }}>
              {MOSAIC.edges.map((edge) => (
                <line
                  key={edge.id}
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke="var(--accent)"
                  strokeWidth="0.38"
                  strokeOpacity={isFull ? 0.55 : 0.35}
                />
              ))}
              {MOSAIC.berryNodes.map((node) => (
                <circle
                  key={`n-${node.id}`}
                  cx={node.nx}
                  cy={node.ny}
                  r={isFull ? 1.25 : 1.05}
                  fill="var(--primary)"
                  fillOpacity={isFull ? 0.85 : 0.6}
                  stroke="#ffffff"
                  strokeWidth="0.32"
                />
              ))}
            </g>
          </g>

          {/* Crisp architectural silhouette outline (illuminates on hover/active) */}
          <use
            href="#svk-cat-silhouette"
            fill="none"
            stroke="var(--primary)"
            strokeOpacity={isFull ? 0.55 : 0.16}
            strokeWidth={isFull ? 0.65 : 0.45}
          />
        </g>

        {/* Minimalist visible label beside the large shadow cat */}
        <g transform="translate(918, 224)">
          <text
            x="0"
            y="0"
            fill={isFull ? "var(--primary)" : "#18181b"}
            fontSize="15"
            fontWeight="700"
            letterSpacing="-0.01em"
            className="transition-colors duration-200"
          >
            Explore your analysis →
          </text>
          <text
            x="0"
            y="20"
            fill={isFull ? "var(--accent)" : "#6b7280"}
            fontSize="11"
            fontWeight="600"
            letterSpacing="0.08em"
          >
            FULL MODE
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 2 (CENTER): SMALL MATTE-BLACK CAT SILHOUETTE (LITE MODE)
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore your dataset — Lite Mode"
        onMouseEnter={() => onHoverStage?.("lite")}
        onMouseLeave={() => onHoverStage?.(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectStage?.("lite");
        }}
        onKeyDown={handleKeyDown("lite")}
        className="cursor-pointer outline-none"
      >
        {/* Generous hit area around small cat + label below */}
        <rect x="455" y="238" width="195" height="200" fill="transparent" />

        {/* Soft ground shadow */}
        <ellipse
          cx="542"
          cy="380"
          rx="52"
          ry="7"
          fill="url(#svk-ground-shadow)"
          className="pointer-events-none"
        />

        {/* Exact same side-profile cat silhouette at 1.0x scale */}
        <g transform="translate(492, 249) scale(1.0)">
          {/* Subtle hover/active halo */}
          {isLite && (
            <use
              href="#svk-cat-silhouette"
              fill="none"
              stroke="var(--primary)"
              strokeOpacity="0.45"
              strokeWidth="4"
            />
          )}
          <use
            href="#svk-cat-silhouette"
            fill="#18181b"
            stroke={isLite ? "var(--primary)" : "none"}
            strokeWidth={isLite ? 1.4 : 0}
          />
          {/* Minimal pinpoint raw-transcript specks (6 subtle points) */}
          {RAW_TRANSCRIPT_SPECKS.map((d, i) => (
            <circle
              key={i}
              cx={d.cx}
              cy={d.cy}
              r={isLite ? d.r + 0.35 : d.r}
              fill={d.c}
              fillOpacity={isLite ? 1 : d.o}
            />
          ))}
        </g>

        {/* Minimalist visible label cleanly below the small black cat */}
        <g transform="translate(546, 408)" textAnchor="middle">
          <text
            x="0"
            y="0"
            fill={isLite ? "var(--primary)" : "#18181b"}
            fontSize="15"
            fontWeight="700"
            letterSpacing="-0.01em"
            className="transition-colors duration-200"
          >
            Explore your dataset →
          </text>
          <text
            x="0"
            y="20"
            fill={isLite ? "var(--accent)" : "#6b7280"}
            fontSize="11"
            fontWeight="600"
            letterSpacing="0.08em"
          >
            LITE MODE
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 1 (MID-LEFT): MATTE-BLACK FLASHLIGHT (CONFIGURE ANALYSIS)
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Configure your analysis — scSpatial-Kit .toml"
        onMouseEnter={() => onHoverStage?.("configure")}
        onMouseLeave={() => onHoverStage?.(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectStage?.("configure");
        }}
        onKeyDown={handleKeyDown("configure")}
        className="cursor-pointer outline-none"
      >
        {/* Generous hit area around flashlight + label */}
        <rect x="65" y="340" width="240" height="165" fill="transparent" />

        {/* Soft ground shadow under flashlight */}
        <ellipse
          cx="188"
          cy="474"
          rx="44"
          ry="7"
          fill="url(#svk-ground-shadow)"
          className="pointer-events-none"
        />

        {/* Minimalist matte-black flashlight angled upward-right (-28 deg) */}
        <g transform="translate(182, 444) rotate(-28)">
          {/* Hover/active glow halo */}
          {isConfigure && (
            <rect
              x="-52"
              y="-15"
              width="102"
              height="30"
              rx="8"
              fill="none"
              stroke="var(--primary)"
              strokeOpacity="0.35"
              strokeWidth="2.5"
            />
          )}
          {/* Main barrel */}
          <rect x="-48" y="-11" width="62" height="22" rx="4" fill="#18181b" />
          {/* Subtle grip grooves */}
          <line
            x1="-38"
            y1="-6"
            x2="-38"
            y2="6"
            stroke="#3f3f46"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="-32"
            y1="-6"
            x2="-32"
            y2="6"
            stroke="#3f3f46"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="-26"
            y1="-6"
            x2="-26"
            y2="6"
            stroke="#3f3f46"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Power switch button */}
          <rect
            x="-6"
            y="-14"
            width="11"
            height="4"
            rx="2"
            fill={isConfigure ? "var(--primary)" : "#eb638b"}
          />
          {/* Flared bezel head */}
          <polygon points="12,-12 40,-21 40,21 12,12" fill="#27272a" />
          {/* Crisp berry-pink lens rim */}
          <rect
            x="38"
            y="-21"
            width="6"
            height="42"
            rx="2"
            fill="var(--primary)"
          />
          {/* Glowing lens face */}
          <ellipse
            cx="45"
            cy="0"
            rx="3.2"
            ry="19"
            fill="#ffd9da"
            fillOpacity={isConfigure ? 0.98 : 0.85}
          />
        </g>

        {/* Minimalist visible label neatly above/beside the flashlight */}
        <g transform="translate(86, 378)">
          <text
            x="0"
            y="0"
            fill={isConfigure ? "var(--primary)" : "#18181b"}
            fontSize="15"
            fontWeight="700"
            letterSpacing="-0.01em"
            className="transition-colors duration-200"
          >
            Configure your analysis →
          </text>
          <text
            x="0"
            y="20"
            fill={isConfigure ? "var(--accent)" : "#6b7280"}
            fontSize="11"
            fontWeight="600"
            letterSpacing="0.06em"
          >
            scSpatial-Kit .toml
          </text>
        </g>
      </g>
    </svg>
  );
}
