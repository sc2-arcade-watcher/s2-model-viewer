// The model list: what each path means to someone browsing, and search over it.
// No DOM and no fetching, so all of it is unit-tested.

export interface RawModel {
    path: string;
    animations: string[];
}

export interface Model extends RawModel {
    /** Path without the mount, `assets/` and `.m3`: what links carry. */
    key: string;
    /** File name as stored. Map makers know models by it, so it is never prettified. */
    name: string;
    folder: string;
    mount: string;
}

/** Models that differ only in a trailing number, shown as one row. */
export interface Group {
    id: string;
    name: string;
    folder: string;
    category: CategoryId;
    sub: string;
    war3: boolean;
    /** Death, debris and cliff pieces: hidden unless asked for. */
    noise: boolean;
    tags: string[];
    models: Model[];
    haystack: string;
}

export const CATEGORIES = [
    { id: 'units', label: 'Units', folders: ['units'] },
    { id: 'buildings', label: 'Buildings', folders: ['buildings'] },
    { id: 'doodads', label: 'Doodads', folders: ['doodads'] },
    { id: 'effects', label: 'Effects', folders: ['effects', 'abilities', 'lightning'] },
    { id: 'portraits', label: 'Portraits', folders: ['portraits'] },
    {
        id: 'story', label: 'Story mode', folders: ['storymodesets', 'storymodecharacters',
            'storymodeprops', 'storymodecameras', 'storymodescenes', 'storymodeskyboxes'],
    },
    { id: 'coop', label: 'Co-op', folders: ['coop'] },
    {
        id: 'terrain', label: 'Terrain', folders: ['cliffs', 'foliage', 'terrainobjects',
            'skyboxes', 'water', 'environment', 'hardtiles'],
    },
    { id: 'other', label: 'Other', folders: [] },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];

/** Categories whose next folder level is short enough to offer as a choice. */
const WITH_SUBS = new Set<CategoryId>(['units', 'buildings', 'portraits', 'coop']);
const MIN_SUB_SIZE = 20;

const CATEGORY_OF = new Map<string, CategoryId>(
    CATEGORIES.flatMap((c) => c.folders.map((f) => [f, c.id] as [string, CategoryId])));

const DEATH = /death|ragdoll|destroyed/;
const NOISE = /death|ragdoll|destroyed|_prtmdl_/;
const NOISE_QUERY = /death|ragdoll|destroy|cliff|prtmdl/;

