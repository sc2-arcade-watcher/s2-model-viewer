// What wf_sc2_server (server/sc2_server.cpp) answers. Nothing here falls back to
// another host: a file that server lacks is missing.

import type { RawModel } from './catalog';

/** The game version being served; `index` and `stock` are URL paths. */
export interface Build { build: string; index: string; stock: string }

interface Index { animations: string[]; models: [path: string, animations?: number[]][] }

async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return r.json() as Promise<T>;
}

export const fetchBuild = () => getJson<Build>('/v1/build.json');

export async function fetchModels(build: Build): Promise<RawModel[]> {
    return readIndex(await getJson<Index>(build.index));
}

/** Every model, with the `.m3a` paths the index only numbers written out. */
export function readIndex(index: Index): RawModel[] {
    return index.models.map(([path, anims = []]) =>
        ({ path, animations: anims.map((i) => index.animations[i]!) }));
}

/** Lowercase, so one file has one cache entry whatever spelling a model uses. */
export function assetUrlOn(build: Build, path: string): string {
    return build.stock + path.replaceAll('\\', '/').toLowerCase()
        .split('/').map(encodeURIComponent).join('/');
}
