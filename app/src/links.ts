// The address bar. A model link carries no build number, so it survives game
// patches; animations go by name for the same reason.

import { CATEGORIES, NO_FILTER, type Filter } from './catalog';

export interface Place {
    page: 'browse' | 'model' | 'local';
    model: string;
    mount: string;
    animation: string;
    team: number;
    filter: Filter;
}

export function parsePlace(url: URL): Place {
    const p = url.searchParams;
    const game = p.get('g');
    const place: Place = {
        page: 'browse',
        model: '',
        mount: p.get('in') ?? '',
        animation: p.get('a') ?? '',
        team: Math.min(23, Math.max(0, Math.trunc(Number(p.get('tc'))) || 0)),
        filter: {
            query: p.get('q') ?? '',
            category: CATEGORIES.find((c) => c.id === p.get('c'))?.id ?? '',
            sub: p.get('s') ?? '',
            game: game === 'sc2' || game === 'war3' ? game : '',
            all: p.get('all') === '1',
        },
    };
    if (url.pathname === '/local') place.page = 'local';
    if (url.pathname.startsWith('/m/')) {
        place.page = 'model';
        place.model = url.pathname.slice(3);
        try {
            place.model = decodeURIComponent(place.model).toLowerCase().replace(/\.m3$/, '');
        } catch { /* a broken escape: shown as a model that does not exist */ }
    }
    return place;
}

export function modelUrl(p: Pick<Place, 'model' | 'mount' | 'animation' | 'team'>): string {
    return '/m/' + p.model.split('/').map(encodeURIComponent).join('/')
        + query({ in: p.mount, a: p.animation, tc: p.team ? String(p.team) : '' });
}

export function browseUrl(f: Filter): string {
    return '/' + query({ q: f.query, c: f.category, s: f.sub, g: f.game, all: f.all ? '1' : '' });
}

function query(values: Record<string, string>): string {
    const p = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
    return p.size ? '?' + p : '';
}

/** The filter kept beside a model page in history, so Back restores the list. */
export function savedFilter(state: unknown): Filter {
    const saved = (state as { filter?: Partial<Filter> } | null)?.filter;
    return { ...NO_FILTER, ...saved };
}