export function toModel(raw: RawModel): Model {
    const at = raw.path.startsWith('assets/') ? 0 : raw.path.indexOf('/assets/') + 1;
    const key = raw.path.slice(at).replace(/^assets\//, '').replace(/\.m3$/, '');
    const slash = key.lastIndexOf('/');
    return {
        ...raw,
        key,
        name: key.slice(slash + 1),
        folder: key.slice(0, Math.max(0, slash)),
        mount: raw.path.slice(0, Math.max(0, at - 1)),
    };
}

export function groupModels(raw: RawModel[]): Group[] {
    const groups = new Map<string, Group>();
    for (const model of raw.map(toModel)) {
        const stem = model.name.replace(/_\d+$/, '');
        const id = model.folder + '/' + stem;
        let group = groups.get(id);
        if (!group) {
            const [top = '', sub = ''] = model.folder.split('/');
            const category = CATEGORY_OF.get(top) ?? 'other';
            const war3 = model.mount.startsWith('mods/war3');
            const tags: string[] = [];
            if (category === 'portraits' || stem.includes('portrait')) tags.push('Portrait');
            if (DEATH.test(stem)) tags.push('Death');
            if (/placement|warpin/.test(stem)) tags.push('Placement');
            if (war3) tags.push('Warcraft III');
            if (model.mount.startsWith('campaigns/')) tags.push('Campaign');
            group = {
                id, name: stem, folder: model.folder, category, sub, war3, tags, models: [],
                noise: top === 'cliffs' || NOISE.test(stem), haystack: '',
            };
            groups.set(id, group);
        }
        group.models.push(model);
    }
    for (const group of groups.values()) {
        // The one with standard assets first: it is what a bare link means.
        group.models.sort((a, b) => compare(a.key, b.key) || mountRank(a) - mountRank(b));
        if (group.models.length === 1) group.name = group.models[0]!.name;
        group.haystack = group.folder + '/' + group.models.map((m) => m.name).join(' ');
    }
    return [...groups.values()].sort((a, b) => compare(a.name, b.name));
}

// Names are lowercase ASCII, where this agrees with localeCompare and is far
// faster over 18,000 rows.
function compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

function mountRank(m: Model): number {
    return m.mount.endsWith('base.sc2assets') ? 0 : 1;
}

export type Game = '' | 'sc2' | 'war3';
export interface Filter {
    query: string;
    category: CategoryId | '';
    sub: string;
    game: Game;
    /** Include death, debris and cliff pieces. */
    all: boolean;
}
export const NO_FILTER: Filter = { query: '', category: '', sub: '', game: '', all: false };

/** Whether the usually hidden models show, by choice or because the query names them. */
export function showsNoise(f: Filter): boolean {
    return f.all || NOISE_QUERY.test(f.query.toLowerCase());
}

export interface Result {
    groups: Group[];
    /** Matches left out only because they are death, debris or cliff pieces. */
    hidden: number;
}

export function search(groups: Group[], f: Filter): Result {
    const tokens = f.query.toLowerCase().split(/[\s\\/]+/).filter(Boolean);
    const noise = showsNoise(f);
    const out: Group[] = [];
    let hidden = 0;
    for (const g of groups) {
        if (f.category && g.category !== f.category) continue;
        if (f.sub && g.sub !== f.sub) continue;
        if (f.game && g.war3 !== (f.game === 'war3')) continue;
        if (!tokens.every((t) => g.haystack.includes(t))) continue;
        // Terrain is mostly cliffs, so choosing it is asking for them.
        if (g.noise && !noise && f.category !== 'terrain') { hidden++; continue; }
        out.push(g);
    }
    if (tokens.length) {
        const joined = tokens.join('').replaceAll('_', '');
        const score = new Map(out.map((g) => [g, rank(g, joined)]));
        out.sort((a, b) => score.get(a)! - score.get(b)! || a.name.length - b.name.length
            || compare(a.name, b.name));
    }
    return { groups: out, hidden };
}

// Smaller is better: the name itself, then names starting with it, then the
// rest; within each, units and buildings first and Warcraft III last.
function rank(g: Group, query: string): number {
    const name = g.name.replaceAll('_', '');
    const match = name === query ? 0 : name.startsWith(query) ? 1 : 2;
    const kind = g.category === 'units' ? 0 : g.category === 'buildings' ? 1 : 2;
    return match * 100 + (g.war3 ? 10 : 0) + kind;
}

export interface Choice { id: string; label: string; count: number }

export function countModels(groups: Group[]): number {
    return groups.reduce((n, g) => n + g.models.length, 0);
}

/** The second row of choices for a category, largest first. */
export function subChoices(groups: Group[], category: CategoryId | ''): Choice[] {
    if (!category || !WITH_SUBS.has(category)) return [];
    const counts = new Map<string, number>();
    for (const g of groups)
        if (g.category === category && g.sub)
            counts.set(g.sub, (counts.get(g.sub) ?? 0) + g.models.length);
    return [...counts].filter(([, n]) => n >= MIN_SUB_SIZE).sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({ id, count, label: id.charAt(0).toUpperCase() + id.slice(1) }));
}

/** Resolve a link's key, and its mount for the few paths that exist in several. */
export function findModel(groups: Group[], key: string, mount = ''): { group: Group; model: Model } | null {
    const slash = key.lastIndexOf('/');
    const id = key.slice(0, Math.max(0, slash)) + '/' + key.slice(slash + 1).replace(/_\d+$/, '');
    const group = groups.find((g) => g.id === id);
    const same = group?.models.filter((m) => m.key === key) ?? [];
    const model = same.find((m) => m.mount === mount) ?? same[0];
    return group && model ? { group, model } : null;
}

/** The `in=` a link needs: only when a bare key would open another file. */
export function mountForLink(group: Group, model: Model): string {
    return group.models.find((m) => m.key === model.key) === model ? '' : model.mount;
}

/** The path as the editor shows it, which is what a map maker pastes. */
export function editorPath(model: Model): string {
    return ('assets/' + model.key + '.m3').replaceAll('/', '\\');
}

/** "Stand", else a name starting with it, else the first. */
export function defaultSequence(names: string[]): number {
    const lower = names.map((n) => n.toLowerCase());
    const exact = lower.indexOf('stand');
    if (exact >= 0) return exact;
    return Math.max(0, lower.findIndex((n) => n.startsWith('stand')));
}
