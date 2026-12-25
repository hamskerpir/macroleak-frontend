<script setup lang="ts">
withDefaults(
  defineProps<{
    as?: 'div' | 'figure' | 'section' | 'article'
    ticks?: 'all' | 'top' | 'none'
  }>(),
  {
    as: 'div',
    ticks: 'all',
  },
)
</script>

<template>
  <component :is="as" class="ml-card">
    <template v-if="ticks !== 'none'">
      <span aria-hidden="true" class="ml-card__tick ml-card__tick--tl" />
      <span aria-hidden="true" class="ml-card__tick ml-card__tick--tr" />
      <template v-if="ticks === 'all'">
        <span aria-hidden="true" class="ml-card__tick ml-card__tick--bl" />
        <span aria-hidden="true" class="ml-card__tick ml-card__tick--br" />
      </template>
    </template>
    <slot />
  </component>
</template>
