<script setup lang="ts">
// Search and categories over the game's models.
import { computed, ref } from 'vue';
import {
    CATEGORIES, countModels, search, showsNoise, subChoices, type CategoryId, type Filter, type Game, type Group,
} from '../catalog';
import ModelList from './ModelList.vue';

const props = defineProps<{ groups: Group[]; filter: Filter; selected: string }>();
const emit = defineEmits<{ filter: [filter: Filter]; select: [group: Group, byKey: boolean]; leave: [] }>();

const input = ref<HTMLInputElement>();
defineExpose({ focus: () => { input.value?.focus(); input.value?.select(); } });

const result = computed(() => search(props.groups, props.filter));
const subs = computed(() => subChoices(props.groups, props.filter.category));
const noise = computed(() => showsNoise(props.filter) || props.filter.category === 'terrain');
const scope = computed(() => {
    const category = CATEGORIES.find((c) => c.id === props.filter.category);
    if (!category) return '';
    const sub = subs.value.find((s) => s.id === props.filter.sub);
    return ` in ${category.label}${sub ? ` › ${sub.label}` : ''}`;
});
const count = computed(() => {
    const n = countModels(result.value.groups);
    return `${n.toLocaleString('en')} ${n === 1 ? 'model' : 'models'}${scope.value}`;
});

function set(change: Partial<Filter>) { emit('filter', { ...props.filter, ...change }); }
function setCategory(category: CategoryId | '') { set({ category, sub: '' }); }
</script>

<template>
  <!-- Where the list has little room left, the filters scroll away above it. -->
  <div class="flex min-h-0 flex-1 flex-col narrow:overflow-y-auto">
    <div class="shrink-0 space-y-2 border-b border-line p-3">
      <input ref="input" type="search" class="field" placeholder="Search models, for example marine"
             aria-label="Search models" :value="filter.query" autocomplete="off" spellcheck="false"
             @input="set({ query: ($event.target as HTMLInputElement).value })"
             @keydown.esc.prevent="set({ query: '' })">
      <div class="flex gap-1.5 overflow-x-auto pb-1 wide:flex-wrap" role="group" aria-label="Category">
        <button type="button" class="chip" :aria-pressed="!filter.category" @click="setCategory('')">All</button>
        <button v-for="c in CATEGORIES" :key="c.id" type="button" class="chip" :aria-pressed="filter.category === c.id"
                @click="setCategory(filter.category === c.id ? '' : c.id)">{{ c.label }}</button>
      </div>
      <div v-if="subs.length" class="flex gap-1.5 overflow-x-auto pb-1 wide:max-h-20 wide:flex-wrap wide:overflow-y-auto"
           role="group" aria-label="Group">
        <button v-for="s in subs" :key="s.id" type="button" class="chip h-7 px-2.5" :aria-pressed="filter.sub === s.id"
                @click="set({ sub: filter.sub === s.id ? '' : s.id })">{{ s.label }}</button>
      </div>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <select class="h-8 border border-line bg-page px-2 pointer-coarse:text-base" aria-label="Game" :value="filter.game"
                @change="set({ game: ($event.target as HTMLSelectElement).value as Game })">
          <option value="">All games</option>
          <option value="sc2">StarCraft II</option>
          <option value="war3">Warcraft III</option>
        </select>
        <label class="flex items-center gap-2 py-1">
          <input type="checkbox" :checked="noise" :disabled="noise && !filter.all"
                 @change="set({ all: ($event.target as HTMLInputElement).checked })">
          Show death, debris and cliff pieces
        </label>
      </div>
    </div>
    <p class="shrink-0 px-4 py-2 text-[13px] text-muted" role="status">{{ count }}</p>
    <ModelList v-if="result.groups.length" class="narrow:min-h-40" :groups="result.groups" :selected="selected" label="Models"
               @select="(g, k) => emit('select', g, k)" @leave="emit('leave')" />
    <div v-else class="space-y-3 px-4">
      <p>No models match “{{ filter.query }}”{{ scope }}.</p>
      <div class="flex flex-wrap gap-2">
        <button v-if="filter.category || filter.game" type="button" class="btn"
                @click="set({ category: '', sub: '', game: '' })">Search all categories</button>
        <button v-if="result.hidden" type="button" class="btn" @click="set({ all: true })">
          Show {{ result.hidden }} hidden {{ result.hidden === 1 ? 'model' : 'models' }}
        </button>
      </div>
    </div>
  </div>
</template>
