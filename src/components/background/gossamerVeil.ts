import * as THREE from 'three'

export type GossamerThemeMode = 'light' | 'dark'

export interface GossamerViewportBounds {
  halfWidth: number
  halfHeight: number
  aspect: number
}

export interface GossamerVeilController {
  readonly group: THREE.Group
  setTheme(theme: GossamerThemeMode): void
  onResize(bounds: GossamerViewportBounds): void
  update(
    elapsed: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
    allowPulses: boolean,
  ): void
  dispose(): void
}

interface Vec3Tuple {
  x: number
  y: number
  z: number
}

interface SphereCapBasis {
  right: Vec3Tuple
  up: Vec3Tuple
  forward: Vec3Tuple
}

interface AmbientPulse {
  x: number
  y: number
  strength: number
  radius: number
  age: number
  maxAge: number
}

interface GossamerPalette {
  bgHex: number
  bodyLimbHex: number
  haloHex: number
  threadHex: number
  nodeHex: number
  accentHex: number
  rimBase: readonly [number, number, number]
}

// Harmonized with Macroleak design tokens (ECB Alabaster / Macrobond Graphite + Sakura Kasumi)
export const GOSSAMER_PALETTES: Record<GossamerThemeMode, GossamerPalette> = {
  light: {
    bgHex: 0xf3f5f7,
    bodyLimbHex: 0xe0e6ed,
    haloHex: 0xdbe3ec,
    threadHex: 0x64748b,
    nodeHex: 0x4b5b6d,
    accentHex: 0xc98298,
    rimBase: [0.6, 0.68, 0.78],
  },
  dark: {
    bgHex: 0x151618,
    bodyLimbHex: 0x1f2228,
    haloHex: 0x252a32,
    threadHex: 0x525761,
    nodeHex: 0x92959b,
    accentHex: 0xe6a1b5,
    rimBase: [0.46, 0.5, 0.58],
  },
}

// Whisper preset parameters (calm, autonomous, no cursor reactivity)
const WHISPER_REACTIVITY = 0.6
const WHISPER_MOTION_SPEED = 0.85
const WHISPER_GUTTER_FOCUS = true

const PLANET_ORBIT_FOV = 28
const PLANET_RADIUS = 58.0
const PLANET_CENTER: Vec3Tuple = { x: -1.2, y: -53.2, z: -14.3 }

const PULSE_CAPACITY = 4

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current
  return current + (target - current) * (1 - Math.exp(-lambda * dt))
}

function gutterAttenuation(
  worldX: number,
  halfSpanX: number,
  enabled: boolean,
  minCenterWeight = 0.09,
): number {
  if (!enabled || halfSpanX <= 0) return 1
  const centerOffset = halfSpanX * 0.1
  const dist = Math.abs(worldX - centerOffset) / halfSpanX
  const weight = smoothstep(0.27, 0.62, dist)
  return minCenterWeight + (1 - minCenterWeight) * weight
}

function sampleOrganicSwell(x: number, y: number, time: number): number {
  const t = time * 0.24
  const w1 = Math.sin(x * 0.17 + y * 0.11 + t) * 0.46
  const w2 = Math.cos(x * 0.12 - y * 0.19 - t * 0.82) * 0.36
  const w3 = Math.sin((x + y) * 0.09 + Math.cos(t * 0.55) * 1.4) * 0.26
  return w1 + w2 + w3
}

function createSphereCapBasis(
  fx: number,
  fy: number,
  fz: number,
  rollRad = -0.072,
): SphereCapBasis {
  const fLen = Math.hypot(fx, fy, fz) || 1
  const forward: Vec3Tuple = { x: fx / fLen, y: fy / fLen, z: fz / fLen }

  let r0x = 1 - forward.x * forward.x
  let r0y = -forward.x * forward.y
  let r0z = -forward.x * forward.z
  const rLen = Math.hypot(r0x, r0y, r0z) || 1
  r0x /= rLen
  r0y /= rLen
  r0z /= rLen

  const u0x = forward.y * r0z - forward.z * r0y
  const u0y = forward.z * r0x - forward.x * r0z
  const u0z = forward.x * r0y - forward.y * r0x

  const c = Math.cos(rollRad)
  const s = Math.sin(rollRad)

  return {
    right: {
      x: r0x * c + u0x * s,
      y: r0y * c + u0y * s,
      z: r0z * c + u0z * s,
    },
    up: {
      x: -r0x * s + u0x * c,
      y: -r0y * s + u0y * c,
      z: -r0z * s + u0z * c,
    },
    forward,
  }
}

