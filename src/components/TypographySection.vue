<script setup lang="ts"></script>

<template>
  <section class="flex flex-col gap-6">
    <div class="border-b border-border-gray pb-3">
      <h2 class="m-0 font-serif text-[24px] font-normal text-black">Typography Stacks</h2>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <!-- Serif -->
      <div class="p-5 border border-border-gray rounded-xl bg-sand/40 flex flex-col gap-3">
        <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Editorial Serif
        </div>
        <div class="font-serif text-[28px] leading-tight text-black">Libre Caslon Text</div>
        <p class="font-serif italic text-[16px] text-graphite">
          Used for headlines, report titles, narrative analysis, and decorative blockquotes.
        </p>
        <div class="font-mono text-[11px] text-stone-gray mt-auto">font-serif</div>
      </div>

      <!-- Sans -->
      <div class="p-5 border border-border-gray rounded-xl bg-sand/40 flex flex-col gap-3">
        <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Interface Sans
        </div>
        <div class="font-sans text-[26px] font-medium leading-tight text-black">
          IBM Plex Sans
        </div>
        <p class="font-sans text-[14px] text-graphite">
          Clean grotesque used for UI controls, navigation items, tooltips, buttons, and
          captions.
        </p>
        <div class="font-mono text-[11px] text-stone-gray mt-auto">font-sans</div>
      </div>

      <!-- Mono -->
      <div class="p-5 border border-border-gray rounded-xl bg-sand/40 flex flex-col gap-3">
        <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Technical Monospace
        </div>
        <div class="font-mono text-[22px] leading-tight text-black">IBM Plex Mono</div>
        <p class="font-mono text-[13px] text-graphite">
          Precise monospace for data query arguments, key identifiers, code snippets, and units.
        </p>
        <div class="font-mono text-[11px] text-stone-gray mt-auto">font-mono</div>
      </div>
    </div>
  </section>
</template>
