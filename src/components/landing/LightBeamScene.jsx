"use client";

/**
 * Editorial light-and-shadow flat-vector SVG scene for the Spatial-VisKit landing page:
 *   Stage 1 (left):   Matte-black flashlight with berry-pink lens casting a soft diagonal beam
 *   Stage 2 (center): Matte-black sitting cat silhouette speckled with pink spatial dots (RAW SPATIAL DATA)
 *   Stage 3 (right):  Large projected cat shadow filled with spatial cluster dots (REVEALED VISUALIZATION)
 */

// Deterministic spatial dots inside the small black cat (Stage 2)
const RAW_CAT_DOTS = [
  { cx: 525, cy: 298, r: 2.2, c: "#f06292", o: 0.95 },
  { cx: 541, cy: 289, r: 1.7, c: "#ffd9da", o: 0.85 },
  { cx: 533, cy: 312, r: 2.6, c: "#d81b60", o: 0.95 },
  { cx: 552, cy: 318, r: 1.8, c: "#f06292", o: 0.85 },
  { cx: 520, cy: 326, r: 2.0, c: "#d81b60", o: 0.9 },
  { cx: 544, cy: 334, r: 2.4, c: "#eb638b", o: 0.9 },
  { cx: 528, cy: 344, r: 1.6, c: "#ffd9da", o: 0.8 },
  { cx: 556, cy: 342, r: 2.1, c: "#d81b60", o: 0.85 },
  { cx: 537, cy: 324, r: 1.5, c: "#ffffff", o: 0.7 },
  { cx: 518, cy: 310, r: 1.5, c: "#f06292", o: 0.8 },
  { cx: 548, cy: 303, r: 1.9, c: "#d81b60", o: 0.9 },
  { cx: 535, cy: 277, r: 1.6, c: "#f06292", o: 0.85 },
];