function evaluateSphereCapPoint(
  lon: number,
  lat: number,
  center: Vec3Tuple,
  radius: number,
  basis: SphereCapBasis,
): { px: number; py: number; pz: number; nx: number; ny: number; nz: number } {
  const cosLat = Math.cos(lat)
  const sinLat = Math.sin(lat)
  const sinLon = Math.sin(lon)
  const cosLon = Math.cos(lon)

  const cRight = cosLat * sinLon
  const cUp = sinLat
  const cFwd = cosLat * cosLon

  const nx = cRight * basis.right.x + cUp * basis.up.x + cFwd * basis.forward.x
  const ny = cRight * basis.right.y + cUp * basis.up.y + cFwd * basis.forward.y
  const nz = cRight * basis.right.z + cUp * basis.up.z + cFwd * basis.forward.z

  return {
    px: center.x + nx * radius,
    py: center.y + ny * radius,
    pz: center.z + nz * radius,
    nx,
    ny,
    nz,
  }
}

export function createGossamerVeilController(
  initialTheme: GossamerThemeMode,
  initialBounds: GossamerViewportBounds,
  camera: THREE.PerspectiveCamera,
): GossamerVeilController {
  const group = new THREE.Group()

  let theme: GossamerThemeMode = initialTheme
  let bounds: GossamerViewportBounds = { ...initialBounds }

  const capBasis = createSphereCapBasis(
    0 - PLANET_CENTER.x,
    0 - PLANET_CENTER.y,
    18.2 - PLANET_CENTER.z,
    -0.072,
  )

  const segLon = 148
  const segLat = 104
  const cols = segLon + 1
  const rows = segLat + 1
  const vertexCount = cols * rows
  const lonMax = 0.48
  const latMax = 0.44

  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const uvs = new Float32Array(vertexCount * 2)

  const baseNx = new Float32Array(vertexCount)
  const baseNy = new Float32Array(vertexCount)
  const baseNz = new Float32Array(vertexCount)
  const tanLonX = new Float32Array(vertexCount)
  const tanLonY = new Float32Array(vertexCount)
  const tanLonZ = new Float32Array(vertexCount)
  const tanLatX = new Float32Array(vertexCount)
  const tanLatY = new Float32Array(vertexCount)
  const tanLatZ = new Float32Array(vertexCount)
  const baseWorldX = new Float32Array(vertexCount)
  const arcXArr = new Float32Array(vertexCount)
  const arcYArr = new Float32Array(vertexCount)
  const limbSkirtTaper = new Float32Array(vertexCount)

  for (let r = 0; r < rows; r++) {
    const v = r / segLat
    const lat = (v * 2 - 1) * latMax
    const cosLat = Math.cos(lat)
    const sinLat = Math.sin(lat)

    for (let c = 0; c < cols; c++) {
      const u = c / segLon
      const lon = (u * 2 - 1) * lonMax
      const cosLon = Math.cos(lon)
      const sinLon = Math.sin(lon)
      const idx = r * cols + c

      const pt = evaluateSphereCapPoint(lon, lat, PLANET_CENTER, PLANET_RADIUS, capBasis)
      positions[idx * 3] = pt.px
      positions[idx * 3 + 1] = pt.py
      positions[idx * 3 + 2] = pt.pz

      normals[idx * 3] = pt.nx
      normals[idx * 3 + 1] = pt.ny
      normals[idx * 3 + 2] = pt.nz

      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = v

      baseNx[idx] = pt.nx
      baseNy[idx] = pt.ny
      baseNz[idx] = pt.nz
      baseWorldX[idx] = pt.px

      tanLonX[idx] = cosLon * capBasis.right.x - sinLon * capBasis.forward.x
      tanLonY[idx] = cosLon * capBasis.right.y - sinLon * capBasis.forward.y
      tanLonZ[idx] = cosLon * capBasis.right.z - sinLon * capBasis.forward.z

      tanLatX[idx] =
        -sinLat * sinLon * capBasis.right.x +
        cosLat * capBasis.up.x -
        sinLat * cosLon * capBasis.forward.x
      tanLatY[idx] =
        -sinLat * sinLon * capBasis.right.y +
        cosLat * capBasis.up.y -
        sinLat * cosLon * capBasis.forward.y
      tanLatZ[idx] =
        -sinLat * sinLon * capBasis.right.z +
        cosLat * capBasis.up.z -
        sinLat * cosLon * capBasis.forward.z

      arcXArr[idx] = PLANET_RADIUS * lon
      arcYArr[idx] = PLANET_RADIUS * lat

      const cosAngle = clamp(cosLat * cosLon, -1, 1)
      const geodesicAngle = Math.acos(cosAngle)
      limbSkirtTaper[idx] = 1 - smoothstep(0.38, 0.44, geodesicAngle)
    }
  }

  const indexCount = segLon * segLat * 6
  const indices = new Uint32Array(indexCount)
  let ptr = 0
  for (let r = 0; r < segLat; r++) {
    for (let c = 0; c < segLon; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1
      indices[ptr++] = a
      indices[ptr++] = b
      indices[ptr++] = d
      indices[ptr++] = b
      indices[ptr++] = e
      indices[ptr++] = d
    }
  }

  const geo = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  const normAttr = new THREE.BufferAttribute(normals, 3)
  const elevAttr = new THREE.BufferAttribute(new Float32Array(vertexCount), 1)
  const glowAttr = new THREE.BufferAttribute(new Float32Array(vertexCount), 1)
  const gutterAttr = new THREE.BufferAttribute(new Float32Array(vertexCount), 1)

  geo.setAttribute('position', posAttr)
  geo.setAttribute('normal', normAttr)
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aElevation', elevAttr)
  geo.setAttribute('aGlow', glowAttr)
  geo.setAttribute('aGutter', gutterAttr)
  geo.setIndex(new THREE.BufferAttribute(indices, 1))

  const elevationData = elevAttr.array as Float32Array
  const glowData = glowAttr.array as Float32Array
  const gutterData = gutterAttr.array as Float32Array
  const smoothedZ = new Float32Array(vertexCount)
  const smoothedGlow = new Float32Array(vertexCount)

  const pal = GOSSAMER_PALETTES[theme]

  // 1. Atmospheric Corona Halo Plane (strictly behind planetary limb)
  const coronaGeo = new THREE.PlaneGeometry(64, 42, 1, 1)
  const coronaUniforms = {
    uPlanetCenter: {
      value: new THREE.Vector3(PLANET_CENTER.x, PLANET_CENTER.y, PLANET_CENTER.z),
    },
    uPlanetRadius: { value: PLANET_RADIUS },
    uHaloColor: { value: new THREE.Color(pal.haloHex) },
    uAccentColor: { value: new THREE.Color(pal.accentHex) },
    uIsDark: { value: theme === 'dark' ? 1.0 : 0.0 },
  }

  const coronaMat = new THREE.ShaderMaterial({
    uniforms: coronaUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform vec3 uHaloColor;
      uniform vec3 uAccentColor;
      uniform float uIsDark;

      varying vec3 vWorldPos;

      void main() {
        vec3 rayDir = normalize(vWorldPos - cameraPosition);
        vec3 oc = uPlanetCenter - cameraPosition;
        float tProj = max(0.0, dot(oc, rayDir));
        float rayDist = length(oc - rayDir * tProj);
        float alt = rayDist - uPlanetRadius;

        float vis = smoothstep(-0.25, 0.0, alt);
        float innerBand = exp(-max(alt, 0.0) * 2.2) * vis;
        float outerMist = exp(-max(alt, 0.0) * 0.65) * vis;

        vec3 coronaCol = mix(uHaloColor, uAccentColor, innerBand * (uIsDark > 0.5 ? 0.24 : 0.16));
        float alpha = innerBand * (uIsDark > 0.5 ? 0.28 : 0.24) + outerMist * 0.12;

        gl_FragColor = vec4(coronaCol, clamp(alpha, 0.0, 0.6));
      }
    `,
  })

  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat)
  coronaMesh.position.set(0, 1.5, -10.5)
  coronaMesh.renderOrder = -1
  coronaMesh.frustumCulled = false
  group.add(coronaMesh)

  // 2. Low-Orbit Spherical Cap Gossamer Veil Surface
  const veilUniforms = {
    uBgColor: { value: new THREE.Color(pal.bgHex) },
    uBodyLimbColor: { value: new THREE.Color(pal.bodyLimbHex) },
    uHaloColor: { value: new THREE.Color(pal.haloHex) },
    uThreadColor: { value: new THREE.Color(pal.threadHex) },
    uNodeColor: { value: new THREE.Color(pal.nodeHex) },
    uAccentColor: { value: new THREE.Color(pal.accentHex) },
    uRimBase: { value: new THREE.Vector3(pal.rimBase[0], pal.rimBase[1], pal.rimBase[2]) },
    uGridCells: { value: new THREE.Vector2(68, 62) },
    uIsDark: { value: theme === 'dark' ? 1.0 : 0.0 },
  }

  const veilMat = new THREE.ShaderMaterial({
    uniforms: veilUniforms,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    vertexShader: `
      attribute float aElevation;
      attribute float aGlow;
      attribute float aGutter;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElevation;
      varying float vGlow;
      varying float vGutter;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vElevation = aElevation;
        vGlow = aGlow;
        vGutter = aGutter;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBgColor;
      uniform vec3 uBodyLimbColor;
      uniform vec3 uHaloColor;
      uniform vec3 uThreadColor;
      uniform vec3 uNodeColor;
      uniform vec3 uAccentColor;
      uniform vec3 uRimBase;
      uniform vec2 uGridCells;
      uniform float uIsDark;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElevation;
      varying float vGlow;
      varying float vGutter;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float limb = 1.0 - ndotv;

        float limbGutter = mix(0.42, 1.0, vGutter);

        float limbBodyFactor = pow(limb, 2.3) * (uIsDark > 0.5 ? 0.86 : 0.76) * limbGutter;
        vec3 planetBase = mix(uBgColor, uBodyLimbColor, clamp(limbBodyFactor, 0.0, 0.9));

        vec3 keyDir = normalize(vec3(0.36, 0.62, 0.70));
        float crestBoost = smoothstep(0.08, 1.05, vElevation + vGlow * 0.52);
        float silkSheen = (0.012 + crestBoost * 0.055 + vGlow * 0.055) * max(dot(N, keyDir), 0.25);
        planetBase = mix(
          planetBase,
          mix(uNodeColor, uAccentColor, 0.38),
          clamp(silkSheen * (uIsDark > 0.5 ? 1.1 : 0.78) * vGutter, 0.0, 0.2)
        );

        vec2 gridCoord = vUv * uGridCells;
        vec2 cellFract = fract(gridCoord + 0.5) - 0.5;
        vec2 fw = max(fwidth(gridCoord), vec2(0.0004));
        vec2 pixelDist = abs(cellFract) / fw;

        float antiMoireX = 1.0 - smoothstep(0.28, 0.68, fw.x);
        float antiMoireY = 1.0 - smoothstep(0.28, 0.68, fw.y);
        float horizonVis = smoothstep(0.035, 0.22, ndotv);

        float lineX = (1.0 - smoothstep(0.24, 1.24, pixelDist.x)) * antiMoireX;
        float lineY = (1.0 - smoothstep(0.24, 1.24, pixelDist.y)) * antiMoireY;
        float threadMask = max(lineX, lineY) * horizonVis;

        float radialPx = length(pixelDist);
        float dotRadius = 1.48 + crestBoost * 0.75;
        float pearlVis = min(antiMoireX, antiMoireY) * smoothstep(0.09, 0.28, ndotv);
        float pearlMask = (1.0 - smoothstep(dotRadius - 0.85, dotRadius + 0.55, radialPx)) * pearlVis;

        float roseMix = clamp(vGlow * 0.72 + crestBoost * 0.36, 0.0, 0.85);
        vec3 threadCol = mix(uThreadColor, uAccentColor, roseMix * 0.68);
        vec3 pearlCol = mix(uNodeColor, uAccentColor, clamp(roseMix * 0.92, 0.0, 0.9));

        float threadAlpha = threadMask * (0.31 + crestBoost * 0.2);
        float pearlAlpha = pearlMask * (0.4 + crestBoost * 0.38);
        vec3 weaveCol = mix(
          threadCol,
          pearlCol,
          clamp(pearlAlpha / max(threadAlpha + pearlAlpha, 0.001), 0.0, 1.0)
        );

        float weaveAlpha = clamp(max(threadAlpha, pearlAlpha) * vGutter, 0.0, 0.88);
        vec3 surfaceCol = mix(planetBase, weaveCol, weaveAlpha);

        float rimLine = pow(limb, 5.0) * limbGutter;
        vec3 rimCol = mix(uRimBase, uAccentColor, 0.26 + roseMix * 0.28);
        surfaceCol = mix(surfaceCol, rimCol, clamp(rimLine * (uIsDark > 0.5 ? 0.62 : 0.48), 0.0, 0.72));

        vec3 coronaCol0 = mix(uHaloColor, uAccentColor, uIsDark > 0.5 ? 0.24 : 0.16);
        float alpha0 = uIsDark > 0.5 ? 0.4 : 0.36;
        vec3 exosphereEdge = mix(uBgColor, coronaCol0, alpha0);
        float limbFeather = smoothstep(0.006, 0.09, ndotv);
        surfaceCol = mix(exosphereEdge, surfaceCol, limbFeather);

        gl_FragColor = vec4(surfaceCol, 1.0);
      }
    `,
  })

  const veilMesh = new THREE.Mesh(geo, veilMat)
  veilMesh.frustumCulled = false
  group.add(veilMesh)

  camera.fov = PLANET_ORBIT_FOV
  camera.position.set(0, -0.12, 18.2)
  camera.lookAt(0, -0.22, 0)
  camera.updateProjectionMatrix()

  // Autonomous subtle ambient pulse ring buffer (far weaker & more localized than preview clicks)
  const pulses: AmbientPulse[] = Array.from({ length: PULSE_CAPACITY }, () => ({
    x: 0,
    y: 0,
    strength: 0,
    radius: 3.2,
    age: 99,
    maxAge: 6.2,
  }))
  let pulseHead = 0
  let nextPulseAt = 4.2 + Math.random() * 2.0
  let lastPulseSide = Math.random() >= 0.5 ? 1 : -1

  function spawnAmbientPulse() {
    const side = Math.random() < 0.72 ? -lastPulseSide : lastPulseSide
    lastPulseSide = side
    const p = pulses[pulseHead]
    pulseHead = (pulseHead + 1) % PULSE_CAPACITY
    if (!p) return
    p.x = side * (5.8 + Math.random() * 6.8) + 0.6
    p.y = -1.6 + Math.random() * 5.8
    // Preview click strength was 1.25 / radius 5.6; keep ambient whispers ~4x weaker & tighter
    p.strength = 0.26 + Math.random() * 0.14
    p.radius = 2.9 + Math.random() * 0.75
    p.age = 0
    p.maxAge = 5.8 + Math.random() * 1.4
  }

  let initialized = false
  const dArcLon = (2 * lonMax * PLANET_RADIUS) / segLon
  const dArcLat = (2 * latMax * PLANET_RADIUS) / segLat
  const radialScale = 0.36

  function syncTheme() {
    const p = GOSSAMER_PALETTES[theme]
    const isDark = theme === 'dark'
    veilUniforms.uBgColor.value.setHex(p.bgHex)
    veilUniforms.uBodyLimbColor.value.setHex(p.bodyLimbHex)
    veilUniforms.uHaloColor.value.setHex(p.haloHex)
    veilUniforms.uThreadColor.value.setHex(p.threadHex)
    veilUniforms.uNodeColor.value.setHex(p.nodeHex)
    veilUniforms.uAccentColor.value.setHex(p.accentHex)
    veilUniforms.uRimBase.value.set(p.rimBase[0], p.rimBase[1], p.rimBase[2])
    veilUniforms.uIsDark.value = isDark ? 1.0 : 0.0

    coronaUniforms.uHaloColor.value.setHex(p.haloHex)
    coronaUniforms.uAccentColor.value.setHex(p.accentHex)
    coronaUniforms.uIsDark.value = isDark ? 1.0 : 0.0
  }

  return {
    group,
    setTheme(nextTheme: GossamerThemeMode) {
      theme = nextTheme
      syncTheme()
    },
    onResize(nextBounds: GossamerViewportBounds) {
      bounds = { ...nextBounds }
    },
    update(
      elapsed: number,
      dt: number,
      cam: THREE.PerspectiveCamera,
      allowPulses: boolean,
    ) {
      if (Math.abs(cam.fov - PLANET_ORBIT_FOV) > 0.02) {
        cam.fov = damp(cam.fov, PLANET_ORBIT_FOV, 6.0, dt)
        cam.updateProjectionMatrix()
      }

      const simTime = elapsed * WHISPER_MOTION_SPEED

      // Gentle autonomous orbital breathing drift (completely independent of cursor)
      const targetCamX = Math.cos(simTime * 0.13) * 0.16
      const targetCamY = -0.12 + Math.sin(simTime * 0.09) * 0.04
      cam.position.x = damp(cam.position.x, targetCamX, 1.8, dt)
      cam.position.y = damp(cam.position.y, targetCamY, 1.8, dt)
      cam.position.z = damp(cam.position.z, 18.2, 3.0, dt)
      cam.lookAt(0, -0.22, 0)

      // Advance active ambient pulses
      for (let i = 0; i < PULSE_CAPACITY; i++) {
        const p = pulses[i]
        if (p && p.age < p.maxAge) {
          p.age += dt
          p.radius += dt * 0.28
        }
      }

      if (allowPulses && elapsed >= nextPulseAt) {
        spawnAmbientPulse()
        nextPulseAt = elapsed + 8.5 + Math.random() * 6.5
      }

      // Collect active pulses once per frame for fast inner loop
      const activePulses: Array<{
        x: number
        y: number
        env: number
        invSigma2: number
        cutoffR2: number
      }> = []
      for (let i = 0; i < PULSE_CAPACITY; i++) {
        const p = pulses[i]
        if (!p || p.age >= p.maxAge || p.strength <= 0) continue
        const u = p.age / p.maxAge
        const fadeIn = smoothstep(0, 0.24, u)
        const fadeOut = Math.pow(1 - u, 2.4)
        const env = fadeIn * fadeOut * p.strength * WHISPER_REACTIVITY
        if (env < 0.002) continue
        const sigma2 = p.radius * p.radius
        activePulses.push({
          x: p.x,
          y: p.y,
          env,
          invSigma2: 1 / sigma2,
          cutoffR2: sigma2 * 3.4,
        })
      }

      const effectiveHalfWidth = Math.max(bounds.halfWidth * 0.62, 6.4)
      const pulseCount = activePulses.length

      for (let i = 0; i < vertexCount; i++) {
        const ax = arcXArr[i]!
        const ay = arcYArr[i]!

        const billowZ = sampleOrganicSwell(ax * 0.78, ay * 0.78, simTime * 0.82) * 0.68

        let pulseZ = 0
        let pulseGlow = 0
        for (let k = 0; k < pulseCount; k++) {
          const ap = activePulses[k]!
          const dx = ax - ap.x
          const dy = ay - ap.y
          const r2 = dx * dx + dy * dy
          if (r2 < ap.cutoffR2) {
            const normR2 = r2 * ap.invSigma2
            const bell = Math.exp(-normR2) * (1 - 0.16 * normR2)
            pulseZ += bell * ap.env * 0.52
            if (bell > 0) pulseGlow += bell * ap.env * 0.48
          }
        }

        const gutterW = gutterAttenuation(
          baseWorldX[i]!,
          effectiveHalfWidth,
          WHISPER_GUTTER_FOCUS,
          0.09,
        )

        const taper = limbSkirtTaper[i]!
        const targetZ = (billowZ + pulseZ) * (0.42 + 0.58 * gutterW) * taper
        const targetGlow = clamp(pulseGlow * 1.4, 0, 0.55) * taper

        const z = initialized ? damp(smoothedZ[i]!, targetZ, 2.8, dt) : targetZ
        const glow = initialized ? damp(smoothedGlow[i]!, targetGlow, 2.4, dt) : targetGlow

        smoothedZ[i] = z
        smoothedGlow[i] = glow

        const lateralSway = Math.sin(ay * 0.16 + simTime * 0.19) * 0.055 * taper
        const r = PLANET_RADIUS + z * radialScale
        positions[i * 3] = PLANET_CENTER.x + baseNx[i]! * r + tanLonX[i]! * lateralSway
        positions[i * 3 + 1] = PLANET_CENTER.y + baseNy[i]! * r + tanLonY[i]! * lateralSway
        positions[i * 3 + 2] = PLANET_CENTER.z + baseNz[i]! * r + tanLonZ[i]! * lateralSway

        elevationData[i] = z
        glowData[i] = glow
        gutterData[i] = gutterW
      }

      for (let r = 0; r < rows; r++) {
        const rPrev = Math.max(0, r - 1)
        const rNext = Math.min(rows - 1, r + 1)
        const spanLat = (rNext - rPrev) * dArcLat || dArcLat

        for (let c = 0; c < cols; c++) {
          const cPrev = Math.max(0, c - 1)
          const cNext = Math.min(cols - 1, c + 1)
          const spanLon = (cNext - cPrev) * dArcLon || dArcLon
          const idx = r * cols + c

          const dzdLon =
            ((smoothedZ[r * cols + cNext]! - smoothedZ[r * cols + cPrev]!) * radialScale) / spanLon
          const dzdLat =
            ((smoothedZ[rNext * cols + c]! - smoothedZ[rPrev * cols + c]!) * radialScale) / spanLat

          const nx = baseNx[idx]! - tanLonX[idx]! * dzdLon - tanLatX[idx]! * dzdLat
          const ny = baseNy[idx]! - tanLonY[idx]! * dzdLon - tanLatY[idx]! * dzdLat
          const nz = baseNz[idx]! - tanLonZ[idx]! * dzdLon - tanLatZ[idx]! * dzdLat
          const invLen = 1 / (Math.hypot(nx, ny, nz) || 1)

          normals[idx * 3] = nx * invLen
          normals[idx * 3 + 1] = ny * invLen
          normals[idx * 3 + 2] = nz * invLen
        }
      }

      initialized = true
      posAttr.needsUpdate = true
      normAttr.needsUpdate = true
      elevAttr.needsUpdate = true
      glowAttr.needsUpdate = true
      gutterAttr.needsUpdate = true
    },
    dispose() {
      geo.dispose()
      veilMat.dispose()
      coronaGeo.dispose()
      coronaMat.dispose()
    },
  }
}
