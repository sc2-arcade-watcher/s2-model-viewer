<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue';
import AnimationList from './components/AnimationList.vue';
import LookPanel from './components/LookPanel.vue';
import ModelBrowser from './components/ModelBrowser.vue';
import ModelList from './components/ModelList.vue';
import StagePanel from './components/StagePanel.vue';
import {
    defaultSequence, editorPath, findModel, groupModels, mountForLink, NO_FILTER, type Filter, type Group, type Model,
} from './catalog';
import { fromDrop, fromInput, LocalFiles, type PickedFile } from './files';
import { browseUrl, modelUrl, parsePlace, savedFilter, type Place } from './links';
import { assetUrlOn, fetchBuild, fetchModels } from './server';
import { createStage } from './stage';

/** What the front page shows, so the view is never empty. */
const WELCOME = 'units/terran/marine/marine';
/** Local files load under this, apart from every game path. */
const LOCAL = 'local/';

const stage = createStage();
const s = stage.state;

// ---- the game's models ----------------------------------------------------

const groups = shallowRef<Group[]>([]);
const listState = ref<'loading' | 'ready' | 'failed'>('loading');
let assetUrl: (path: string) => string = () => '';
let shownBuild = '';

async function loadList() {
    listState.value = 'loading';
    try {
        const build = await fetchBuild();
        groups.value = groupModels(await fetchModels(build));
        const first = !shownBuild;
        shownBuild = build.build;
        assetUrl = (path) => assetUrlOn(build, path);
        listState.value = 'ready';
        go(parsePlace(new URL(location.href)), history.state);
        // A first visit starts among the units rather than in 22,000 models.
        if (first && location.pathname === '/' && !location.search) filter.value = { ...NO_FILTER, category: 'units' };
    } catch (e) {
        console.error(e);
        listState.value = 'failed';
    }
}

/** A game patch moves every address, so a page opened before it finds nothing: read the list again. */
async function checkBuild() {
    if (list.value !== 'game' || listState.value !== 'ready') return;
    const now = await fetchBuild().catch(() => null);
    if (now && now.build !== shownBuild && listState.value === 'ready') await loadList();
}
watch(() => s.failed || s.missing.length > 0, (lacking) => { if (lacking) void checkBuild(); });

// ---- where we are ---------------------------------------------------------

const page = ref<Place['page']>('browse');
const filter = ref<Filter>({ ...NO_FILTER });
const current = shallowRef<{ group: Group; model: Model } | null>(null);
const notice = ref('');
const tab = ref<'models' | 'animations' | 'view'>('models');
const list = ref<'game' | 'local'>('game');

/** Show what an address names: on arrival, and on Back and Forward. */
function go(place: Place, state: unknown) {
    page.value = place.page;
    notice.value = '';
    if (place.team) stage.setTeam(place.team);
    if (place.page === 'local') {
        list.value = 'local';
        if (localModel.value) showLocal(localModel.value);
        else {
            current.value = null;
            stage.clear();
            notice.value = 'Open your files again to keep viewing. Browsers do not keep access to them.';
        }
        return;
    }
    list.value = 'game';
    if (place.page === 'browse') {
        filter.value = place.filter;
        const welcome = findModel(groups.value, WELCOME);
        if (welcome && welcome.model !== current.value?.model) showGame(welcome);
        return;
    }
    filter.value = savedFilter(state);
    const found = findModel(groups.value, place.model, place.mount);
    if (found) { showGame(found, place.animation); return; }
    current.value = null;
    stage.clear();
    notice.value = 'This model is not in the current game version.';
    filter.value = { ...NO_FILTER, query: place.model.slice(place.model.lastIndexOf('/') + 1) };
}

