"use client";

import { LOGO_CAT_PATH } from "./catSilhouettePath";

/**
 * Dark-room theatrical light-and-shadow flat-vector SVG scene for Spatial-VisKit.
 *
 * - Exact 1:1 Spatial-VisKit logo cat silhouette (`LOGO_CAT_PATH`):
 *     * Small foreground matte-black cat with exact yellow eyes & pink nose from logo.svg.
 *     * Subtle translucent cast-shadow wake stretching behind the foreground cat toward the wall.
 *     * Large wall shadow cat is silhouette-only in deep charcoal-berry (#3b0822 -> #220413)
 *       with a clipped Voronoi cellular mosaic + spatial neighbor network.
 * - Continuous hover hit-bridges between each SVG object and its corresponding HTML label-card
 *   so sweeping the cursor between object and card never drops hover.
 * - Direct object click callbacks (`onClickObject`) for instant stage actions.
 * - Refined 3-stage hover lighting choreography:
 *     * Flashlight: pulsing pink lens + brightened full beam.
 *     * Small Cat:  wall beam fades cleanly away; narrowed spotlight pools elliptically on the floor around the cat.
 *     * Big Shadow: illuminated from within (brightened Voronoi cells, glowing network nodes, soft ambient magenta bloom behind — no flat neon border).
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
  onClickObject,
}) {
  const isConfigure = activeStage === "configure";
  const isLite = activeStage === "lite";
  const isFull = activeStage === "full";

  const handleKeyDown = (stage) => (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClickObject?.(stage);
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

        {/* Soft diffused ambient magenta bloom behind the shadow cat on Full hover */}
        <filter
          id="svk-shadow-ambient-bloom"
          x="-35%"
          y="-35%"
          width="170%"
          height="170%"
        >
          <feGaussianBlur stdDeviation="12" />
        </filter>

        {/* Subtle feathering on the spotlight cone edges */}
        <filter id="svk-spot-soft" x="-8%" y="-10%" width="118%" height="120%">
          <feGaussianBlur stdDeviation="4" />
        </filter>

        {/* Soft blur for the subtle cast-shadow wake behind the small cat */}
        <filter id="svk-wake-blur" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="14" />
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
          y1="570"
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

        {/* Narrowed, focused floor-cat spotlight gradient (active on Lite hover) */}
        <linearGradient
          id="svk-lite-spot-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="570"
          x2="545"
          y2="495"
        >
          <stop offset="0%" stopColor="#f9a8d4" stopOpacity="1" />
          <stop offset="45%" stopColor="#ec4899" stopOpacity="0.92" />
          <stop offset="85%" stopColor="#e91e63" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0" />
        </linearGradient>

        {/* Soft elliptical floor pool around the small cat on Lite hover */}
        <radialGradient id="svk-lite-floor-pool" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f472b6" stopOpacity="0.68" />
          <stop offset="55%" stopColor="#ec4899" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#be185d" stopOpacity="0" />
        </radialGradient>

        {/* Subtle cast-shadow wake gradient stretching behind the foreground cat toward the wall */}
        <linearGradient
          id="svk-cat-wake-grad"
          gradientUnits="userSpaceOnUse"
          x1="465"
          y1="520"
          x2="945"
          y2="345"
        >
          <stop offset="0%" stopColor="#1f0312" stopOpacity="0.34" />
          <stop offset="45%" stopColor="#2e061b" stopOpacity="0.2" />
          <stop offset="85%" stopColor="#3b0822" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#3b0822" stopOpacity="0" />
        </linearGradient>

        {/* Ambient pink bloom gradient */}
        <linearGradient
          id="svk-bloom-grad"
          gradientUnits="userSpaceOnUse"
          x1="215"
          y1="570"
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

        {/* Floor depth gradient */}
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
        <rect x="0" y="0" width="1245" height="482" fill="#141519" />
        <polygon
          points="1245,0 1440,0 1440,612 1245,482"
          fill="url(#svk-sidewall-grad)"
        />
        <polygon
          points="0,482 1245,482 1440,612 1440,800 0,800"
          fill="url(#svk-floor-grad)"
        />
        <line
          x1="0"
          y1="482"
          x2="1245"
          y2="482"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="0"
          x2="1245"
          y2="482"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.25"
        />
        <line
          x1="1245"
          y1="482"
          x2="1440"
          y2="612"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1.25"
        />
      </g>

      {/* ================================================================
          INTERACTIVE SPOTLIGHT CHOREOGRAPHY
          ================================================================ */}
      {/* Wide Room Spotlight Cone (fades cleanly to 0.06 on Lite hover) */}
      <g
        className="pointer-events-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 0.06 : isConfigure ? 1 : 0.94,
        }}
      >
        <path
          d="M 216 558 L 976 14 C 1185 118, 1235 310, 1182 482 L 236 600 Z"
          fill="url(#svk-bloom-grad)"
          filter="url(#svk-spot-bloom)"
        />
        <path
          d="M 216 558 L 970 20 C 1172 124, 1222 308, 1172 476 L 236 600 Z"
          fill="url(#svk-spotlight-grad)"
          filter="url(#svk-spot-soft)"
        />
        <line
          x1="342"
          y1="482"
          x2="1170"
          y2="482"
          stroke="#3b0822"
          strokeOpacity="0.24"
          strokeWidth="1.2"
        />
      </g>

      {/* Subtle Cast-Shadow Wake stretching behind the foreground cat toward the wall shadow */}
      <g
        className="pointer-events-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 0.04 : 0.88,
        }}
      >
        <polygon
          points="455,460 925,172 1068,468 470,554"
          fill="url(#svk-cat-wake-grad)"
          filter="url(#svk-wake-blur)"
        />
      </g>

      {/* Narrowed Focused Spotlight into Elliptical Floor Pool around Small Cat (Lite hover) */}
      <g
        className="pointer-events-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 1 : 0,
        }}
      >
        {/* Narrow beam aimed cleanly at the cat and its floor pool (stays above the text label below) */}
        <path
          d="M 216 558 L 512 400 C 548 455, 550 515, 515 556 L 236 600 Z"
          fill="url(#svk-lite-spot-grad)"
          filter="url(#svk-spot-soft)"
        />
        {/* Soft elliptical spotlight pool hugging the floor tightly around the black cat */}
        <ellipse
          cx="454"
          cy="546"
          rx="102"
          ry="24"
          fill="url(#svk-lite-floor-pool)"
          filter="url(#svk-spot-soft)"
        />
      </g>

      {/* ================================================================
          STAGE 3 (RIGHT WALL): DEEP CHARCOAL-BERRY SHADOW CAT
          Illuminated from within on hover (no flat neon border) + continuous hit-bridge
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
          onClickObject?.("full");
        }}
        onKeyDown={handleKeyDown("full")}
        className="cursor-pointer outline-none focus:outline-none"
        style={{
          transition: `opacity 380ms ${APPLE_EASE}`,
          opacity: isLite ? 0.16 : 1,
        }}
      >
        {/* Continuous invisible hit-bridge spanning from Explore Analysis card right across the shadow cat */}
        <rect x="590" y="105" width="565" height="385" fill="transparent" />

        <g
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: isFull
              ? "translateY(-4px) scale(1.026)"
              : "translateY(0) scale(1)",
            transition: MOTION_TRANSITION,
          }}
        >
          <g transform="translate(886, 116) scale(2.65)">
            {/* Soft diffused ambient magenta bloom behind shadow cat on Full hover */}
            <use
              href="#svk-cat-silhouette"
              fill="#ff4da6"
              fillOpacity={isFull ? 0.52 : 0}
              filter="url(#svk-shadow-ambient-bloom)"
              style={{ transition: "fill-opacity 360ms ease" }}
            />

            {/* Deep charcoal-berry cast shadow base */}
            <use href="#svk-cat-silhouette" fill="url(#svk-plum-shadow)" />

            {/* Clipped Voronoi cellular mosaic + spatial neighbor network illuminated from within */}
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
                          ? 0.42
                          : Math.min(0.28, cell.fillOpacity + 0.11)
                        : cell.fillOpacity
                    }
                    stroke={isFull ? "#fda4af" : "#f9a8d4"}
                    strokeOpacity={isFull ? 0.72 : 0.25}
                    strokeWidth={isFull ? 0.48 : 0.36}
                  />
                ))}
              </g>

              {/* Glowing interior spatial neighbor network */}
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
                    strokeWidth={isFull ? 0.62 : 0.38}
                    strokeOpacity={isFull ? 0.98 : 0.55}
                  />
                ))}
                {MOSAIC.berryNodes.map((node) => (
                  <circle
                    key={`n-${node.id}`}
                    cx={node.nx}
                    cy={node.ny}
                    r={isFull ? 1.85 : 1.1}
                    fill="#ffffff"
                    fillOpacity={isFull ? 1 : 0.82}
                    stroke={isFull ? "#ff2e93" : "#ec4899"}
                    strokeWidth={isFull ? 0.48 : 0.32}
                  />
                ))}
              </g>
            </g>
          </g>
        </g>
      </g>

      {/* ================================================================
          STAGE 2 (MIDDLE FLOOR): SMALL MATTE-BLACK MASCOT CAT
          Continuous hit-bridge down to Explore Dataset LITE card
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
          onClickObject?.("lite");
        }}
        onKeyDown={handleKeyDown("lite")}
        className="cursor-pointer outline-none focus:outline-none"
      >
        {/* Continuous invisible hit-bridge spanning the small cat AND the gap down to its label card */}
        <rect x="330" y="388" width="275" height="315" fill="transparent" />

        <ellipse
          cx="452"
          cy="550"
          rx="62"
          ry="11"
          fill="url(#svk-pink-floor-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isLite ? 0.95 : 0.72,
          }}
        />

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
          <g transform="translate(402, 396) scale(1.2)">
            <use href="#svk-cat-silhouette" fill="#09090b" />

            {/* Left yellow eye + vertical black pupil + subtle glint */}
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
      </g>

      {/* ================================================================
          STAGE 1 (BOTTOM-LEFT ON FLOOR): WHITE MINIMALIST FLASHLIGHT
          Continuous hit-bridge down to Configure Pipeline card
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
          onClickObject?.("configure");
        }}
        onKeyDown={handleKeyDown("configure")}
        className="cursor-pointer outline-none focus:outline-none"
      >
        {/* Continuous invisible hit-bridge spanning the flashlight AND the gap down to Configure Pipeline */}
        <rect x="40" y="530" width="285" height="240" fill="transparent" />

        <ellipse
          cx="182"
          cy="622"
          rx="58"
          ry="9"
          fill="url(#svk-dark-shadow)"
          className="pointer-events-none"
          style={{
            transition: "opacity 320ms ease",
            opacity: isConfigure ? 0.55 : 0.85,
          }}
        />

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
          <g transform="translate(178, 594) rotate(-25)">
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
      </g>
    </svg>
  );
}
