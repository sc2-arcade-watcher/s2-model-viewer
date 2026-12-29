// The 3D view: one engine, one model at a time, and the state the controls show.
// Knows nothing of where a model comes from beyond the Source it is given.

import { reactive, shallowReactive } from 'vue';
import { defaultSequence } from './catalog';

/** What to show, and how the names it uses become URLs. */
export interface Source {
    kind: 'game' | 'local';
    /** The path the engine loads it under. */
    path: string;
    animations: string[];
    resolve(name: string): string | null;
    /** Portraits are made to be seen through their own camera. */
    portrait?: boolean;
}

export const BACKGROUNDS = [
    { label: 'Dark', color: '#0a1428' },
    { label: 'Black', color: '#000000' },
    { label: 'Grey', color: '#3a3a3a' },
    { label: 'Light', color: '#c8d0dc' },
    { label: 'Green', color: '#00b140' },
];

/** Longest a new model waits for its textures before it replaces the old one. */
const REVEAL_MS = 400;
/** The engine turns 0.02 radians per pixel of drag. */
const ORBIT_STEP_PX = 13;
/** The engine's 16 steps for a notch of a mouse wheel, which browsers report as 100 pixels. */
const WHEEL_STEPS_PER_PX = 16 / 100;

/** The engine's loop modes: a one-shot such as Death repeats, or stops at its end. */
const REPEAT_ALL = 0;
const AS_AUTHORED = 2;

export type Problem = '' | 'no-webgpu' | 'no-textures' | 'engine' | 'stopped';

// The engine is served beside the app rather than bundled: it is a WASM build
// output of the engine's packages/whiteout-js-viewer.
const ENGINE_URL = '/whiteout-js-viewer/index.js';

export interface TeamColour { name: string; css: string }

