import { expect, it } from 'vitest';
import { NO_FILTER, type Filter } from '../src/catalog';
import { browseUrl, modelUrl, parsePlace, savedFilter } from '../src/links';

const parse = (path: string) => parsePlace(new URL(path, 'https://example.test'));

it('round-trips a model link', () => {
    const link = {
        model: 'doodads/a b/x#1', mount: 'mods/liberty.sc2mod/teen.sc2assets', animation: 'Walk Left', team: 3,
    };
    expect(parse(modelUrl(link))).toMatchObject({ page: 'model', ...link });
    expect(modelUrl({ model: 'units/terran/marine/marine', mount: '', animation: '', team: 0 }))
        .toBe('/m/units/terran/marine/marine');
});

it('round-trips a list filter', () => {
    const filter: Filter = { query: 'marine & co', category: 'units', sub: 'terran', game: 'sc2', all: true };
    expect(parse(browseUrl(filter)).filter).toEqual(filter);
    expect(browseUrl(NO_FILTER)).toBe('/');
});

it('ignores values it does not know', () => {
    const p = parse('/?c=nope&g=wow&tc=999');
    expect(p.filter).toEqual(NO_FILTER);
    expect(p.team).toBe(23);
    expect(parse('/m/%zz').page).toBe('model');
    expect(parse('/local').page).toBe('local');
    expect(savedFilter(null)).toEqual(NO_FILTER);
});
