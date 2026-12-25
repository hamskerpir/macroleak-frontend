export interface RegimeCubeColors {
  primaryColor: string
  accentColor: string
}

export interface RegimeCubeTask {
  id: symbol
  canvas: HTMLCanvasElement
  size: number
  colors: RegimeCubeColors
}

type ThreeCore = {
  AmbientLight: typeof import('three').AmbientLight
  BoxGeometry: typeof import('three').BoxGeometry
  Color: typeof import('three').Color
  DirectionalLight: typeof import('three').DirectionalLight
  Group: typeof import('three').Group
  Mesh: typeof import('three').Mesh
  MeshLambertMaterial: typeof import('three').MeshLambertMaterial
  OrthographicCamera: typeof import('three').OrthographicCamera
  SRGBColorSpace: typeof import('three').SRGBColorSpace
  Scene: typeof import('three').Scene
  WebGLRenderer: typeof import('three').WebGLRenderer
}

interface CubeSceneEntry {
  scene: import('three').Scene
  camera: import('three').OrthographicCamera
  primaryMat: import('three').MeshLambertMaterial
  accentMat: import('three').MeshLambertMaterial
  geometries: Array<import('three').BoxGeometry>
  lastColorsKey: string
}

// True symmetric isometric orientation (-45° Y yaw, +35.264° X pitch)
const ISO_ROT_X = Math.atan(1 / Math.SQRT2)
const ISO_ROT_Y = -Math.PI / 4

let threeCorePromise: Promise<ThreeCore> | null = null
let THREE_CORE: ThreeCore | null = null
let sharedRenderer: import('three').WebGLRenderer | null = null
let sharedOffscreenCanvas: HTMLCanvasElement | null = null
let webglFailed = false
let rafId: number | null = null

const tasks = new Map<symbol, RegimeCubeTask>()
const scenes = new Map<symbol, CubeSceneEntry>()

function loadThreeCore(): Promise<ThreeCore> {
  if (!threeCorePromise) {
    threeCorePromise = import('three').then((m) => {
      const core: ThreeCore = {
        AmbientLight: m.AmbientLight,
        BoxGeometry: m.BoxGeometry,
        Color: m.Color,
        DirectionalLight: m.DirectionalLight,
        Group: m.Group,
        Mesh: m.Mesh,
        MeshLambertMaterial: m.MeshLambertMaterial,
        OrthographicCamera: m.OrthographicCamera,
        SRGBColorSpace: m.SRGBColorSpace,
        Scene: m.Scene,
        WebGLRenderer: m.WebGLRenderer,
      }
      THREE_CORE = core
      return core
    })
  }
  return threeCorePromise
}

function calibrateAlbedo(
  T: ThreeCore,
  hex: string,
  minL = 0.24,
  maxL = 0.82,
): import('three').Color {
  const col = new T.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  col.getHSL(hsl, T.SRGBColorSpace)
  const clampedL = Math.min(maxL, Math.max(minL, hsl.l))
  if (Math.abs(clampedL - hsl.l) > 0.002) {
    col.setHSL(hsl.h, hsl.s, clampedL, T.SRGBColorSpace)
  }
  return col
}

function ensureRenderer(T: ThreeCore, pxSize: number): import('three').WebGLRenderer | null {
  if (webglFailed || typeof document === 'undefined') return null
  if (!sharedRenderer) {
    try {
      sharedOffscreenCanvas = document.createElement('canvas')
      sharedRenderer = new T.WebGLRenderer({
        canvas: sharedOffscreenCanvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
        preserveDrawingBuffer: true,
      })
      sharedRenderer.setPixelRatio(1)
      sharedRenderer.setClearColor(0x000000, 0)
    } catch {
      webglFailed = true
      sharedRenderer = null
      return null
    }
  }
  const currentW = sharedOffscreenCanvas?.width ?? 0
  const target = Math.max(currentW, Math.min(256, Math.ceil(pxSize)))
  if (target > currentW) {
    sharedRenderer.setSize(target, target, false)
  }
  return sharedRenderer
}