export function createStage() {
    const state = reactive({
        ready: false,
        problem: '' as Problem,
        loading: false,
        /** There is a model to see: false until the first one, and while a new one's shaders compile. */
        drawn: false,
        failed: false,
        sequences: [] as string[],
        sequence: -1,
        playing: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        loop: true,
        speed: 1,
        team: 0,
        background: BACKGROUNDS[0]!.color,
        grid: true,
        cameras: [] as string[],
        camera: -1,
        /** Textures nothing could supply, by the name the model uses. */
        missing: [] as string[],
        teamColours: [] as TeamColour[],
    });
    // The engine is plain JS with no types of its own.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type Any = any;
    const live = shallowReactive({ viewer: null as Any, instance: null as Any });
    let source: Source | null = null;
    let request = 0;
    /** Cancels the latest load's downloads. */
    let cancel = new AbortController();
    /** Loads still running, those replaced by a later one included. */
    const running = new Set<Promise<void>>();
    let compiling = false;
    let unscrolled = 0;

    async function init(canvas: HTMLCanvasElement) {
        const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
        if (!adapter) { state.problem = 'no-webgpu'; return; }
        // Without these the engine starts and then draws every texture wrong.
        // https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedFeatures
        if (!adapter.features.has('texture-compression-bc')) { state.problem = 'no-textures'; return; }
        try {
            const engine = await import(/* @vite-ignore */ ENGINE_URL);
            const viewer = new engine.WhiteoutViewer(canvas, { engineAssets: false });
            viewer.setPathSolver((name: string) => source?.resolve(name) ?? null);
            viewer.cascUrl = (name: string) => source?.resolve(name) ?? null;
            viewer.cascDirectUrl = () => null;
            // How many of a model's shaders the browser still compiles.
            viewer.onProgress = (p: Any) => { if (p.phase === 'pipelines') compiling = !p.done; };
            viewer.onStopped = () => {
                replaceLoad();
                state.ready = state.loading = false;
                state.problem = 'stopped';
            };
            await viewer.init();
            viewer.setFetchHooks({ missing });
            state.teamColours = engine.TEAM_COLORS.map((c: number[], i: number) =>
                ({ name: engine.TEAM_COLOR_NAMES[i], css: `rgb(${c.join(' ')})` }));
            live.viewer = viewer;
            releaseWhenPutAway(viewer);
            setBackground(state.background);
            setGrid(state.grid);
            state.ready = true;
        } catch (e) {
            console.error(e);
            state.problem = 'engine';
        }
    }

    /**
     * A browser keeps a page it leaves, for the Back button. With the engine
     * still alive in it, the next pages took over ten seconds to start theirs
     * (Chrome, Linux). So stop it on the way out, and start over on return.
     * https://developer.mozilla.org/en-US/docs/Web/API/PageTransitionEvent/persisted
     */
    function releaseWhenPutAway(viewer: Any) {
        addEventListener('pagehide', (e) => {
            if (e.persisted) viewer.dispose();
        });
        addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
    }

    function missing(name: string) {
        if (/\.(dds|tga|png)$/i.test(name) && !state.missing.includes(name)) state.missing.push(name);
    }

    /** Make every load under way give up at its next step. */
    function replaceLoad() {
        cancel.abort();
        cancel = new AbortController();
        return ++request;
    }

    /** Replace the model on screen. The old one stays until the new one is ready. */
    async function show(next: Source, animation = '') {
        if (!live.viewer || state.problem) return;
        const mine = replaceLoad();
        const load = replaceWith(next, animation, mine, cancel.signal);
        running.add(load);
        await load.finally(() => running.delete(load));
    }

    async function replaceWith(next: Source, animation: string, mine: number, signal: AbortSignal) {
        state.loading = true;
        state.failed = false;
        state.missing = [];
        if (source && source.kind !== next.kind) {
            // What a visitor's own model lacks must not be asked of the server,
            // so let loads of one end before names go there.
            if (source.kind === 'local') await Promise.allSettled(running);
            if (mine !== request) return;
            // The two kinds can use one texture name for different files, and the
            // engine keeps a texture while any model on screen uses its name.
            remove();
        }
        source = next;
        let instance: Any = null;
        try {
            const animations = next.animations.map((name) => ({ name, bytes: fetchBytes(next.resolve(name), signal) }));
            const model = await live.viewer.load(next.path);
            instance = model._instances[0];
            instance.hide();
            // One after the other, so that the animation list keeps the game's order.
            for (const { name, bytes } of animations) {
                const file = await bytes;
                if (mine !== request) break;
                if (!file || !instance.attachAnimationFile(name, file)) console.warn(`Animations not loaded: ${name}`);
            }
            await texturesOrTimeout(mine);
            // Something else was picked while this one was loading.
            if (mine !== request) { drop(instance); return; }
            // The engine takes any bytes for a model. One with no animation and no size has nothing to show.
            if (next.kind === 'local' && !instance.getSequences().length && !live.viewer.fitCamera(instance)) {
                throw new Error(`Not a model, or a damaged one: ${next.path}`);
            }
            instance.show();
            remove();
            live.instance = instance;
            adopt(animation, next.portrait === true);
            await firstPicture(mine);
        } catch (e) {
            if (mine === request) {
                console.error(e);
                state.failed = true;
                remove();
            }
            if (instance) drop(instance);
        } finally {
            if (mine === request) state.loading = false;
        }
    }

    async function texturesOrTimeout(mine: number) {
        const end = performance.now() + REVEAL_MS;
        while (performance.now() < end && mine === request) {
            const { wanted, loaded } = live.viewer.assetCounts();
            if (loaded >= wanted) return;
            await new Promise(requestAnimationFrame);
        }
    }

    /** The file at `url`, or null. A model without one of its animation files is still worth showing. */
    async function fetchBytes(url: string | null, signal: AbortSignal) {
        try {
            const response = url ? await fetch(url, { signal }) : null;
            return response?.ok ? new Uint8Array(await response.arrayBuffer()) : null;
        } catch { return null; }
    }

    /**
     * A model draws nothing while the browser compiles its shaders, which
     * takes seconds the first time. Wait until there is something to see.
     */
    async function firstPicture(mine: number) {
        // The engine asked for its next frame before this does, so it draws,
        // and asks for the shaders, first.
        await new Promise(requestAnimationFrame);
        while (compiling && mine === request) {
            state.drawn = false;
            await new Promise(requestAnimationFrame);
        }
        if (mine === request) state.drawn = true;
    }

    function adopt(animation: string, portrait: boolean) {
        const it = live.instance;
        state.sequences = it.getSequences();
        it.setTeamColor(state.team);
        it.setSequenceLoopMode(state.loop ? REPEAT_ALL : AS_AUTHORED);
        const named = state.sequences.indexOf(animation);
        state.sequence = state.sequences.length ? (named >= 0 ? named : defaultSequence(state.sequences)) : -1;
        if (state.sequence >= 0) it.setSequence(state.sequence);
        applySpeed();
        state.cameras = it.getCameraPresets().map((c: Any) => (typeof c === 'string' ? c : c.name));
        setCamera(portrait && state.cameras.length ? 0 : -1);
    }

    /** Destroy an instance, and forget what it lacked. What the others lack is asked for again. */
    function drop(instance: Any) {
        instance?.detach();
        state.missing = [];
        live.viewer.forgetRemovedAssets();
    }

    function remove() {
        drop(live.instance);
        live.instance = null;
        state.sequences = [];
        state.sequence = -1;
        state.cameras = [];
    }

    /** Leave the stage empty, dropping any load under way. */
    function clear() {
        replaceLoad();
        state.loading = state.failed = false;
        state.missing = [];
        if (live.viewer && !state.problem) remove();
    }

    function applySpeed() {
        if (live.instance) live.instance.timeScale = state.playing ? state.speed : 0;
    }
    function play(index: number) {
        if (!live.instance || !state.sequences[index]) return;
        if (index === state.sequence) live.instance.restartSequence();
        else live.instance.setSequence(index);
        state.sequence = index;
        frame(true);
        state.playing = true;
        applySpeed();
    }
    function setPlaying(on: boolean) { state.playing = on; applySpeed(); }
    function setSpeed(speed: number) { state.speed = speed; applySpeed(); }
    function setLoop(on: boolean) {
        state.loop = on;
        live.instance?.setSequenceLoopMode(on ? REPEAT_ALL : AS_AUTHORED);
        // Turned back on after the animation stopped at its end.
        if (on) live.instance?.restartSequence();
    }
    function setTeam(id: number) { state.team = id; live.instance?.setTeamColor(id); }
    function setBackground(color: string) {
        state.background = color;
        const n = Number.parseInt(color.slice(1), 16);
        live.viewer?.setBackground(n >> 16, (n >> 8) & 255, n & 255);
    }
    function setGrid(on: boolean) { state.grid = on; live.viewer?.setShowGrid(on); }
    /** One of the model's own cameras, or -1 for the free one, fitted to it. */
    function setCamera(index: number) {
        state.camera = index;
        if (!live.instance) return;
        live.instance.activateCameraPreset(index);
        if (index < 0) frame();
    }
    /** Fit the model, with room for what it is playing. `follow` spares a view the visitor has changed. */
    function frame(follow = false) {
        const rest = state.sequences.length ? defaultSequence(state.sequences) : -1;
        live.viewer.fitCamera(live.instance, { rest, sequence: state.sequence, follow });
    }
    function fit() { setCamera(-1); }
    function zoom(steps: number) { live.viewer?.zoomBy(steps * 60); }
    /** Zoom as a wheel turned by this many pixels does, keeping what is less than a step for the next call. */
    function scroll(pixels: number) {
        unscrolled -= pixels * WHEEL_STEPS_PER_PX;
        const steps = Math.trunc(unscrolled);
        unscrolled -= steps;
        if (steps) live.viewer?.zoomBy(steps);
    }
    function orbit(x: number, y: number) { live.viewer?.rotateBy(x * ORBIT_STEP_PX, y * ORBIT_STEP_PX); }
    /** Ask again for everything still missing, after more files were added. */
    function retry() { state.missing = []; live.viewer?.retryUnloadedAssets(); }

    return {
        state, init, show, clear, play, setPlaying, setSpeed, setLoop, setTeam, setBackground, setGrid,
        setCamera, fit, zoom, scroll, orbit, retry,
    };
}
export type Stage = ReturnType<typeof createStage>;