// Deterministic spatial cluster dots inside the large projected cat shadow (Stage 3)
// Muted slate, berry-rose, and warm amber tones echoing the Spatial-VisKit cat logo
const SHADOW_CLUSTER_DOTS = [
  // Head & ears region (slate + rose cluster)
  { cx: 745, cy: 105, r: 3.4, c: "#64748b", o: 0.55 },
  { cx: 756, cy: 118, r: 2.6, c: "#94a3b8", o: 0.5 },
  { cx: 738, cy: 128, r: 4.1, c: "#64748b", o: 0.45 },
  { cx: 816, cy: 102, r: 3.0, c: "#64748b", o: 0.5 },
  { cx: 804, cy: 118, r: 4.4, c: "#94a3b8", o: 0.48 },
  { cx: 782, cy: 132, r: 3.2, c: "#d81b60", o: 0.35 },
  { cx: 768, cy: 148, r: 4.8, c: "#64748b", o: 0.42 },
  { cx: 794, cy: 145, r: 2.8, c: "#d81b60", o: 0.4 },
  { cx: 812, cy: 138, r: 3.5, c: "#94a3b8", o: 0.45 },
  { cx: 752, cy: 162, r: 3.0, c: "#d97706", o: 0.38 },
  { cx: 778, cy: 168, r: 5.0, c: "#64748b", o: 0.42 },
  { cx: 802, cy: 166, r: 3.6, c: "#eb638b", o: 0.4 },
  { cx: 822, cy: 160, r: 2.5, c: "#64748b", o: 0.45 },
  // Upper torso (mixed rose, amber & slate clusters)
  { cx: 732, cy: 196, r: 3.8, c: "#d97706", o: 0.38 },
  { cx: 748, cy: 208, r: 4.6, c: "#d81b60", o: 0.36 },
  { cx: 766, cy: 198, r: 3.2, c: "#64748b", o: 0.44 },
  { cx: 784, cy: 212, r: 5.2, c: "#94a3b8", o: 0.42 },
  { cx: 806, cy: 202, r: 3.8, c: "#d97706", o: 0.4 },
  { cx: 826, cy: 214, r: 4.2, c: "#64748b", o: 0.44 },
  { cx: 718, cy: 226, r: 3.0, c: "#64748b", o: 0.4 },
  { cx: 740, cy: 234, r: 4.4, c: "#eb638b", o: 0.4 },
  { cx: 762, cy: 228, r: 3.0, c: "#d97706", o: 0.42 },
  { cx: 792, cy: 236, r: 4.0, c: "#d81b60", o: 0.38 },
  { cx: 814, cy: 232, r: 5.0, c: "#64748b", o: 0.42 },
  { cx: 838, cy: 238, r: 3.2, c: "#94a3b8", o: 0.44 },
  // Mid & lower torso
  { cx: 706, cy: 262, r: 4.2, c: "#64748b", o: 0.4 },
  { cx: 726, cy: 268, r: 3.4, c: "#d81b60", o: 0.38 },
  { cx: 750, cy: 260, r: 5.4, c: "#94a3b8", o: 0.44 },
  { cx: 774, cy: 266, r: 3.6, c: "#d97706", o: 0.42 },
  { cx: 798, cy: 262, r: 4.6, c: "#64748b", o: 0.45 },
  { cx: 822, cy: 270, r: 3.8, c: "#eb638b", o: 0.4 },
  { cx: 846, cy: 266, r: 4.0, c: "#64748b", o: 0.42 },
  { cx: 714, cy: 294, r: 4.8, c: "#94a3b8", o: 0.42 },
  { cx: 738, cy: 298, r: 3.2, c: "#d97706", o: 0.4 },
  { cx: 760, cy: 292, r: 4.4, c: "#d81b60", o: 0.36 },
  { cx: 786, cy: 296, r: 5.2, c: "#64748b", o: 0.44 },
  { cx: 812, cy: 298, r: 3.4, c: "#d97706", o: 0.42 },
  { cx: 836, cy: 294, r: 4.6, c: "#94a3b8", o: 0.42 },
  { cx: 856, cy: 304, r: 3.0, c: "#eb638b", o: 0.38 },
  // Base of shadow
  { cx: 702, cy: 326, r: 3.6, c: "#64748b", o: 0.38 },
  { cx: 728, cy: 328, r: 4.4, c: "#eb638b", o: 0.36 },
  { cx: 754, cy: 324, r: 3.2, c: "#64748b", o: 0.42 },
  { cx: 778, cy: 332, r: 4.8, c: "#d97706", o: 0.38 },
  { cx: 804, cy: 326, r: 3.8, c: "#94a3b8", o: 0.42 },
  { cx: 828, cy: 330, r: 4.2, c: "#d81b60", o: 0.36 },
  { cx: 852, cy: 328, r: 3.4, c: "#64748b", o: 0.4 },
  { cx: 744, cy: 348, r: 3.0, c: "#94a3b8", o: 0.36 },
  { cx: 794, cy: 348, r: 3.6, c: "#64748b", o: 0.38 },
  { cx: 842, cy: 346, r: 2.8, c: "#d97706", o: 0.36 },
];

