"use client";

/**
 * Dark-room theatrical light-and-shadow flat-vector SVG scene for Spatial-VisKit.
 *
 * Perspective & Lighting:
 * - Matte charcoal back wall (#141519), lighter charcoal floor (#22242a),
 *   crisp wall/floor horizon line, and subtle angled right-side room corner.
 * - White minimalist flashlight on the floor casting a luminous hot-pink
 *   spotlight cone (#ec4899 / #e91e63) with a sleek curved outer arc onto the wall.
 * - Single shared side-profile sitting Spatial-VisKit cat silhouette (`#svk-cat-silhouette`)
 *   used 1:1 for both the small matte-black cat on the floor and the large
 *   deep-berry/plum shadow cat projected onto the pink-lit wall.
 * - Clipped Voronoi cellular segmentation mosaic + subtle spatial neighbor network
 *   in crisp rose-pink lines/nodes inside the projected wall shadow.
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

// Minimal pinpoint raw-transcript specks inside the matte-black foreground cat
const RAW_TRANSCRIPT_SPECKS = [
  { cx: 64, cy: 33, r: 1.25, c: "#f9a8d4", o: 0.9 },
  { cx: 58, cy: 56, r: 1.45, c: "#f472b6", o: 0.95 },
  { cx: 69, cy: 66, r: 1.15, c: "#fce7f3", o: 0.85 },
  { cx: 47, cy: 84, r: 1.55, c: "#ec4899", o: 0.92 },
  { cx: 63, cy: 92, r: 1.25, c: "#f472b6", o: 0.88 },
  { cx: 41, cy: 106, r: 1.35, c: "#f9a8d4", o: 0.82 },
];

function jitter(a, b, seed) {
  const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

// Build gap-free organic Voronoi-like cellular mosaic in 0..110 x 0..135 local cat space
function buildCellularMosaic() {
  const dx = 11.5;
  const dy = 10.0;
  const cols = 11;
  const rows = 15;

  const vertex = (r, c) => {
    const xBase = c * dx + (r % 2 === 0 ? 0 : dx * 0.5) - 6;
    const yBase = r * dy - 4;
    const jx = jitter(r, c, 1) * 2.1;
    const jy = jitter(r, c, 2) * 1.9;
    return [+(xBase + jx).toFixed(2), +(yBase + jy).toFixed(2)];
  };

  // Subtle tonal domains inside the deep-berry/plum projected shadow
  const clusterFor = (cx, cy) => {
    if (cx >= 52 && cx <= 82 && cy >= 44 && cy <= 86) {
      return { fill: "#f472b6", fillOpacity: 0.14, group: "berry" };
    }
    if (cy < 46) {
      return { fill: "#fbcfe8", fillOpacity: 0.08, group: "head" };
    }
    if (cx < 54 && cy >= 70 && cy <= 112) {
      return { fill: "#fda4af", fillOpacity: 0.1, group: "haunch" };
    }
    return { fill: "#ffffff", fillOpacity: 0.04, group: "base" };
  };

  const cells = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const p0 = vertex(r, c);
      const p1 = vertex(r, c + 1);
      const p2 = vertex(r + 1, c + 1);
      const p3 = vertex(r + 1, c);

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

  // Organic spatial neighbor network inside the focal rose-pink cluster region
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

const APPLE_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const MOTION_TRANSITION = `transform 320ms ${APPLE_EASE}, filter 320ms ease, opacity 320ms ease`;

export default function LightBeamScene({
  activeStage = null,
  onEnterStage,
  onLeaveStage,
  onPinStage,
}) {
  const isConfigure = activeStage === "configure";
  const isLite = activeStage === "lite";
  const isFull = activeStage === "full";
  const anyActive = Boolean(activeStage);

  const handleKeyDown = (stage) => (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPinStage?.(stage);
    }
  };

  return (
    <svg
      viewBox="0 0 1440 800"
      preserveAspectRatio="xMidYMid slice"
      aria-label="Interactive Spatial-VisKit dark-room spotlight scene"
      className="w-full h-full select-none"
    >
      <defs>
        {/* Single shared side-profile cat silhouette reused 1:1 for both cats */}
        <path id="svk-cat-silhouette" d={CAT_SILHOUETTE_PATH} />

        {/* ClipPath for the Voronoi cellular mosaic & neighbor network inside the shadow cat */}
        <clipPath id="svk-shadow-cat-clip">
          <use href="#svk-cat-silhouette" />
        </clipPath>

        {/* Soft ambient bloom behind the luminous hot-pink spotlight */}
        <filter
          id="svk-spot-bloom"
          x="-12%"
          y="-15%"
          width="126%"
          height="130%"
        >
          <feGaussianBlur stdDeviation="24" />
        </filter>

        {/* Subtle feathering on the spotlight cone edge so it feels like real projected light */}
        <filter id="svk-spot-soft" x="-6%" y="-8%" width="114%" height="116%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>

        {/* Luminous hot-pink spotlight gradient sweeping from flashlight onto back wall */}
        <linearGradient
          id="svk-spotlight-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="680"
          x2="1175"
          y2="200"
        >
          <stop
            offset="0%"
            stopColor="#f472b6"
            stopOpacity={isConfigure ? 0.98 : 0.92}
          />
          <stop
            offset="24%"
            stopColor="#ec4899"
            stopOpacity={anyActive ? 0.94 : 0.88}
          />
          <stop
            offset="72%"
            stopColor="#e91e63"
            stopOpacity={isFull ? 0.92 : 0.84}
          />
          <stop
            offset="94%"
            stopColor="#db2777"
            stopOpacity={isFull ? 0.78 : 0.68}
          />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0.25" />
        </linearGradient>

        {/* Ambient pink bloom gradient */}
        <linearGradient
          id="svk-bloom-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="680"
          x2="1220"
          y2="180"
        >
          <stop offset="0%" stopColor="#ec4899" stopOpacity="0.34" />
          <stop offset="65%" stopColor="#e91e63" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0" />
        </linearGradient>

        {/* Deep-berry / plum gradient for the projected wall shadow cat */}
        <linearGradient
          id="svk-plum-shadow"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop
            offset="0%"
            stopColor="#831843"
            stopOpacity={isFull ? 0.94 : 0.86}
          />
          <stop
            offset="100%"
            stopColor="#500724"
            stopOpacity={isFull ? 0.92 : 0.84}
          />
        </linearGradient>

        {/* Floor depth gradient (#22242a slightly deepening toward foreground) */}
        <linearGradient id="svk-floor-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#22242a" />
          <stop offset="100%" stopColor="#1b1d22" />
        </linearGradient>

        {/* Right-side angled room wall gradient */}
        <linearGradient
          id="svk-sidewall-grad"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="0%"
        >
          <stop offset="0%" stopColor="#191b20" />
          <stop offset="100%" stopColor="#111216" />
        </linearGradient>

        {/* Soft dark ground shadow under flashlight */}
        <radialGradient id="svk-dark-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        {/* Subtle pink-tinted floor shadow under foreground black cat */}
        <radialGradient id="svk-pink-floor-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#831843" stopOpacity="0.65" />
          <stop offset="65%" stopColor="#be185d" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ================================================================
          DARK ROOM PERSPECTIVE ARCHITECTURE
          Back wall (#141519), lighter floor (#22242a), horizon & right corner
          ================================================================ */}
      <g className="pointer-events-none">
        {/* Back wall */}
        <rect x="0" y="0" width="1245" height="525" fill="#141519" />

        {/* Right angled side wall */}
        <polygon
          points="1245,0 1440,0 1440,655 1245,525"
          fill="url(#svk-sidewall-grad)"
        />

        {/* Charcoal floor */}
        <polygon
          points="0,525 1245,525 1440,655 1440,800 0,800"
          fill="url(#svk-floor-grad)"
        />

        {/* Crisp subtle wall/floor horizon line & room corner lines */}
        <line
          x1="0"
          y1="525"
          x2="1245"
          y2="525"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="0"
          x2="1245"
          y2="525"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="525"
          x2="1440"
          y2="655"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1.25"
        />
      </g>

      {/* ================================================================
          LUMINOUS HOT-PINK SPOTLIGHT CONE -> CURVED OUTER ARC ON BACK WALL
          (Seamless gradient falloff, soft ambient bloom, no harsh borders)
          ================================================================ */}
      <g
        className="pointer-events-none"
        style={{
          transition: "opacity 320ms ease",
          opacity: anyActive ? 1 : 0.94,
        }}
      >
        {/* Outer soft luminous bloom bleeding onto the dark room */}
        <path
          d="M 218 666 L 972 16 C 1185 130, 1235 340, 1178 525 L 238 708 Z"
          fill="url(#svk-bloom-grad)"
          filter="url(#svk-spot-bloom)"
        />

        {/* Main seamless hot-pink spotlight cone with curved outer arc */}
        <path
          d="M 218 666 L 966 22 C 1172 136, 1222 338, 1168 518 L 238 708 Z"
          fill="url(#svk-spotlight-grad)"
          filter="url(#svk-spot-soft)"
        />

        {/* Subtle perspective crease where the spotlight bends from floor onto back wall */}
        <line
          x1="382"
          y1="525"
          x2="1165"
          y2="525"
          stroke="#500724"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
      </g>

      {/* ================================================================
          STAGE 3 (UPPER-RIGHT WALL): DEEP-BERRY/PLUM PROJECTED SHADOW CAT
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore your analysis — Full Mode"
        onMouseEnter={() => onEnterStage?.("full")}
        onMouseLeave={() => onLeaveStage?.("full")}
        onFocus={() => onEnterStage?.("full")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onPinStage?.("full");
        }}
        onKeyDown={handleKeyDown("full")}
        className="cursor-pointer outline-none focus:outline-none"
      >
        {/* Invisible generous hit area covering shadow cat + label */}
        <rect x="655" y="135" width="465" height="380" fill="transparent" />

        {/* Exact same side-profile cat silhouette scaled 2.65x onto the pink wall */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: isFull
              ? "translateY(-3px) scale(1.024)"
              : "translateY(0) scale(1)",
            filter: isFull
              ? "drop-shadow(0 18px 36px rgba(80, 7, 36, 0.45))"
              : "drop-shadow(0 10px 24px rgba(80, 7, 36, 0.25))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(822, 152) scale(2.65)">
            {/* Deep-berry / plum projected shadow base */}
            <use href="#svk-cat-silhouette" fill="url(#svk-plum-shadow)" />

            {/* Clipped Voronoi cellular mosaic + spatial neighbor network in crisp rose-pink */}
            <g clipPath="url(#svk-shadow-cat-clip)">
              <g
                style={{
                  opacity: isFull ? 1 : 0.85,
                  transition: "opacity 320ms ease",
                }}
              >
                {MOSAIC.cells.map((cell) => (
                  <polygon
                    key={cell.id}
                    points={cell.points}
                    fill={cell.fill}
                    fillOpacity={
                      isFull
                        ? Math.min(0.28, cell.fillOpacity + 0.08)
                        : cell.fillOpacity
                    }
                    stroke="#f9a8d4"
                    strokeOpacity={isFull ? 0.42 : 0.24}
                    strokeWidth="0.38"
                  />
                ))}
              </g>

              {/* Crisp spatial neighbor network edges + centroid nodes */}
              <g
                style={{
                  opacity: isFull ? 1 : 0.78,
                  transition: "opacity 320ms ease",
                }}
              >
                {MOSAIC.edges.map((edge) => (
                  <line
                    key={edge.id}
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    stroke="#fbcfe8"
                    strokeWidth={isFull ? 0.48 : 0.38}
                    strokeOpacity={isFull ? 0.85 : 0.55}
                  />
                ))}
                {MOSAIC.berryNodes.map((node) => (
                  <circle
                    key={`n-${node.id}`}
                    cx={node.nx}
                    cy={node.ny}
                    r={isFull ? 1.45 : 1.1}
                    fill="#fce7f3"
                    fillOpacity={isFull ? 0.98 : 0.82}
                    stroke="#ec4899"
                    strokeWidth="0.32"
                  />
                ))}
              </g>
            </g>
          </g>
        </g>

        {/* Clean label positioned inside the pink wall spotlight beside the shadow cat */}
        <g transform="translate(705, 282)">
          <text
            x="0"
            y="0"
            fill="#ffffff"
            fontSize="18"
            fontWeight="700"
            letterSpacing="-0.01em"
            style={{
              filter: "drop-shadow(0 1px 6px rgba(80, 7, 36, 0.45))",
              transition: "fill 260ms ease",
            }}
          >
            Explore your analysis
          </text>
          <text
            x="188"
            y="0"
            fill="#ffffff"
            fontSize="18"
            fontWeight="700"
            style={{
              filter: "drop-shadow(0 1px 6px rgba(80, 7, 36, 0.45))",
              transform: isFull ? "translateX(4px)" : "translateX(0)",
              transition: `transform 320ms ${APPLE_EASE}, fill 260ms ease`,
            }}
          >
            →
          </text>
          <text
            x="0"
            y="22"
            fill="#fce7f3"
            fillOpacity={isFull ? 1 : 0.88}
            fontSize="11.5"
            fontWeight="700"
            letterSpacing="0.1em"
            style={{ transition: "opacity 260ms ease" }}
          >
            FULL MODE
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 2 (LOWER BEAM ON FLOOR): SMALL MATTE-BLACK SITTING CAT
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore your dataset — Lite Mode"
        onMouseEnter={() => onEnterStage?.("lite")}
        onMouseLeave={() => onLeaveStage?.("lite")}
        onFocus={() => onEnterStage?.("lite")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onPinStage?.("lite");
        }}
        onKeyDown={handleKeyDown("lite")}
        className="cursor-pointer outline-none focus:outline-none"
      >
        {/* Generous hit area around small cat + label below */}
        <rect x="340" y="455" width="235" height="255" fill="transparent" />

        {/* Subtle pink-tinted floor shadow underneath the foreground cat */}
        <ellipse
          cx="444"
          cy="622"
          rx="66"
          ry="12"
          fill="url(#svk-pink-floor-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isLite ? 0.9 : 0.72,
          }}
        />

        {/* Exact same side-profile cat silhouette at 1.18x scale */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center bottom",
            transform: isLite
              ? "translateY(-3px) scale(1.03)"
              : "translateY(0) scale(1)",
            filter: isLite
              ? "drop-shadow(0 14px 28px rgba(236, 72, 153, 0.42))"
              : "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.35))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(384, 469) scale(1.18)">
            <use href="#svk-cat-silhouette" fill="#09090b" />
            {/* Minimal pinpoint raw-transcript specks */}
            {RAW_TRANSCRIPT_SPECKS.map((d, i) => (
              <circle
                key={i}
                cx={d.cx}
                cy={d.cy}
                r={isLite ? d.r + 0.3 : d.r}
                fill={d.c}
                fillOpacity={isLite ? 1 : d.o}
                style={{ transition: "opacity 260ms ease" }}
              />
            ))}
          </g>
        </g>

        {/* Minimalist visible label cleanly below the small cat on the floor */}
        <g transform="translate(462, 676)" textAnchor="middle">
          <text
            x="-10"
            y="0"
            fill={isLite ? "#f472b6" : "#f4f4f5"}
            fontSize="17"
            fontWeight="700"
            letterSpacing="-0.01em"
            style={{ transition: "fill 260ms ease" }}
          >
            Explore your dataset
          </text>
          <text
            x="88"
            y="0"
            fill={isLite ? "#f472b6" : "#f4f4f5"}
            fontSize="17"
            fontWeight="700"
            style={{
              transform: isLite ? "translateX(4px)" : "translateX(0)",
              transition: `transform 320ms ${APPLE_EASE}, fill 260ms ease`,
            }}
          >
            →
          </text>
          <text
            x="0"
            y="21"
            fill={isLite ? "#f9a8d4" : "#a1a1aa"}
            fontSize="11.5"
            fontWeight="600"
            letterSpacing="0.1em"
            style={{ transition: "fill 260ms ease" }}
          >
            LITE MODE
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 1 (BOTTOM-LEFT ON FLOOR): WHITE MINIMALIST FLASHLIGHT
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Configure your analysis — scSpatial-Kit .toml"
        onMouseEnter={() => onEnterStage?.("configure")}
        onMouseLeave={() => onLeaveStage?.("configure")}
        onFocus={() => onEnterStage?.("configure")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onPinStage?.("configure");
        }}
        onKeyDown={handleKeyDown("configure")}
        className="cursor-pointer outline-none focus:outline-none"
      >
        {/* Generous hit area around flashlight + label */}
        <rect x="65" y="620" width="275" height="165" fill="transparent" />

        {/* Soft dark ground shadow under flashlight on the floor */}
        <ellipse
          cx="182"
          cy="730"
          rx="58"
          ry="9"
          fill="url(#svk-dark-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isConfigure ? 0.55 : 0.85,
          }}
        />

        {/* White minimalist flashlight angled upward-right (-26 deg) */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: isConfigure
              ? "translateY(-3px) scale(1.03)"
              : "translateY(0) scale(1)",
            filter: isConfigure
              ? "drop-shadow(0 10px 26px rgba(236, 72, 153, 0.45))"
              : "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.4))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(178, 704) rotate(-26)">
            {/* Matte white barrel */}
            <rect
              x="-54"
              y="-13"
              width="70"
              height="26"
              rx="6"
              fill="#f4f4f5"
            />
            {/* Subtle underside shading for crisp minimalism */}
            <rect
              x="-54"
              y="3"
              width="70"
              height="10"
              rx="4"
              fill="#d4d4d8"
              fillOpacity="0.65"
            />
            {/* Tactile grip slot */}
            <rect
              x="-42"
              y="-4"
              width="14"
              height="7"
              rx="3.5"
              fill="#52525b"
            />
            {/* Power switch button */}
            <rect
              x="-8"
              y="-16"
              width="12"
              height="4.5"
              rx="2.2"
              fill={isConfigure ? "#ec4899" : "#f472b6"}
            />
            {/* Flared white bezel head */}
            <polygon points="14,-14 48,-26 48,26 14,14" fill="#fafafa" />
            <polygon
              points="14,3 48,8 48,26 14,14"
              fill="#d4d4d8"
              fillOpacity="0.55"
            />
            {/* Crisp pink-tinted lens rim */}
            <rect
              x="45"
              y="-26"
              width="6"
              height="52"
              rx="2.5"
              fill="#ec4899"
            />
            {/* Glowing luminous lens face */}
            <ellipse
              cx="52"
              cy="0"
              rx="4"
              ry="23"
              fill="#fce7f3"
              fillOpacity={isConfigure ? 1 : 0.92}
            />
          </g>
        </g>

        {/* Minimalist visible label cleanly below the flashlight on the floor */}
        <g transform="translate(86, 750)">
          <text
            x="0"
            y="0"
            fill={isConfigure ? "#f472b6" : "#f4f4f5"}
            fontSize="17"
            fontWeight="700"
            letterSpacing="-0.01em"
            style={{ transition: "fill 260ms ease" }}
          >
            Configure your analysis
          </text>
          <text
            x="198"
            y="0"
            fill={isConfigure ? "#f472b6" : "#f4f4f5"}
            fontSize="17"
            fontWeight="700"
            style={{
              transform: isConfigure ? "translateX(4px)" : "translateX(0)",
              transition: `transform 320ms ${APPLE_EASE}, fill 260ms ease`,
            }}
          >
            →
          </text>
          <text
            x="0"
            y="20"
            fill={isConfigure ? "#f9a8d4" : "#a1a1aa"}
            fontSize="11.5"
            fontWeight="600"
            letterSpacing="0.06em"
            style={{ transition: "fill 260ms ease" }}
          >
            scSpatial-Kit .toml
          </text>
        </g>
      </g>
    </svg>
  );
}
