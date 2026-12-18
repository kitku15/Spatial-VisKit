"use client";

import { LOGO_CAT_PATH } from "./catSilhouettePath";

/**
 * Dark-room theatrical light-and-shadow flat-vector SVG scene for Spatial-VisKit.
 *
 * - Exact 1:1 Spatial-VisKit logo cat silhouette (`LOGO_CAT_PATH`):
 *     * Small foreground matte-black cat has the exact yellow eyes + pink nose from logo.svg.
 *     * Large wall shadow cat is silhouette-only in deep charcoal-berry (#3b0822 -> #240414)
 *       with a clipped Voronoi cellular mosaic + spatial neighbor network.
 * - Interactive 3-stage hover lighting choreography (360ms Apple cubic-bezier, reduced-motion safe):
 *     * Hover Flashlight: lens pulses brighter and illuminates the full wide pink beam.
 *     * Hover Small Cat:  spotlight smoothly narrows onto the floor cat while dimming the wall shadow.
 *     * Hover Big Shadow: wall shadow + Voronoi cells + spatial network glow luminous magenta.
 */

function jitter(a, b, seed) {
  const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

// Build gap-free organic Voronoi-like cellular mosaic in 0..88 x 0..132 local cat space
function buildCellularMosaic() {
  const dx = 10.8;
  const dy = 9.8;
  const cols = 10;
  const rows = 15;

  const vertex = (r, c) => {
    const xBase = c * dx + (r % 2 === 0 ? 0 : dx * 0.5) - 6;
    const yBase = r * dy - 4;
    const jx = jitter(r, c, 1) * 1.9;
    const jy = jitter(r, c, 2) * 1.8;
    return [+(xBase + jx).toFixed(2), +(yBase + jy).toFixed(2)];
  };

  const clusterFor = (cx, cy) => {
    if (cx >= 40 && cx <= 76 && cy >= 48 && cy <= 88) {
      return { fill: "#f472b6", fillOpacity: 0.16, group: "berry" };
    }
    if (cy < 48) {
      return { fill: "#fbcfe8", fillOpacity: 0.08, group: "head" };
    }
    if (cx < 44 && cy >= 64 && cy <= 112) {
      return { fill: "#fda4af", fillOpacity: 0.11, group: "haunch" };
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
        +((p0[0] + p1[0]) * 0.5 + jitter(r, c, 3) * 1.0).toFixed(2),
        +((p0[1] + p1[1]) * 0.5 - 1.1).toFixed(2),
      ];
      const mBot = [
        +((p2[0] + p3[0]) * 0.5 + jitter(r + 1, c, 3) * 1.0).toFixed(2),
        +((p2[1] + p3[1]) * 0.5 - 1.1).toFixed(2),
      ];
      const pts = [p0, mTop, p1, p2, mBot, p3];
      const cx = +(pts.reduce((s, p) => s + p[0], 0) / pts.length).toFixed(2);
      const cy = +(pts.reduce((s, p) => s + p[1], 0) / pts.length).toFixed(2);

      if (cx < -2 || cx > 90 || cy < 0 || cy > 134) continue;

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

  // Organic spatial neighbor network inside the focal rose-pink torso cluster
  const berryNodes = cells
    .filter(
      (cell) =>
        cell.group === "berry" &&
        cell.cx >= 42 &&
        cell.cx <= 73 &&
        cell.cy >= 50 &&
        cell.cy <= 86,
    )
    .map((cell, idx) => ({
      ...cell,
      nx: +(cell.cx + jitter(idx, 5, 9) * 2.8).toFixed(2),
      ny: +(cell.cy + jitter(idx, 7, 11) * 2.4).toFixed(2),
    }));

  const edges = [];
  for (let i = 0; i < berryNodes.length; i++) {
    for (let j = i + 1; j < berryNodes.length; j++) {
      const a = berryNodes[i];
      const b = berryNodes[j];
      const dist = Math.hypot(a.nx - b.nx, a.ny - b.ny);
      if (dist > 5.5 && dist < 14.5) {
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
const MOTION_TRANSITION = `transform 360ms ${APPLE_EASE}, filter 360ms ease, opacity 380ms ${APPLE_EASE}`;

export default function LightBeamScene({
  activeStage = null,
  onEnterStage,
  onLeaveStage,
  onPinStage,
}) {
  const isConfigure = activeStage === "configure";
  const isLite = activeStage === "lite";
  const isFull = activeStage === "full";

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
        <style>{`
          @keyframes svkLensPulse {
            0%, 100% { opacity: 0.78; transform: scale(1); }
            50% { opacity: 1; transform: scale(1.18); }
          }
          .svk-lens-pulse {
            transform-box: fill-box;
            transform-origin: center;
            animation: svkLensPulse 1.6s ease-in-out infinite;
          }
          @media (prefers-reduced-motion: reduce) {
            .svk-lens-pulse { animation: none !important; }
          }
        `}</style>

        {/* Exact 1:1 Spatial-VisKit logo cat silhouette reused for both cats */}
        <path id="svk-cat-silhouette" d={LOGO_CAT_PATH} />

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

        {/* Subtle feathering on the spotlight cone edges */}
        <filter id="svk-spot-soft" x="-8%" y="-10%" width="118%" height="120%">
          <feGaussianBlur stdDeviation="4" />
        </filter>

        {/* Luminous lens pulse halo filter */}
        <filter id="svk-lens-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="10" />
        </filter>

        {/* Wide luminous hot-pink spotlight gradient sweeping across the room */}
        <linearGradient
          id="svk-spotlight-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="615"
          x2="1185"
          y2="175"
        >
          <stop
            offset="0%"
            stopColor="#f9a8d4"
            stopOpacity={isConfigure ? 1 : 0.92}
          />
          <stop
            offset="24%"
            stopColor="#ec4899"
            stopOpacity={isConfigure ? 0.98 : 0.88}
          />
          <stop
            offset="72%"
            stopColor="#e91e63"
            stopOpacity={isConfigure || isFull ? 0.94 : 0.84}
          />
          <stop
            offset="94%"
            stopColor="#db2777"
            stopOpacity={isConfigure || isFull ? 0.82 : 0.68}
          />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0.25" />
        </linearGradient>

        {/* Narrowed, focused floor-cat spotlight gradient (active when hovering Small Cat) */}
        <linearGradient
          id="svk-lite-spot-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="615"
          x2="585"
          y2="465"
        >
          <stop offset="0%" stopColor="#f9a8d4" stopOpacity="1" />
          <stop offset="40%" stopColor="#ec4899" stopOpacity="0.95" />
          <stop offset="80%" stopColor="#e91e63" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0" />
        </linearGradient>

        {/* Ambient pink bloom gradient */}
        <linearGradient
          id="svk-bloom-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="615"
          x2="1225"
          y2="160"
        >
          <stop
            offset="0%"
            stopColor="#ec4899"
            stopOpacity={isConfigure ? 0.48 : 0.34}
          />
          <stop
            offset="65%"
            stopColor="#e91e63"
            stopOpacity={isConfigure ? 0.38 : 0.26}
          />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0" />
        </linearGradient>

        {/* Darker, high-contrast deep charcoal-berry / plum gradient for the cast wall shadow */}
        <linearGradient
          id="svk-plum-shadow"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop
            offset="0%"
            stopColor={isFull ? "#4c0a2c" : "#3b0822"}
            stopOpacity="0.96"
          />
          <stop
            offset="100%"
            stopColor={isFull ? "#34061e" : "#220413"}
            stopOpacity="0.96"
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
          <stop offset="0%" stopColor="#500724" stopOpacity="0.72" />
          <stop offset="65%" stopColor="#9d174d" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ================================================================
          DARK ROOM PERSPECTIVE ARCHITECTURE
          ================================================================ */}
      <g className="pointer-events-none">
        <rect x="0" y="0" width="1245" height="492" fill="#141519" />
        <polygon
          points="1245,0 1440,0 1440,622 1245,492"
          fill="url(#svk-sidewall-grad)"
        />
        <polygon
          points="0,492 1245,492 1440,622 1440,800 0,800"
          fill="url(#svk-floor-grad)"
        />
        <line
          x1="0"
          y1="492"
          x2="1245"
          y2="492"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="0"
          x2="1245"
          y2="492"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="492"
          x2="1440"
          y2="622"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1.25"
        />
      </g>

      {/* ================================================================
          INTERACTIVE SPOTLIGHT CHOREOGRAPHY
          - Wide beam: full room illumination (brightens on Configure, fades on Lite)
          - Narrow focused beam: cross-fades in to spotlight just the small cat on Lite
          ================================================================ */}
      {/* Wide Room Spotlight Cone */}
      <g
        className="pointer-events-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 0.14 : isConfigure ? 1 : 0.94,
        }}
      >
        <path
          d="M 218 602 L 976 14 C 1185 118, 1235 316, 1182 492 L 238 644 Z"
          fill="url(#svk-bloom-grad)"
          filter="url(#svk-spot-bloom)"
        />
        <path
          d="M 218 602 L 970 20 C 1172 124, 1222 314, 1172 486 L 238 644 Z"
          fill="url(#svk-spotlight-grad)"
          filter="url(#svk-spot-soft)"
        />
        <line
          x1="362"
          y1="492"
          x2="1170"
          y2="492"
          stroke="#3b0822"
          strokeOpacity="0.24"
          strokeWidth="1.2"
        />
      </g>

      {/* Narrowed Focused Spotlight Cone onto Small Foreground Cat (active on Lite hover) */}
      <g
        className="pointer-events-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 1 : 0,
        }}
      >
        {/* Focused beam aimed tightly at the floor cat */}
        <path
          d="M 218 602 L 542 385 C 588 455, 590 548, 535 604 L 238 644 Z"
          fill="url(#svk-lite-spot-grad)"
          filter="url(#svk-spot-soft)"
        />
        {/* Soft focused floor pool right around the small cat */}
        <ellipse
          cx="460"
          cy="565"
          rx="115"
          ry="42"
          fill="#ec4899"
          fillOpacity="0.28"
          filter="url(#svk-spot-bloom)"
        />
      </g>

      {/* ================================================================
          STAGE 3 (RIGHT WALL): DEEP CHARCOAL-BERRY SHADOW CAT (EXPLORE ANALYSIS FULL)
          Largest visual weight & luminous magenta glow on hover
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore Analysis — Full Mode"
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
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 0.26 : 1,
        }}
      >
        {/* Invisible generous hit area covering shadow cat + label */}
        <rect x="640" y="108" width="495" height="378" fill="transparent" />

        {/* Exact 1:1 Spatial-VisKit logo cat silhouette scaled 2.65x (no eyes/nose) */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: isFull
              ? "translateY(-4px) scale(1.028)"
              : "translateY(0) scale(1)",
            filter: isFull
              ? "drop-shadow(0 0 28px rgba(244, 114, 182, 0.78)) drop-shadow(0 16px 32px rgba(59, 8, 34, 0.55))"
              : "drop-shadow(0 10px 24px rgba(34, 4, 19, 0.35))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(886, 122) scale(2.65)">
            {/* Deep charcoal-berry cast shadow base */}
            <use href="#svk-cat-silhouette" fill="url(#svk-plum-shadow)" />

            {/* Clipped Voronoi cellular mosaic + spatial neighbor network */}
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
                    fill={isFull ? "#ff4da6" : cell.fill}
                    fillOpacity={
                      isFull
                        ? cell.group === "berry"
                          ? 0.32
                          : Math.min(0.22, cell.fillOpacity + 0.08)
                        : cell.fillOpacity
                    }
                    stroke={isFull ? "#ff85c0" : "#f9a8d4"}
                    strokeOpacity={isFull ? 0.68 : 0.26}
                    strokeWidth={isFull ? 0.46 : 0.36}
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
                    stroke={isFull ? "#ffffff" : "#fbcfe8"}
                    strokeWidth={isFull ? 0.55 : 0.38}
                    strokeOpacity={isFull ? 0.95 : 0.55}
                  />
                ))}
                {MOSAIC.berryNodes.map((node) => (
                  <circle
                    key={`n-${node.id}`}
                    cx={node.nx}
                    cy={node.ny}
                    r={isFull ? 1.65 : 1.1}
                    fill="#ffffff"
                    fillOpacity={isFull ? 1 : 0.82}
                    stroke={isFull ? "#ff2e93" : "#ec4899"}
                    strokeWidth={isFull ? 0.42 : 0.32}
                  />
                ))}
              </g>
            </g>

            {/* Luminous magenta rim highlight on Full hover */}
            <use
              href="#svk-cat-silhouette"
              fill="none"
              stroke="#ff66b2"
              strokeOpacity={isFull ? 0.72 : 0}
              strokeWidth="0.65"
              style={{ transition: "stroke-opacity 320ms ease" }}
            />
          </g>
        </g>

        {/* Stage 3 Label — Largest & boldest emphasis (no arrow) */}
        <g transform="translate(652, 266)">
          <text
            x="0"
            y="0"
            fill="#ffffff"
            fontSize="21"
            fontWeight="800"
            letterSpacing="-0.02em"
            style={{
              filter: "drop-shadow(0 2px 8px rgba(59, 8, 34, 0.5))",
            }}
          >
            Explore Analysis
          </text>
          {/* Bold FULL pill badge */}
          <g transform="translate(172, -16)">
            <rect
              x="0"
              y="0"
              width="46"
              height="20"
              rx="10"
              fill="#ffffff"
              fillOpacity={isFull ? 1 : 0.92}
            />
            <text
              x="23"
              y="13.5"
              textAnchor="middle"
              fill="#831843"
              fontSize="10"
              fontWeight="800"
              letterSpacing="0.08em"
            >
              FULL
            </text>
          </g>
          <text
            x="0"
            y="22"
            fill="#fce7f3"
            fillOpacity={isFull ? 1 : 0.92}
            fontSize="12.5"
            fontWeight="500"
            style={{
              filter: "drop-shadow(0 1px 4px rgba(59, 8, 34, 0.4))",
            }}
          >
            Interactive visualization of pipeline outputs
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 2 (MIDDLE FLOOR): SMALL MATTE-BLACK MASCOT CAT (EXPLORE DATASET LITE)
          Includes exact yellow eyes & cute pink nose from logo.svg
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Explore Dataset — Lite Mode"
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
        <rect x="335" y="408" width="255" height="262" fill="transparent" />

        {/* Subtle pink-tinted floor shadow underneath the foreground cat */}
        <ellipse
          cx="452"
          cy="576"
          rx="62"
          ry="11"
          fill="url(#svk-pink-floor-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isLite ? 0.95 : 0.72,
          }}
        />

        {/* Exact 1:1 Spatial-VisKit logo cat at 1.2x scale with yellow eyes & pink nose */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center bottom",
            transform: isLite
              ? "translateY(-3px) scale(1.032)"
              : "translateY(0) scale(1)",
            filter: isLite
              ? "drop-shadow(0 14px 28px rgba(236, 72, 153, 0.5))"
              : "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.35))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(402, 422) scale(1.2)">
            {/* Clean matte-black silhouette */}
            <use href="#svk-cat-silhouette" fill="#09090b" />

            {/* Left yellow eye + vertical black pupil + subtle glint (exact logo.svg placement) */}
            <ellipse cx="57.4" cy="31.3" rx="5.1" ry="3.75" fill="#facc15" />
            <ellipse cx="58.2" cy="31.2" rx="1.75" ry="3.1" fill="#09090b" />
            <circle
              cx="57.2"
              cy="29.9"
              r="0.7"
              fill="#ffffff"
              fillOpacity="0.85"
            />

            {/* Right yellow eye + vertical black pupil + subtle glint */}
            <ellipse cx="76.9" cy="28.9" rx="3.9" ry="3.6" fill="#facc15" />
            <ellipse cx="77.4" cy="28.8" rx="1.55" ry="3.0" fill="#09090b" />
            <circle
              cx="76.5"
              cy="27.6"
              r="0.65"
              fill="#ffffff"
              fillOpacity="0.85"
            />

            {/* Cute rounded pink triangular nose */}
            <path
              d="M 66.6 35.6 Q 69.9 34.8, 73.1 35.4 Q 71.8 38.6, 70.1 39.0 Q 68.1 38.7, 66.6 35.6 Z"
              fill="#f48fb1"
            />
          </g>
        </g>

        {/* Stage 2 Label — Slightly smaller visual weight, crisp LITE pill badge, no arrow */}
        <g transform="translate(462, 626)" textAnchor="middle">
          <text
            x="-22"
            y="0"
            fill={isLite ? "#f9a8d4" : "#ffffff"}
            fontSize="15.5"
            fontWeight="700"
            letterSpacing="-0.01em"
            style={{ transition: "fill 260ms ease" }}
          >
            Explore Dataset
          </text>
          {/* Crisp LITE pill badge */}
          <g transform="translate(42, -13)">
            <rect
              x="0"
              y="0"
              width="38"
              height="17"
              rx="8.5"
              fill={isLite ? "#ec4899" : "rgba(255,255,255,0.12)"}
              stroke={isLite ? "#f9a8d4" : "rgba(255,255,255,0.22)"}
              strokeWidth="1"
              style={{ transition: "fill 260ms ease, stroke 260ms ease" }}
            />
            <text
              x="19"
              y="11.5"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="9"
              fontWeight="700"
              letterSpacing="0.08em"
            >
              LITE
            </text>
          </g>
          <text
            x="0"
            y="20"
            fill={isLite ? "#e4e4e7" : "#a1a1aa"}
            fontSize="11"
            fontWeight="500"
            style={{ transition: "fill 260ms ease" }}
          >
            Inspect raw data without running a pipeline
          </text>
        </g>
      </g>

      {/* ================================================================
          STAGE 1 (BOTTOM-LEFT ON FLOOR): WHITE MINIMALIST FLASHLIGHT
          (Configure Pipeline — glowing/pulsing lens illuminates full beam on hover)
          ================================================================ */}
      <g
        role="button"
        tabIndex={0}
        aria-label="Configure Pipeline — Set up and run analysis"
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
        <rect x="60" y="560" width="265" height="175" fill="transparent" />

        {/* Soft dark ground shadow under flashlight on the floor */}
        <ellipse
          cx="182"
          cy="666"
          rx="58"
          ry="9"
          fill="url(#svk-dark-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isConfigure ? 0.55 : 0.85,
          }}
        />

        {/* White minimalist flashlight angled upward-right (-25 deg) */}
        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: isConfigure
              ? "translateY(-3px) scale(1.032)"
              : "translateY(0) scale(1)",
            filter: isConfigure
              ? "drop-shadow(0 0 18px rgba(236, 72, 153, 0.55)) drop-shadow(0 8px 18px rgba(0, 0, 0, 0.45))"
              : "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.4))",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(178, 638) rotate(-25)">
            {/* Gentle pulsing pink lens glow halo when hovering Configure Pipeline */}
            {isConfigure && (
              <ellipse
                cx="52"
                cy="0"
                rx="18"
                ry="32"
                fill="#f472b6"
                filter="url(#svk-lens-glow)"
                className="svk-lens-pulse pointer-events-none"
              />
            )}
            {/* Matte white barrel */}
            <rect
              x="-54"
              y="-13"
              width="70"
              height="26"
              rx="6"
              fill="#f4f4f5"
              stroke={isConfigure ? "#f472b6" : "transparent"}
              strokeWidth="1.2"
            />
            <rect
              x="-54"
              y="3"
              width="70"
              height="10"
              rx="4"
              fill="#d4d4d8"
              fillOpacity="0.65"
            />
            <rect
              x="-42"
              y="-4"
              width="14"
              height="7"
              rx="3.5"
              fill="#52525b"
            />
            <rect
              x="-8"
              y="-16"
              width="12"
              height="4.5"
              rx="2.2"
              fill={isConfigure ? "#ec4899" : "#f472b6"}
            />
            <polygon points="14,-14 48,-26 48,26 14,14" fill="#fafafa" />
            <polygon
              points="14,3 48,8 48,26 14,14"
              fill="#d4d4d8"
              fillOpacity="0.55"
            />
            <rect
              x="45"
              y="-26"
              width="6"
              height="52"
              rx="2.5"
              fill="#ec4899"
            />
            <ellipse
              cx="52"
              cy="0"
              rx="4.2"
              ry="23"
              fill="#ffffff"
              fillOpacity={isConfigure ? 1 : 0.92}
            />
          </g>
        </g>

        {/* Stage 1 Label — Crisp white title + subtitle, subtle pink hover highlight, no arrow */}
        <g transform="translate(86, 696)">
          <text
            x="0"
            y="0"
            fill={isConfigure ? "#f9a8d4" : "#ffffff"}
            fontSize="16.5"
            fontWeight="700"
            letterSpacing="-0.01em"
            style={{ transition: "fill 260ms ease" }}
          >
            Configure Pipeline
          </text>
          <text
            x="0"
            y="20"
            fill={isConfigure ? "#e4e4e7" : "#a1a1aa"}
            fontSize="11.5"
            fontWeight="500"
            style={{ transition: "fill 260ms ease" }}
          >
            Set up &amp; run analysis
          </text>
        </g>
      </g>
    </svg>
  );
}