function buildRegimeCubeScene(T: ThreeCore, colors: RegimeCubeColors): CubeSceneEntry {
  const scene = new T.Scene()
  const frustum = 2.25
  const camera = new T.OrthographicCamera(-frustum, frustum, frustum, -frustum, 0.1, 50)
  camera.position.set(0, 0, 10)
  camera.lookAt(0, 0, 0)

  scene.add(new T.AmbientLight(0xffffff, 0.95))

  const keyLight = new T.DirectionalLight(0xffffff, 1.55)
  keyLight.position.set(-3.2, 8.5, 4.8)
  scene.add(keyLight)

  const fillLight = new T.DirectionalLight(0xffffff, 0.55)
  fillLight.position.set(-6.5, -1.5, 5.5)
  scene.add(fillLight)

  const primaryMat = new T.MeshLambertMaterial({
    color: calibrateAlbedo(T, colors.primaryColor, 0.24, 0.82),
    flatShading: true,
  })
  const accentMat = new T.MeshLambertMaterial({
    color: calibrateAlbedo(T, colors.accentColor, 0.28, 0.77),
    flatShading: true,
  })

  const root = new T.Group()
  const w = 1.88

  const lowerGeom = new T.BoxGeometry(w, 0.66, w)
  const lowerBlock = new T.Mesh(lowerGeom, primaryMat)
  lowerBlock.position.set(-0.2, -0.6, 0)
  root.add(lowerBlock)

  const faultGeom = new T.BoxGeometry(w, 0.36, w)
  const faultSlab = new T.Mesh(faultGeom, accentMat)
  faultSlab.position.set(0, 0, 0)
  root.add(faultSlab)

  const upperGeom = new T.BoxGeometry(w, 0.66, w)
  const upperBlock = new T.Mesh(upperGeom, primaryMat)
  upperBlock.position.set(0.2, 0.6, 0)
  root.add(upperBlock)

  root.rotation.set(ISO_ROT_X, ISO_ROT_Y, 0)
  scene.add(root)

  return {
    scene,
    camera,
    primaryMat,
    accentMat,
    geometries: [lowerGeom, faultGeom, upperGeom],
    lastColorsKey: `${colors.primaryColor}|${colors.accentColor}`,
  }
}

function drawFallback2d(ctx: CanvasRenderingContext2D, pxSize: number, colors: RegimeCubeColors) {
  ctx.clearRect(0, 0, pxSize, pxSize)
  const s = pxSize / 32
  const poly = (pts: ReadonlyArray<[number, number]>, fill: string) => {
    ctx.beginPath()
    pts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x * s, y * s)
      else ctx.lineTo(x * s, y * s)
    })
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }
  poly(
    [
      [14.6, 13.9],
      [23.1, 18.8],
      [14.6, 23.7],
      [6.1, 18.8],
    ],
    colors.primaryColor,
  )
  poly(
    [
      [16, 9.8],
      [24.5, 14.7],
      [16, 19.6],
      [7.5, 14.7],
    ],
    colors.accentColor,
  )
  poly(
    [
      [17.4, 4.6],
      [25.9, 9.5],
      [17.4, 14.4],
      [8.9, 9.5],
    ],
    colors.primaryColor,
  )
}

function flushRender() {
  rafId = null
  const T = THREE_CORE
  if (!T || tasks.size === 0) return

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1

  for (const [id, task] of tasks.entries()) {
    const pxSize = Math.max(16, Math.round(task.size * dpr))
    if (task.canvas.width !== pxSize || task.canvas.height !== pxSize) {
      task.canvas.width = pxSize
      task.canvas.height = pxSize
    }

    let entry = scenes.get(id)
    if (!entry) {
      entry = buildRegimeCubeScene(T, task.colors)
      scenes.set(id, entry)
    } else {
      const nextKey = `${task.colors.primaryColor}|${task.colors.accentColor}`
      if (entry.lastColorsKey !== nextKey) {
        entry.lastColorsKey = nextKey
        entry.primaryMat.color.copy(calibrateAlbedo(T, task.colors.primaryColor, 0.24, 0.82))
        entry.accentMat.color.copy(calibrateAlbedo(T, task.colors.accentColor, 0.28, 0.77))
      }
    }

    const ctx2d = task.canvas.getContext('2d')
    if (!ctx2d) continue

    const renderer = ensureRenderer(T, pxSize)
    if (renderer && sharedOffscreenCanvas) {
      const bufH = sharedOffscreenCanvas.height
      renderer.setViewport(0, 0, pxSize, pxSize)
      renderer.setScissor(0, 0, pxSize, pxSize)
      renderer.setScissorTest(true)
      renderer.clear()
      renderer.render(entry.scene, entry.camera)

      ctx2d.clearRect(0, 0, pxSize, pxSize)
      ctx2d.drawImage(sharedOffscreenCanvas, 0, bufH - pxSize, pxSize, pxSize, 0, 0, pxSize, pxSize)
    } else {
      drawFallback2d(ctx2d, pxSize, task.colors)
    }
  }
}

export function requestRegimeCubeRender() {
  if (typeof window === 'undefined') return
  if (!THREE_CORE) {
    void loadThreeCore().then(() => {
      if (rafId === null && tasks.size > 0) {
        rafId = window.requestAnimationFrame(flushRender)
      }
    })
    return
  }
  if (rafId === null && tasks.size > 0) {
    rafId = window.requestAnimationFrame(flushRender)
  }
}

export function registerRegimeCubeTask(task: RegimeCubeTask) {
  tasks.set(task.id, task)
  requestRegimeCubeRender()
}

export function unregisterRegimeCubeTask(id: symbol) {
  tasks.delete(id)
  const entry = scenes.get(id)
  if (entry) {
    for (const g of entry.geometries) g.dispose()
    entry.primaryMat.dispose()
    entry.accentMat.dispose()
    scenes.delete(id)
  }
  if (tasks.size === 0 && rafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
}
