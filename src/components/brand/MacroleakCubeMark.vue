<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  registerRegimeCubeTask,
  requestRegimeCubeRender,
  unregisterRegimeCubeTask,
  type RegimeCubeTask,
} from '@/components/brand/threeRegimeCube'
import { useTheme } from '@/composables/useTheme'

const props = withDefaults(
  defineProps<{
    size?: number
    primaryColor?: string
    accentColor?: string
  }>(),
  {
    size: 20,
  },
)

const { palette } = useTheme()

const effectivePrimary = computed(() => props.primaryColor ?? palette.value.inkPrimary)
const effectiveAccent = computed(() => props.accentColor ?? palette.value.accentPrimary)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const taskId = Symbol('MacroleakCubeMark')
let taskObj: RegimeCubeTask | null = null

const syncTask = () => {
  if (!taskObj) return
  taskObj.size = props.size
  taskObj.colors = {
    primaryColor: effectivePrimary.value,
    accentColor: effectiveAccent.value,
  }
  requestRegimeCubeRender()
}

onMounted(() => {
  const el = canvasRef.value
  if (!el) return
  taskObj = {
    id: taskId,
    canvas: el,
    size: props.size,
    colors: {
      primaryColor: effectivePrimary.value,
      accentColor: effectiveAccent.value,
    },
  }
  registerRegimeCubeTask(taskObj)
})

watch(
  () => [props.size, effectivePrimary.value, effectiveAccent.value],
  () => {
    syncTask()
  },
)

onBeforeUnmount(() => {
  unregisterRegimeCubeTask(taskId)
  taskObj = null
})
</script>

<template>
  <canvas
    ref="canvasRef"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
    }"
    aria-hidden="true"
    class="shrink-0 block select-none"
  />
</template>