function address(): string {
    if (page.value === 'local') return '/local';
    if (page.value === 'browse' || !current.value) return browseUrl(filter.value);
    return linkTo(current.value);
}
function linkTo({ group, model }: { group: Group; model: Model }): string {
    const name = s.sequences[s.sequence] ?? '';
    return modelUrl({
        model: model.key,
        mount: mountForLink(group, model),
        animation: s.sequence === defaultSequence(s.sequences) ? '' : name,
        team: s.team,
    });
}
function record(how: 'push' | 'replace') {
    const state = { filter: { ...toRaw(filter.value) } };
    if (how === 'push') history.pushState(state, '', address());
    else history.replaceState(state, '', address());
}
function onPop(e: PopStateEvent) {
    if (listState.value === 'ready') go(parsePlace(new URL(location.href)), e.state);
}

function setFilter(next: Filter) {
    filter.value = next;
    // A link to a missing model is answered by its search; typing moves on.
    if (page.value === 'model' && !current.value) page.value = 'browse';
    if (page.value !== 'local') record('replace');
}

// ---- showing a model ------------------------------------------------------

let wantedAnimation = '';
function showGame(it: { group: Group; model: Model }, animation = '') {
    current.value = it;
    wantedAnimation = animation;
    notice.value = '';
    void stage.show({
        kind: 'game',
        path: it.model.path,
        animations: it.model.animations,
        resolve: assetUrl,
        portrait: it.group.category === 'portraits',
    }, animation).then(announce);
}
function pick(group: Group, byKey: boolean) {
    const again = group.models.includes(current.value?.model as Model);
    if (again && page.value === 'model') return;
    page.value = 'model';
    // Holding an arrow key is one visit, not one per row it passes.
    const model = again ? current.value!.model : group.models[0]!;
    current.value = { group, model };
    s.sequences = [];
    s.sequence = -1;
    record(byKey ? 'replace' : 'push');
    showGame({ group, model });
}
function setVariant(by: number) {
    const it = current.value;
    if (!it || it.group.models.length < 2) return;
    const n = it.group.models.length;
    const model = it.group.models[(it.group.models.indexOf(it.model) + by + n) % n]!;
    const animation = s.sequences[s.sequence] ?? '';
    if (list.value === 'local') { openLocal({ group: it.group, model }); return; }
    page.value = 'model';
    current.value = { group: it.group, model };
    record('replace');
    showGame(current.value, animation);
}
function play(index: number) {
    stage.play(index);
    if (list.value === 'local') return;
    page.value = 'model';
    record('replace');
}
function step(by: number) {
    const n = s.sequences.length;
    if (n) play((s.sequence + by + n) % n);
}
function setTeam(id: number) {
    stage.setTeam(id);
    if (list.value === 'local' || !current.value) return;
    page.value = 'model';
    record('replace');
}
function again() {
    if (list.value === 'local') { if (localModel.value) showLocal(localModel.value); }
    else if (current.value) showGame(current.value, wantedAnimation);
}

// The view can become ready after the list has already chosen a model.
watch(() => s.ready, (ready) => { if (ready && current.value) again(); });

// ---- the visitor's own files ----------------------------------------------

const files = new LocalFiles();
const localGroups = shallowRef<Group[]>([]);
const localModel = shallowRef<{ group: Group; model: Model } | null>(null);
const lookUp = ref(false);
const dragging = ref(false);
const picker = ref<HTMLInputElement>();
const folderPicker = ref<HTMLInputElement>();
const menu = ref<HTMLDetailsElement>();
const localCount = computed(() => localGroups.value.reduce((n, g) => n + g.models.length, 0));

