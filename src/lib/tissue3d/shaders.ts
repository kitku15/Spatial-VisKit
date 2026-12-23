export const MAX_CELL_TYPES = 160;

const FOCUS_DIM = 0.28;
const FOCUS_Z_BIAS = 5.0;
const TYPE_DIM = 0.22;

export const vertexShader = /* glsl */ `
  attribute float aType;
  attribute float aSize;
  attribute vec2 aUmap;
  attribute float aFeature;
  attribute float aLasso;

  uniform float uFocus;
  uniform vec2 uFocusCenter;
  uniform float uFocusRadius;
  uniform vec2 uFocusRange;
  uniform float uLassoActive;
  uniform float uUmap;
  uniform vec2 uUmapCenter;
  uniform float uUmapSize;
  uniform vec3 uPalette[${MAX_CELL_TYPES}];
  uniform float uEmphasis[${MAX_CELL_TYPES}];
  uniform float uLayerIndex[${MAX_CELL_TYPES}];
  uniform float uZScale;
  uniform float uMeasured;
  uniform float uLayer;
  uniform float uLayerGap;
  uniform float uRadius;
  uniform float uProjScale;
  uniform float uFeatureMode;
  uniform float uFeatureThreshold;
  uniform float uColorMap;

  varying vec3 vColor;
  varying float vSize;

  vec3 colormapPlasma(float t) {
    vec3 c0 = vec3(0.14, 0.16, 0.24);
    vec3 c1 = vec3(0.55, 0.12, 0.56);
    vec3 c2 = vec3(0.91, 0.34, 0.44);
    vec3 c3 = vec3(0.99, 0.89, 0.38);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  vec3 colormapViridis(float t) {
    vec3 c0 = vec3(0.14, 0.16, 0.24);
    vec3 c1 = vec3(0.21, 0.38, 0.55);
    vec3 c2 = vec3(0.16, 0.68, 0.52);
    vec3 c3 = vec3(0.96, 0.90, 0.22);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  vec3 colormapMagma(float t) {
    vec3 c0 = vec3(0.12, 0.14, 0.20);
    vec3 c1 = vec3(0.50, 0.14, 0.46);
    vec3 c2 = vec3(0.92, 0.36, 0.28);
    vec3 c3 = vec3(0.99, 0.94, 0.72);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  void main() {
    int type = int(aType + 0.5);
    float emphasis = uEmphasis[type];

    // Neighbourhood spotlight around clicked cell, restricted to its sample span
    vec2 fromFocus = position.xy - uFocusCenter;
    float cellIndex = float(gl_VertexID);
    float inFocus = dot(fromFocus, fromFocus) <= uFocusRadius * uFocusRadius
      && cellIndex >= uFocusRange.x && cellIndex < uFocusRange.y ? 1.0 : 0.0;

    float featNorm = clamp((aFeature - uFeatureThreshold) / max(1.0 - uFeatureThreshold, 0.001), 0.0, 1.0);
    float aboveThresh = aFeature >= uFeatureThreshold && aFeature > 0.002 ? 1.0 : 0.0;

    float z = position.z * uZScale * uMeasured * (1.0 - uUmap)
      + uLayerIndex[type] * uLayerGap * uLayer
      + inFocus * uFocus * ${FOCUS_Z_BIAS.toFixed(1)}
      + emphasis * ${FOCUS_Z_BIAS.toFixed(1)}
      + aLasso * uLassoActive * 4.0
      + featNorm * aboveThresh * uFeatureMode * 14.0;

    vec2 xy = mix(position.xy, uUmapCenter + (aUmap - 0.5) * uUmapSize, uUmap);
    vec4 mv = modelViewMatrix * vec4(xy, z, 1.0);
    gl_Position = projectionMatrix * mv;

    float lassoScale = mix(1.0, mix(0.72, 1.08, aLasso), uLassoActive);
    float focusSize = mix(1.0, mix(0.68, 1.0, inFocus), uFocus) * mix(0.68, 1.0, emphasis) * lassoScale;
    float featSize = mix(1.0, mix(0.75, 1.15, aboveThresh), uFeatureMode);
    vSize = clamp(2.0 * uRadius * (aSize * 2.0) * focusSize * featSize * uProjScale / max(-mv.z, 1.0), 1.6, 48.0);
    gl_PointSize = vSize;

    vec3 featColor = uColorMap < 0.5
      ? colormapPlasma(featNorm)
      : (uColorMap < 1.5 ? colormapViridis(featNorm) : colormapMagma(featNorm));
    vec3 lowBg = vec3(0.16, 0.19, 0.27);
    vec3 continuousCol = mix(lowBg, featColor, aboveThresh);

    float lassoBrightness = mix(1.0, mix(0.18, 1.0, aLasso), uLassoActive);
    float focusBrightness = mix(1.0, mix(${FOCUS_DIM.toFixed(2)}, 1.0, inFocus), uFocus)
      * mix(${TYPE_DIM.toFixed(2)}, 1.0, emphasis)
      * lassoBrightness;
    vColor = mix(uPalette[type], continuousCol, uFeatureMode) * focusBrightness;
  }
`;