export default function LightBeamScene({ hoveredStage = null }) {
  const isConfigure = hoveredStage === "configure";
  const isLite = hoveredStage === "lite";
  const isFull = hoveredStage === "full";

  return (
    <svg
      viewBox="0 0 1200 580"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className="w-full h-full select-none pointer-events-none"
    >
      <defs>
        {/* Soft diagonal berry-pink light cone fading smoothly to transparent */}
        <linearGradient id="svk-beam-grad" x1="16%" y1="74%" x2="80%" y2="20%">
          <stop
            offset="0%"
            stopColor="var(--primary)"
            stopOpacity={isConfigure ? 0.28 : 0.19}
          />
          <stop
            offset="38%"
            stopColor="#eb638b"
            stopOpacity={isLite ? 0.15 : 0.1}
          />
          <stop
            offset="78%"
            stopColor="#ffd9da"
            stopOpacity={isFull ? 0.2 : 0.11}
          />
          <stop offset="100%" stopColor="#ffd9da" stopOpacity="0" />
        </linearGradient>

        {/* Tight inner beam near the flashlight lens */}
        <linearGradient id="svk-lens-cone" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop
            offset="0%"
            stopColor="var(--primary)"
            stopOpacity={isConfigure ? 0.42 : 0.28}
          />
          <stop offset="100%" stopColor="#eb638b" stopOpacity="0" />
        </linearGradient>

        {/* Soft projected cat shadow gradient */}
        <linearGradient
          id="svk-shadow-grad"
          x1="30%"
          y1="0%"
          x2="70%"
          y2="100%"
        >
          <stop
            offset="0%"
            stopColor={isFull ? "#f0dde6" : "#ece6ea"}
            stopOpacity={isFull ? 0.92 : 0.78}
          />
          <stop
            offset="100%"
            stopColor={isFull ? "#f7e6ee" : "#f3eef1"}
            stopOpacity={isFull ? 0.82 : 0.65}
          />
        </linearGradient>

        {/* Subtle ground ellipses */}
        <radialGradient id="svk-ground-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#18181b" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#18181b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ================================================================
          LIGHT BEAM CONE & EDITORIAL PROJECTION RAYS
          ================================================================ */}
      <g className="transition-opacity duration-300">
        {/* Main diagonal beam from flashlight lens (218, 424) widening past the shadow cat */}
        <polygon
          points="218,412 910,36 930,364 232,442"
          fill="url(#svk-beam-grad)"
        />
        {/* Crisp near-lens flare */}
        <polygon
          points="218,412 375,375 385,418 232,442"
          fill="url(#svk-lens-cone)"
        />
        {/* Subtle dashed editorial guide rays */}
        <line
          x1="220"
          y1="412"
          x2="900"
          y2="42"
          stroke="var(--primary)"
          strokeOpacity={isConfigure || isFull ? 0.22 : 0.11}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <line
          x1="232"
          y1="442"
          x2="925"
          y2="364"
          stroke="var(--primary)"
          strokeOpacity={isConfigure || isLite ? 0.2 : 0.1}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
      </g>

      {/* ================================================================
          STAGE 3 (UPPER-RIGHT): PROJECTED CAT SHADOW + CLUSTER DOTS
          ================================================================ */}
      <g
        transform="translate(-45, 0)"
        className="transition-all duration-300"
        style={{
          opacity: isFull ? 1 : 0.92,
        }}
      >
        {/* Editorial caption above shadow */}
        <text
          x="785"
          y="34"
          textAnchor="middle"
          fill="var(--accent)"
          fillOpacity={isFull ? 0.85 : 0.55}
          fontSize="11"
          fontWeight="700"
          letterSpacing="0.16em"
        >
          REVEALED VISUALIZATION
        </text>

        {/* Soft floor reflection under projected shadow */}
        <ellipse
          cx="785"
          cy="364"
          rx="122"
          ry="12"
          fill="url(#svk-ground-shadow)"
        />

        {/* Large projected sitting cat silhouette (clean flat vector) */}
        <path
          d="
            M 680 356
            C 676 302, 688 252, 718 214
            C 706 186, 706 146, 720 116
            L 726 68
            C 728 56, 738 56, 746 66
            L 768 96
            C 778 93, 792 93, 802 96
            L 824 66
            C 832 56, 842 56, 844 68
            L 850 116
            C 864 146, 864 186, 852 214
            C 876 244, 888 282, 888 326
            C 910 318, 926 296, 928 264
            C 930 242, 916 232, 908 238
            C 898 245, 904 256, 912 252
            C 926 245, 944 256, 942 280
            C 939 322, 912 349, 884 356
            Z
          "
          fill="url(#svk-shadow-grad)"
          stroke="var(--primary)"
          strokeOpacity={isFull ? 0.24 : 0.1}
          strokeWidth="1.25"
        />

        {/* Scattered spatial cluster dots inside the projected shadow */}
        <g style={{ opacity: isFull ? 1 : 0.82 }}>
          {SHADOW_CLUSTER_DOTS.map((d, i) => (
            <circle
              key={i}
              cx={d.cx}
              cy={d.cy}
              r={d.r}
              fill={d.c}
              fillOpacity={isFull ? Math.min(1, d.o + 0.2) : d.o}
            />
          ))}
        </g>
      </g>

      {/* ================================================================
          STAGE 2 (CENTER): SMALL MATTE-BLACK CAT SILHOUETTE (RAW DATA)
          ================================================================ */}
      <g className="transition-all duration-300">
        {/* Soft ground shadow */}
        <ellipse
          cx="535"
          cy="364"
          rx="58"
          ry="8"
          fill="url(#svk-ground-shadow)"
        />

        {/* Small matte-black sitting cat with curled tail on left */}
        <path
          d="
            M 505 362
            C 492 361, 480 351, 478 336
            C 476 322, 484 312, 492 315
            C 496 317, 495 322, 491 323
            C 487 324, 485 330, 487 336
            C 489 345, 496 351, 505 352
            C 506 334, 511 317, 519 306
            C 513 296, 513 282, 518 271
            L 520 254
            C 521 249, 525 249, 528 253
            L 535 263
            C 539 262, 544 262, 548 263
            L 555 253
            C 558 249, 562 249, 563 254
            L 565 271
            C 570 282, 570 296, 564 306
            C 574 320, 578 340, 577 362
            Z
          "
          fill="#18181b"
          stroke={isLite ? "var(--primary)" : "none"}
          strokeWidth={isLite ? 1.5 : 0}
        />

        {/* Subtle glowing pink spatial dots on the matte-black cat */}
        <g>
          {RAW_CAT_DOTS.map((d, i) => (
            <circle
              key={i}
              cx={d.cx}
              cy={d.cy}
              r={isLite ? d.r * 1.15 : d.r}
              fill={d.c}
              fillOpacity={isLite ? 1 : d.o}
            />
          ))}
        </g>

        {/* Tracked uppercase caption */}
        <text
          x="538"
          y="386"
          textAnchor="middle"
          fill={isLite ? "var(--primary)" : "#64748b"}
          fontSize="10.5"
          fontWeight="700"
          letterSpacing="0.16em"
        >
          RAW SPATIAL DATA
        </text>
      </g>

      {/* ================================================================
          STAGE 1 (MID-LEFT): MINIMALIST MATTE-BLACK FLASHLIGHT
          ================================================================ */}
      <g
        transform="translate(178, 438) rotate(-25)"
        className="transition-transform duration-300"
      >
        {/* Ground reflection */}
        <ellipse
          cx="0"
          cy="34"
          rx="48"
          ry="7"
          fill="url(#svk-ground-shadow)"
          transform="rotate(25)"
        />
        {/* Cylindrical matte-black body */}
        <rect x="-56" y="-13" width="66" height="26" rx="5" fill="#18181b" />
        {/* Subtle grip grooves */}
        <line
          x1="-42"
          y1="-9"
          x2="-42"
          y2="9"
          stroke="#3f3f46"
          strokeWidth="2"
        />
        <line
          x1="-35"
          y1="-9"
          x2="-35"
          y2="9"
          stroke="#3f3f46"
          strokeWidth="2"
        />
        <line
          x1="-28"
          y1="-9"
          x2="-28"
          y2="9"
          stroke="#3f3f46"
          strokeWidth="2"
        />
        {/* Berry-pink power switch */}
        <rect
          x="-12"
          y="-16"
          width="11"
          height="4.5"
          rx="2"
          fill={isConfigure ? "#f06292" : "var(--primary)"}
        />
        {/* Flared head */}
        <path
          d="M 8 -13 L 32 -22 L 36 -22 L 36 22 L 32 22 L 8 13 Z"
          fill="#27272a"
        />
        {/* Crisp berry-pink lens rim */}
        <rect
          x="33"
          y="-22"
          width="5.5"
          height="44"
          rx="2.5"
          fill="var(--primary)"
        />
        {/* Glowing lens face */}
        <ellipse
          cx="39"
          cy="0"
          rx="3"
          ry="20"
          fill="#ffd9da"
          fillOpacity={isConfigure ? 0.95 : 0.78}
        />
      </g>
    </svg>
  );
}