function showLocal(it: { group: Group; model: Model }) {
    current.value = it;
    notice.value = '';
    // Files added since may answer names that already failed: start clean.
    stage.clear();
    void stage.show({
        kind: 'local',
        path: LOCAL + it.model.path,
        animations: it.model.animations.map((a) => LOCAL + a),
        resolve: (name) => {
            const own = name.toLowerCase().startsWith(LOCAL);
            return files.urlFor(own ? name.slice(LOCAL.length) : name)
                ?? (lookUp.value && !own ? assetUrl(name) : null);
        },
    }).then(announce);
}
function openLocal(it: { group: Group; model: Model }) {
    localModel.value = it;
    list.value = 'local';
    if (page.value !== 'local') { page.value = 'local'; record('push'); }
    showLocal(it);
}
function addFiles(picked: PickedFile[]) {
    menu.value?.removeAttribute('open');
    if (!picked.length) return;
    files.add(picked);
    // Kept for the model they belong to, which may come next.
    if (!files.models().length) { say('No .m3 model in these files.'); return; }
    localGroups.value = groupModels(files.models().map((path) => ({ path, animations: files.animationsFor(path) })));
    // What was just picked is what they want to see, unless it only adds to the model on screen.
    const shown = localModel.value?.model.path;
    const chosen = picked.map((p) => p.path.toLowerCase()).filter((p) => p.endsWith('.m3'));
    const wanted = shown && (!chosen.length || chosen.includes(shown)) ? shown : chosen[0];
    const all = localGroups.value.flatMap((group) => group.models.map((model) => ({ group, model })));
    const it = all.find((x) => x.model.path === wanted) ?? all[0];
    if (it) openLocal(it);
}
function onPick(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files) addFiles(fromInput(input.files));
    input.value = ''; // so that picking the same file again is a change
}
function setLookUp() {
    lookUp.value = true;
    if (localModel.value) showLocal(localModel.value);
}
function showList(which: 'game' | 'local') {
    list.value = which;
    if (which === 'game' && page.value === 'local') {
        page.value = 'browse';
        current.value = null;
        record('push');
        go(parsePlace(new URL(location.href)), history.state);
    } else if (which === 'local' && localModel.value) openLocal(localModel.value);
}
let depth = 0;
function hasFiles(e: DragEvent) { return e.dataTransfer?.types.includes('Files') ?? false; }
function onDragEnter(e: DragEvent) { if (hasFiles(e)) { depth++; dragging.value = true; } }
function onDragLeave(e: DragEvent) { if (hasFiles(e) && --depth <= 0) { depth = 0; dragging.value = false; } }
function onDragOver(e: DragEvent) { if (hasFiles(e)) e.preventDefault(); }
async function onDrop(e: DragEvent) {
    depth = 0;
    dragging.value = false;
    if (!hasFiles(e) || !e.dataTransfer) return;
    e.preventDefault();
    addFiles(await fromDrop(e.dataTransfer));
}

// ---- words to the visitor -------------------------------------------------

const message = ref('');
const spoken = ref('');
let messageTimer = 0;
function say(text: string) {
    message.value = text;
    clearTimeout(messageTimer);
    messageTimer = window.setTimeout(() => { message.value = ''; }, 3000);
}
function announce() {
    if (s.loading || !current.value || !s.ready) return;
    const n = s.sequences.length;
    spoken.value = s.failed ? 'This model could not be shown.'
        : `Loaded ${current.value.model.name}, ${n} ${n === 1 ? 'animation' : 'animations'}`;
}
async function copy(text: string, what: string) {
    try {
        await navigator.clipboard.writeText(text);
        say(`${what} copied`);
    } catch {
        say('Copying was blocked by the browser.');
    }
}
function copyLink() { if (current.value) void copy(location.origin + linkTo(current.value), 'Link'); }

const name = computed(() => current.value?.model.name ?? '');
const path = computed(() => {
    if (!current.value) return '';
    return list.value === 'local' ? current.value.model.path.split('/').pop()! : editorPath(current.value.model);
});
const noAnimations = computed(() => {
    if (!current.value || s.loading || !s.ready) return '';
    return list.value === 'local' ? 'No animations found. Add the .m3a files to see more.' : 'This model has no animations.';
});
watch(name, (n) => { document.title = n ? `${n} - SC2 models` : 'SC2 models'; });

// ---- keyboard -------------------------------------------------------------

