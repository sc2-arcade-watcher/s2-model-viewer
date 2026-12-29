<script setup lang="ts">
// The canvas with what belongs to the model on it: name, path, playback, and
// whatever went wrong.
import { computed, onMounted, ref } from 'vue';
import type { Stage } from '../stage';

const props = defineProps<{
    stage: Stage;
    name: string;
    /** Shown and copied as is; empty hides the line. */
    path: string;
    local: boolean;
    variant: number;
    variants: number;
    /** Replaces the canvas: the model asked for does not exist, or none is open. */
    notice: string;
    /** Set while missing textures may still be found in the game's files. */
    canLookUp: boolean;
}>();
const emit = defineEmits<{
    copy: [text: string, what: string]; copyLink: []; variant: [by: number]; retry: [];
    addFiles: []; lookUp: []; openFiles: [];
}>();

const s = props.stage.state;
const canvas = ref<HTMLCanvasElement>();
const hint = ref(true);
const details = ref(false);
defineExpose({ focus: () => canvas.value?.focus() });
onMounted(() => { void props.stage.init(canvas.value!); });

const problem = computed(() => ({
    '': '',
    'no-webgpu': 'This browser cannot show 3D models. Try a current version of Chrome, Edge or Safari on a computer, or Firefox on Windows or a newer Mac. You can still search and copy model paths.',
    'no-textures': 'This device cannot show the game’s textures. Most phones cannot. Open this page on a computer to see the model. You can still search and copy model paths.',
    engine: 'The 3D view could not start. Reload the page to try again.',
    stopped: 'The 3D view stopped working. Reload the page to start it again.',
}[s.problem]));
// Nothing on the stage yet. Starting the engine can freeze the page, so this has to make sense without moving.
const starting = computed(() => !!props.name && !s.drawn && !problem.value && !props.notice && !s.failed);
const playing = computed(() => (s.sequence >= 0 ? s.sequences[s.sequence] : ''));
const label = computed(() => (props.name
    ? `3D view of ${props.name}${playing.value ? `, playing ${playing.value}` : ''}` : '3D view'));
const missing = computed(() => {
    const n = s.missing.length;
    if (props.local) return `${n} ${n === 1 ? 'texture was' : 'textures were'} not found. Add the .dds files to see ${n === 1 ? 'it' : 'them'}.`;
    return `${n} ${n === 1 ? 'texture is' : 'textures are'} missing, shown in white.`;
});

function key(e: KeyboardEvent) {
    const orbit: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const turn = orbit[e.key];
    if (turn) props.stage.orbit(...turn);
    else if (e.key === '+' || e.key === '=') props.stage.zoom(1);
    else if (e.key === '-') props.stage.zoom(-1);
    else return;
    e.preventDefault();
    hint.value = false;
}

/**
 * Zoom by the distance scrolled. The engine's own listener takes every event for
 * a full step of a mouse wheel, and a touchpad sends dozens of small ones.
 * https://developer.mozilla.org/en-US/docs/Web/API/WheelEvent/deltaMode
 */
