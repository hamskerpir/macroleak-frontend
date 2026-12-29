<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { useTheme } from '@/composables/useTheme'
import {
  createGossamerVeilController,
  GOSSAMER_PALETTES,
  type GossamerThemeMode,
  type GossamerVeilController,
  type GossamerViewportBounds,
} from './gossamerVeil'

const mountEl = ref<HTMLDivElement | null>(null)
const webglUnavailable = ref(false)
const { isDark } = useTheme()

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return true
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
    const gpu = String(gl.getParameter(param))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)
  } catch {
    return true
  }
}

function computeViewportBounds(camera: THREE.PerspectiveCamera): GossamerViewportBounds {
  const dist = Math.abs(camera.position.z) || 18.2
  const vFov = THREE.MathUtils.degToRad(camera.fov)
  const height = 2 * Math.tan(vFov / 2) * dist
  const width = height * camera.aspect
  return {
    halfWidth: width / 2,
    halfHeight: height / 2,
    aspect: camera.aspect,
  }
}

let cleanup: (() => void) | null = null
let applyThemeFn: ((mode: GossamerThemeMode) => void) | null = null

watch(isDark, (dark) => {
  applyThemeFn?.(dark ? 'dark' : 'light')
})

onMounted(() => {
  const container = mountEl.value
  if (!container || typeof window === 'undefined') return

  const isSoftwareGl = detectSoftwareWebGL()
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'low-power',
      alpha: false,
    })
  } catch {
    webglUnavailable.value = true
    return
  }

  const initialRect = container.getBoundingClientRect()
  const width = Math.max(1, Math.round(initialRect.width || window.innerWidth || 1280))
  const height = Math.max(1, Math.round(initialRect.height || window.innerHeight || 720))

  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = false

  const canvasEl = renderer.domElement
  canvasEl.style.display = 'block'
  canvasEl.style.width = '100%'
  canvasEl.style.height = '100%'
  container.appendChild(canvasEl)

  const initialTheme: GossamerThemeMode = isDark.value ? 'dark' : 'light'
  const initialPal = GOSSAMER_PALETTES[initialTheme]

  const scene = new THREE.Scene()
  const bgColor = new THREE.Color(initialPal.bgHex)
  scene.background = bgColor

  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 120)
  camera.position.set(0, -0.12, 18.2)
  camera.lookAt(0, -0.22, 0)

  const controller: GossamerVeilController = createGossamerVeilController(
    initialTheme,
    computeViewportBounds(camera),
    camera,
  )
  scene.add(controller.group)

  applyThemeFn = (next: GossamerThemeMode) => {
    const pal = GOSSAMER_PALETTES[next]
    bgColor.setHex(pal.bgHex)
    controller.setTheme(next)
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera)
  }

  const resize = () => {
    const rect = container.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    controller.onResize(computeViewportBounds(camera))
  }

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
  resizeObserver?.observe(container)

  let contextLost = false
  const onContextLost = (e: Event) => {
    e.preventDefault()
    contextLost = true
  }
  const onContextRestored = () => {
    contextLost = false
  }
  canvasEl.addEventListener('webglcontextlost', onContextLost)
  canvasEl.addEventListener('webglcontextrestored', onContextRestored)

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  let isCancelled = false
  let frameId = 0
  let timeoutId = 0
  let elapsedTotal = 0
  let lastNow = performance.now()
  let paused = document.hidden

  const scheduleNext = () => {
    if (isCancelled || paused) return
    if (isSoftwareGl) {
      timeoutId = window.setTimeout(tick, 90)
    } else {
      frameId = window.requestAnimationFrame(tick)
    }
  }

  const tick = () => {
    if (isCancelled || paused) return

    const now = performance.now()
    const rawDt = Math.min((now - lastNow) / 1000, 0.1)
    lastNow = now

    const reduced = reducedMotionQuery.matches
    const motionScale = reduced ? 0.12 : 1
    elapsedTotal += rawDt * motionScale

    if (!contextLost) {
      controller.update(elapsedTotal, rawDt, camera, !reduced)
      renderer.render(scene, camera)
    }

    scheduleNext()
  }

  const onVisibilityChange = () => {
    paused = document.hidden
    if (paused) {
      window.cancelAnimationFrame(frameId)
      window.clearTimeout(timeoutId)
    } else {
      lastNow = performance.now()
      scheduleNext()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  // Always paint initial frame even if tab starts visible or reduced motion is active
  if (!contextLost) {
    controller.update(0, 0, camera, false)
    renderer.render(scene, camera)
  }
  scheduleNext()

  cleanup = () => {
    isCancelled = true
    applyThemeFn = null
    window.cancelAnimationFrame(frameId)
    window.clearTimeout(timeoutId)
    resizeObserver?.disconnect()
    document.removeEventListener('visibilitychange', onVisibilityChange)
    canvasEl.removeEventListener('webglcontextlost', onContextLost)
    canvasEl.removeEventListener('webglcontextrestored', onContextRestored)
    scene.remove(controller.group)
    controller.dispose()
    renderer.dispose()
    if (canvasEl.parentNode === container) {
      container.removeChild(canvasEl)
    }
  }
})

onBeforeUnmount(() => {
  cleanup?.()
  cleanup = null
})
</script>

<template>
  <div
    ref="mountEl"
    aria-hidden="true"
    data-bg-mode="gossamer-veil"
    class="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none bg-canvas"
  >
    <div v-if="webglUnavailable" class="w-full h-full bg-canvas" />
  </div>
</template>
