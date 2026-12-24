<script setup lang="ts">
import { computed, ref } from 'vue';
import { BACKGROUNDS, type Stage } from '../stage';

const props = defineProps<{ stage: Stage }>();
const emit = defineEmits<{ team: [id: number] }>();
const s = props.stage.state;

const FIRST_COLOURS = 8;
const more = ref(false);
const colours = computed(() => (more.value || s.team >= FIRST_COLOURS ? s.teamColours : s.teamColours.slice(0, FIRST_COLOURS)));
</script>

<template>
  <div class="space-y-4 border-t border-line p-4 max-md:border-t-0">
    <section>
      <h2 class="title mb-1.5">Team colour</h2>
      <div class="flex flex-wrap" role="group" aria-label="Team colour">
        <button v-for="(c, i) in colours" :key="c.name" type="button" class="swatch" :style="{ backgroundColor: c.css }"
                :title="c.name" :aria-label="c.name" :aria-pressed="s.team === i" @click="emit('team', i)" />
      </div>
      <button v-if="colours.length < s.teamColours.length" type="button" class="mt-1 text-[13px] text-link hover:underline"
              @click="more = true">More colours</button>
    </section>
    <section>
      <h2 class="title mb-1.5">Background</h2>
      <div class="flex flex-wrap items-center" role="group" aria-label="Background">
        <button v-for="b in BACKGROUNDS" :key="b.color" type="button" class="swatch" :style="{ backgroundColor: b.color }"
                :title="b.label" :aria-label="b.label" :aria-pressed="s.background === b.color"
                @click="stage.setBackground(b.color)" />
        <label class="ml-auto flex h-9 items-center gap-2">
          <input type="checkbox" :checked="s.grid" @change="stage.setGrid(($event.target as HTMLInputElement).checked)"> Grid
        </label>
      </div>
    </section>
    <section v-if="s.cameras.length">
      <h2 class="title mb-1.5">Camera</h2>
      <select class="field" aria-label="Camera" :value="s.camera"
              @change="stage.setCamera(Number(($event.target as HTMLSelectElement).value))">
        <option :value="-1">Free</option>
        <option v-for="(c, i) in s.cameras" :key="i" :value="i">{{ c }}</option>
      </select>
    </section>
  </div>
</template>