function wheel(e: WheelEvent) {
    if (e.target !== canvas.value) return;
    e.preventDefault();
    e.stopPropagation();
    const unit = [1, 100 / 3, 800][e.deltaMode] ?? 1;
    // Browsers report a pinch on a touchpad as Ctrl and a wheel, in much smaller numbers.
    props.stage.scroll(e.deltaY * unit * (e.ctrlKey ? 10 : 1));
    hint.value = false;
}
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-col bg-stage" aria-label="Model">
    <header class="flex min-h-14 items-center gap-3 border-b border-line bg-panel px-4 py-2">
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-lg/6 font-medium" :title="name">{{ name || 'No model open' }}</h1>
        <div v-if="path" class="flex items-center gap-2">
          <code class="truncate font-mono text-xs/4 text-muted" :title="path">{{ path }}</code>
          <button type="button" class="-my-1 shrink-0 py-1 text-[13px]/4 text-link hover:underline"
                  @click="emit('copy', path, 'Path')">Copy path</button>
        </div>
      </div>
      <button type="button" class="btn-action shrink-0" :disabled="local || !name"
              :title="local ? 'Files from your device cannot be shared by link.' : undefined" @click="emit('copyLink')">
        Copy link
      </button>
    </header>

    <div class="relative min-h-0 flex-1" @wheel.capture="wheel">
      <!-- Absolute, so the engine's resizing of the canvas never moves the layout it is measured from. -->
      <canvas id="stage" ref="canvas" role="img" tabindex="0" :aria-label="label"
              class="absolute inset-0 size-full touch-none" @keydown="key" @pointerdown="hint = false" />
      <p v-if="starting" class="pointer-events-none absolute inset-x-0 top-1/2 text-center text-muted" aria-hidden="true">Loading…</p>
      <div v-else-if="s.loading" class="loading absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-line" aria-hidden="true" />
      <div v-if="problem || notice || s.failed" class="absolute inset-0 flex items-center justify-center bg-stage p-6">
        <div class="max-w-md space-y-3 text-center" role="alert">
          <template v-if="problem"><p>{{ problem }}</p></template>
          <template v-else-if="notice">
            <p>{{ notice }}</p>
            <button v-if="local" type="button" class="btn" @click="emit('openFiles')">Open files</button>
          </template>
          <template v-else>
            <p>This model could not be shown.</p>
            <button type="button" class="btn" @click="emit('retry')">Try again</button>
          </template>
        </div>
      </div>
      <template v-else-if="s.ready">
        <p v-if="hint && name" class="pointer-events-none absolute inset-x-0 top-3 text-center text-[13px] text-muted">
          Drag to rotate, <span class="pointer-coarse:hidden">scroll</span><span class="hidden pointer-coarse:inline">pinch</span> to zoom
        </p>
        <div class="absolute right-3 bottom-3 flex">
          <button type="button" class="btn w-10 px-0 text-lg" aria-label="Zoom out" title="Zoom out" @click="stage.zoom(-1)">−</button>
          <button type="button" class="btn -ml-px w-10 px-0 text-lg" aria-label="Zoom in" title="Zoom in" @click="stage.zoom(1)">+</button>
          <button type="button" class="btn -ml-px" title="Fit the model in view (F)" @click="stage.fit()">Fit</button>
        </div>
        <div v-if="variants > 1" class="absolute bottom-3 left-3 flex items-center border border-line bg-panel">
          <button type="button" class="h-10 w-9 hover:bg-selected" aria-label="Previous variant" title="Previous variant (,)" @click="emit('variant', -1)">‹</button>
          <span class="px-1 text-[13px]">{{ variant + 1 }}/{{ variants }}</span>
          <button type="button" class="h-10 w-9 hover:bg-selected" aria-label="Next variant" title="Next variant (.)" @click="emit('variant', 1)">›</button>
        </div>
      </template>
    </div>

    <div v-if="s.missing.length && !s.failed && !notice" class="border-t border-warn bg-panel px-4 py-2 text-[13px]" role="status">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span><span class="text-warn" aria-hidden="true">⚠ </span>{{ missing }}</span>
        <button v-if="local" type="button" class="text-link hover:underline" @click="emit('addFiles')">Add files</button>
        <button v-if="canLookUp" type="button" class="text-link hover:underline"
                title="Sends the missing texture names to this site, not your files" @click="emit('lookUp')">
          Look for them in the game’s files
        </button>
        <button type="button" class="text-link hover:underline" :aria-expanded="details" @click="details = !details">Details</button>
      </div>
      <ul v-if="details" class="mt-1 max-h-28 overflow-y-auto font-mono text-xs/5 text-muted">
        <li v-for="m in s.missing" :key="m">{{ m }}</li>
      </ul>
    </div>

    <div v-if="s.sequences.length" class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-panel px-4 py-2 max-[359px]:gap-x-2">
      <button type="button" class="btn w-20" title="Space" @click="stage.setPlaying(!s.playing)">{{ s.playing ? 'Pause' : 'Play' }}</button>
      <button v-if="!s.loop" type="button" class="btn" @click="stage.play(s.sequence)">Replay</button>
      <span class="min-w-0 flex-1 truncate max-[359px]:hidden" :title="playing">{{ playing }}</span>
      <label class="flex h-10 items-center gap-2" title="Off: attacks and deaths stop at their end, as in the game">
        <input type="checkbox" :checked="s.loop" @change="stage.setLoop(($event.target as HTMLInputElement).checked)"> Loop
      </label>
      <div class="flex" role="group" aria-label="Speed">
        <button v-for="x in [0.5, 1, 2]" :key="x" type="button" class="btn -ml-px px-2.5"
                :class="s.speed === x ? 'z-1 border-link bg-selected' : 'text-muted'" :aria-pressed="s.speed === x"
                @click="stage.setSpeed(x)">{{ x }}×</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* After a moment, so a quick load does not flash it. */
.loading { opacity: 0; animation: appear 0s 150ms forwards; }
.loading::before { content: ""; position: absolute; inset: 0; width: 30%; background: var(--color-link); animation: slide 1s linear infinite; }
@keyframes appear { to { opacity: 1; } }
@keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(400%); } }
</style>