const browser = ref<InstanceType<typeof ModelBrowser>>();
const panel = ref<InstanceType<typeof StagePanel>>();
const about = ref<HTMLDialogElement>();
function onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || about.value?.open) return;
    const on = e.target as HTMLElement;
    if (on.closest('select, textarea, input:not([type=checkbox])')) return;
    // On a button, link or checkbox, Space is that control's own.
    if (e.key === ' ' && on.closest('button, a, summary, input')) return;
    const act: Record<string, () => void> = {
        '/': () => { showSearch(); },
        ' ': () => stage.setPlaying(!s.playing),
        '[': () => step(-1),
        ']': () => step(1),
        ',': () => setVariant(-1),
        '.': () => setVariant(1),
        f: () => stage.fit(),
        g: () => stage.setGrid(!s.grid),
        '?': () => about.value?.showModal(),
    };
    const run = act[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!run) return;
    e.preventDefault();
    // Held down, a key would start a load, or change the address, dozens of times a second.
    if (!e.repeat) run();
}
function showSearch() {
    tab.value = 'models';
    if (list.value === 'local') showList('game');
    requestAnimationFrame(() => browser.value?.focus());
}
const KEYS = [
    ['/', 'Search'], ['↑ ↓', 'Move through the list'], ['Enter', 'From the list to the 3D view'],
    ['Space', 'Play or pause'], ['[ ]', 'Previous or next animation'], [', .', 'Previous or next variant'],
    ['Arrows', 'Rotate, when the 3D view is focused'], ['+ −', 'Zoom, when the 3D view is focused'],
    ['F', 'Fit the model in view'], ['G', 'Grid'],
];

const on = [
    ['popstate', onPop], ['keydown', onKey], ['dragenter', onDragEnter], ['dragleave', onDragLeave],
    ['dragover', onDragOver], ['drop', onDrop],
] as [string, EventListener][];
onMounted(() => {
    for (const [type, fn] of on) addEventListener(type, fn);
    void loadList();
});
onBeforeUnmount(() => { for (const [type, fn] of on) removeEventListener(type, fn); });
</script>