export const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vSize;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c);
    if (vSize > 2.5 && d > 0.25) discard;
    gl_FragColor = vec4(vColor * (1.0 - 0.85 * d), 1.0);
  }
`;

export const highlightVertexShader = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = 16.0;
  }
`;

export const highlightFragmentShader = /* glsl */ `
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5 || d < 0.30) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
  }
`;


export const polygonVertexShader = /* glsl */ `
  attribute float aType;
  attribute float aFeature;
  attribute float aCellIndex;
  attribute float aLasso;

  uniform float uFocus;
  uniform vec2 uFocusCenter;
  uniform float uFocusRadius;
  uniform vec2 uFocusRange;
  uniform float uLassoActive;
  uniform vec3 uPalette[${MAX_CELL_TYPES}];
  uniform float uEmphasis[${MAX_CELL_TYPES}];
  uniform float uLayerIndex[${MAX_CELL_TYPES}];
  uniform float uZScale;
  uniform float uMeasured;
  uniform float uLayer;
  uniform float uLayerGap;
  uniform float uFeatureMode;
  uniform float uFeatureThreshold;
  uniform float uColorMap;
  uniform float uZOffset;

  varying vec3 vColor;

  vec3 colormapPlasma(float t) {
    vec3 c0 = vec3(0.14, 0.16, 0.24);
    vec3 c1 = vec3(0.55, 0.12, 0.56);
    vec3 c2 = vec3(0.91, 0.34, 0.44);
    vec3 c3 = vec3(0.99, 0.89, 0.38);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  vec3 colormapViridis(float t) {
    vec3 c0 = vec3(0.14, 0.16, 0.24);
    vec3 c1 = vec3(0.21, 0.38, 0.55);
    vec3 c2 = vec3(0.16, 0.68, 0.52);
    vec3 c3 = vec3(0.96, 0.90, 0.22);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  vec3 colormapMagma(float t) {
    vec3 c0 = vec3(0.12, 0.14, 0.20);
    vec3 c1 = vec3(0.50, 0.14, 0.46);
    vec3 c2 = vec3(0.92, 0.36, 0.28);
    vec3 c3 = vec3(0.99, 0.94, 0.72);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }

  void main() {
    int type = int(aType + 0.5);
    float emphasis = uEmphasis[type];

    vec2 fromFocus = position.xy - uFocusCenter;
    float inFocus = dot(fromFocus, fromFocus) <= uFocusRadius * uFocusRadius
      && aCellIndex >= uFocusRange.x && aCellIndex < uFocusRange.y ? 1.0 : 0.0;

    float featNorm = clamp((aFeature - uFeatureThreshold) / max(1.0 - uFeatureThreshold, 0.001), 0.0, 1.0);
    float aboveThresh = aFeature >= uFeatureThreshold && aFeature > 0.002 ? 1.0 : 0.0;

    float z = position.z * uZScale * uMeasured
      + uLayerIndex[type] * uLayerGap * uLayer
      + inFocus * uFocus * ${FOCUS_Z_BIAS.toFixed(1)}
      + emphasis * ${FOCUS_Z_BIAS.toFixed(1)}
      + aLasso * uLassoActive * 3.0
      + featNorm * aboveThresh * uFeatureMode * 12.0
      + uZOffset;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, z, 1.0);

    vec3 featColor = uColorMap < 0.5
      ? colormapPlasma(featNorm)
      : (uColorMap < 1.5 ? colormapViridis(featNorm) : colormapMagma(featNorm));
    vec3 lowBg = vec3(0.16, 0.19, 0.27);
    vec3 continuousCol = mix(lowBg, featColor, aboveThresh);

    float lassoBrightness = mix(1.0, mix(0.18, 1.0, aLasso), uLassoActive);
    float focusBrightness = mix(1.0, mix(${FOCUS_DIM.toFixed(2)}, 1.0, inFocus), uFocus)
      * mix(${TYPE_DIM.toFixed(2)}, 1.0, emphasis)
      * lassoBrightness;
    vColor = mix(uPalette[type], continuousCol, uFeatureMode) * focusBrightness;
  }
`;

export const polygonFragmentShader = /* glsl */ `
  varying vec3 vColor;

  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

export const polygonBorderFragmentShader = /* glsl */ `
  void main() {
    gl_FragColor = vec4(0.04, 0.05, 0.08, 0.52);
  }
`;
