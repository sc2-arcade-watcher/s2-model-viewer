<script setup lang="ts">
// Rows of models. Only those in view exist in the page: the list can hold all
// 18,000. One tab stop; the arrow keys move the selection.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Group } from '../catalog';

const props = defineProps<{ groups: Group[]; selected: string; label: string }>();
const emit = defineEmits<{ select: [group: Group, byKey: boolean]; leave: [] }>();

const ROW = 52;
const EXTRA = 6;
/** Arrow keys load a model only once they rest. */
const REST_MS = 150;

const box = ref<HTMLElement>();
const top = ref(0);
const height = ref(600);
const active = ref(-1);

const first = computed(() => Math.max(0, Math.floor(top.value / ROW) - EXTRA));
const rows = computed(() => props.groups.slice(first.value, first.value + Math.ceil(height.value / ROW) + 2 * EXTRA));

let observer: ResizeObserver | undefined;
let timer = 0;
onMounted(() => {
    observer = new ResizeObserver(() => { height.value = box.value?.clientHeight ?? 600; });
    observer.observe(box.value!);
});
onBeforeUnmount(() => { observer?.disconnect(); clearTimeout(timer); });

function reveal(index: number, centre: boolean) {
    const el = box.value;
    if (!el || index < 0) return;
    const y = index * ROW;
    if (y >= el.scrollTop && y + ROW <= el.scrollTop + el.clientHeight) return;
    el.scrollTop = centre ? y - el.clientHeight / 2 : y < el.scrollTop ? y : y + ROW - el.clientHeight;
}

watch([() => props.groups, () => props.selected], async ([groups, selected], old) => {
    active.value = groups.findIndex((g) => g.id === selected);
    await nextTick();
    // A new list starts at its top unless the shown model is in it by link.
    if (old[0] && old[0] !== groups && box.value) box.value.scrollTop = 0;
    if (old[1] !== selected) reveal(active.value, true);
}, { immediate: true });

function move(e: KeyboardEvent) {
    const page = Math.max(1, Math.floor(height.value / ROW) - 1);
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -Infinity, End: Infinity }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); emit('leave'); return; }
    if (by === undefined || !props.groups.length) return;
    e.preventDefault();
    active.value = Math.min(props.groups.length - 1, Math.max(0, active.value + by));
    reveal(active.value, false);
    clearTimeout(timer);
    timer = window.setTimeout(() => {
        const group = props.groups[active.value];
        if (group && group.id !== props.selected) emit('select', group, true);
    }, REST_MS);
}
function where(g: Group) { return g.folder.split('/').slice(0, 2).join(' / '); }
</script>

<template>
  <div ref="box" role="listbox" tabindex="0" :aria-label="label" class="relative min-h-0 flex-1 overflow-y-auto"
       :aria-activedescendant="active >= first && active < first + rows.length ? `row-${active}` : undefined"
       @scroll.passive="top = ($event.target as HTMLElement).scrollTop" @keydown="move">
    <div :style="{ height: groups.length * ROW + 'px' }">
      <div v-for="(g, i) in rows" :id="`row-${first + i}`" :key="g.id" role="option"
           :aria-selected="g.id === selected" :aria-setsize="groups.length" :aria-posinset="first + i + 1"
           class="absolute inset-x-0 cursor-pointer border-l-2 px-4 py-1.5 hover:bg-selected"
           :class="[g.id === selected ? 'border-link bg-selected' : 'border-transparent',
                    first + i === active && g.id !== selected ? 'outline-1 -outline-offset-1 outline-line' : '']"
           :style="{ top: (first + i) * ROW + 'px', height: ROW + 'px' }" @click="emit('select', g, false)">
        <div class="truncate" :title="g.name">{{ g.name }}</div>
        <div class="flex items-center gap-1.5 overflow-hidden text-[13px]/5 text-muted">
          <span class="truncate" :title="g.folder">{{ where(g) }}</span>
          <span v-if="g.models.length > 1" class="tag">{{ g.models.length }} variants</span>
          <span v-for="t in g.tags" :key="t" class="tag">{{ t }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