<template>
  <div class="flex h-dvh flex-col">
    <header class="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-4">
      <a href="/" class="mr-auto text-base font-medium">SC2 models</a>
      <details ref="menu" class="relative">
        <summary class="btn h-9 list-none">Open files</summary>
        <div class="absolute right-0 z-20 mt-1 flex w-56 flex-col border border-line bg-panel">
          <button type="button" class="h-10 px-4 text-left hover:bg-selected" @click="picker?.click()">Files…</button>
          <button type="button" class="h-10 px-4 text-left hover:bg-selected" @click="folderPicker?.click()">Folder…</button>
          <p class="border-t border-line px-4 py-2 text-[13px] text-muted">.m3, .m3a and .dds. Files stay on your device.</p>
        </div>
      </details>
      <button type="button" class="btn h-9" @click="about?.showModal()">About</button>
      <input ref="picker" type="file" multiple hidden accept=".m3,.m3a,.dds,.tga,.png" @change="onPick">
      <input ref="folderPicker" type="file" webkitdirectory hidden @change="onPick">
    </header>

    <main class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[45dvh_auto_minmax(0,1fr)] low:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] low:grid-rows-[auto_minmax(0,1fr)] wide:grid-cols-[360px_minmax(0,1fr)_280px] wide:grid-rows-1">
      <StagePanel ref="panel" class="low:row-span-2 wide:col-start-2 wide:row-start-1" :stage="stage" :name="name" :path="path"
                  :local="list === 'local'" :notice="notice" :can-look-up="list === 'local' && !lookUp"
                  :variant="current ? current.group.models.indexOf(current.model) : 0"
                  :variants="current?.group.models.length ?? 0" @copy="copy" @copy-link="copyLink" @variant="setVariant"
                  @retry="again" @add-files="picker?.click()" @open-files="picker?.click()" @look-up="setLookUp" />

      <div class="flex border-y border-line bg-panel low:border-t-0 low:border-l wide:hidden" role="group" aria-label="Panel">
        <button v-for="t in (['models', 'animations', 'view'] as const)" :key="t" type="button"
                class="h-11 flex-1 border-b-2 capitalize" :class="tab === t ? 'border-link' : 'border-transparent text-muted'"
                :aria-pressed="tab === t" @click="tab = t">{{ t }}</button>
      </div>

      <aside class="flex min-h-0 flex-col border-line bg-panel low:border-l wide:col-start-1 wide:row-start-1 wide:border-r"
             :class="tab === 'models' ? '' : 'narrow:hidden'" aria-label="Models">
        <div v-if="localCount || list === 'local'" class="flex border-b border-line" role="group" aria-label="List">
          <button v-for="t in (['game', 'local'] as const)" :key="t" type="button" class="h-10 flex-1 border-b-2"
                  :class="list === t ? 'border-link' : 'border-transparent text-muted'" :aria-pressed="list === t"
                  @click="showList(t)">{{ t === 'game' ? 'Game models' : `Your files${localCount ? ` (${localCount})` : ''}` }}</button>
        </div>
        <template v-if="list === 'local'">
          <div class="flex items-center gap-3 border-b border-line p-3 text-[13px] text-muted">
            <span class="flex-1">Files stay on your device.</span>
            <button type="button" class="btn h-9" @click="picker?.click()">Add files</button>
          </div>
          <ModelList v-if="localGroups.length" :groups="localGroups" :selected="current?.group.id ?? ''" label="Your files"
                     @select="(g) => openLocal({ group: g, model: g.models[0]! })" @leave="panel?.focus()" />
          <p v-else class="p-4">No files open.</p>
        </template>
        <div v-else-if="listState === 'loading'" class="space-y-3 p-4" role="status">
          <p class="text-muted">Loading model list…</p>
          <div v-for="i in 8" :key="i" class="h-9 animate-pulse bg-selected motion-reduce:animate-none" />
        </div>
        <div v-else-if="listState === 'failed'" class="space-y-3 p-4" role="alert">
          <p>The model list could not be loaded.</p>
          <button type="button" class="btn" @click="loadList">Try again</button>
        </div>
        <ModelBrowser v-else ref="browser" :groups="groups" :filter="filter" :selected="current?.group.id ?? ''"
                      @filter="setFilter" @select="pick" @leave="panel?.focus()" />
      </aside>

      <aside class="flex min-h-0 flex-col border-line bg-panel low:border-l wide:col-start-3 wide:row-start-1 wide:border-l"
             :class="tab === 'models' ? 'narrow:hidden' : ''" aria-label="Animations and appearance">
        <AnimationList :class="tab === 'animations' ? '' : 'narrow:hidden'" :names="s.sequences" :current="s.sequence"
                       :empty="noAnimations" @play="play" @copy="copy" />
        <LookPanel :class="tab === 'view' ? '' : 'narrow:hidden'" :stage="stage" @team="setTeam" />
      </aside>
    </main>

    <div class="sr-only" role="status">{{ spoken }}</div>
    <div class="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center" role="status">
      <p v-if="message" class="border border-line bg-selected px-4 py-2">{{ message }}</p>
    </div>
    <div v-if="dragging" class="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-4 border-link bg-page/80 text-lg">
      Drop .m3, .m3a and .dds files
    </div>

    <dialog ref="about" class="m-auto w-full max-w-md border border-line bg-panel p-5 text-ink backdrop:bg-page/80"
            aria-labelledby="about-title">
      <h2 id="about-title" class="mb-2 text-lg font-medium">About</h2>
      <p>Browse StarCraft II’s models, or open your own. Files you open stay on your device.</p>
      <p class="mt-2 text-[13px] text-muted">StarCraft II is a trademark of Blizzard Entertainment, Inc. This site is not affiliated with or endorsed by Blizzard.</p>
      <h3 class="title mt-4 mb-1">Keyboard shortcuts</h3>
      <dl class="grid grid-cols-[6rem_1fr] gap-y-1">
        <template v-for="[k, what] in KEYS" :key="k"><dt><kbd class="font-mono">{{ k }}</kbd></dt><dd>{{ what }}</dd></template>
      </dl>
      <form method="dialog" class="mt-4 text-right"><button class="btn">Close</button></form>
    </dialog>
  </div>
</template>
