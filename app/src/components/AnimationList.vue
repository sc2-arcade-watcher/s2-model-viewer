<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = defineProps<{ names: string[]; current: number; empty: string }>();
const emit = defineEmits<{ play: [index: number]; copy: [text: string, what: string] }>();

/** A short list is quicker to read than to filter. */
const FILTER_FROM = 13;
const filter = ref('');
watch(() => props.names, () => { filter.value = ''; });
const shown = computed(() => {
    const f = filter.value.trim().toLowerCase();
    return props.names.map((name, index) => ({ name, index })).filter((s) => s.name.toLowerCase().includes(f));
});
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col" aria-labelledby="animations-title">
    <h2 id="animations-title" class="title flex justify-between px-4 pt-3 pb-2">
      Animations <span v-if="names.length" class="font-normal text-muted">{{ names.length }}</span>
    </h2>
    <div v-if="names.length >= FILTER_FROM" class="px-4 pb-2">
      <input v-model="filter" type="search" class="field h-9" placeholder="Filter" aria-label="Filter animations">
    </div>
    <p v-if="!names.length" class="px-4 pb-3 text-muted">{{ empty }}</p>
    <ul v-else class="min-h-0 flex-1 overflow-y-auto pb-2">
      <li v-for="s in shown" :key="s.index" class="group flex border-l-2 hover:bg-selected"
          :class="s.index === current ? 'border-link bg-selected' : 'border-transparent'">
        <button type="button" class="h-9 min-w-0 flex-1 truncate pl-3.5 text-left narrow:h-11" :title="s.name"
                :aria-current="s.index === current ? 'true' : undefined" @click="emit('play', s.index)">{{ s.name }}</button>
        <button type="button" class="px-3 text-[13px] text-muted hover:text-ink wide:opacity-0 wide:group-hover:opacity-100 wide:focus-visible:opacity-100"
                :aria-label="`Copy name: ${s.name}`" @click="emit('copy', s.name, 'Name')">Copy</button>
      </li>
      <li v-if="!shown.length" class="px-4 text-muted">No animation matches “{{ filter }}”.</li>
    </ul>
  </section>
</template>
