import { describe, expect, it } from 'vitest';
import {
    countModels, defaultSequence, editorPath, findModel, groupModels, mountForLink, NO_FILTER, search, subChoices,
} from '../src/catalog';

const L = 'mods/liberty.sc2mod/base.sc2assets/assets/';
const raw = [
    L + 'units/terran/marine/marine.m3',
    L + 'units/terran/marine/marine_death.m3',
    L + 'units/terran/marine_covertops/marine_covertops.m3',
    L + 'storymodecharacters/terran/sm_marine02/sm_marine02.m3',
    L + 'buildings/terran/commandcenter/commandcenter.m3',
    L + 'doodads/rock/rock_02.m3',
    L + 'doodads/rock/rock_00.m3',
    L + 'cliffs/cliffmade0/cliffmade0_cccd_00.m3',
    'mods/war3.sc2mod/base.sc2assets/assets/units/human/war3_marine/marine.m3',
    'mods/liberty.sc2mod/teen.sc2assets/assets/units/zerg/bane/bane.m3',
    L + 'units/zerg/bane/bane.m3',
].map((path) => ({ path, animations: [] }));
const groups = groupModels(raw);
const ids = (q: Partial<typeof NO_FILTER>) => search(groups, { ...NO_FILTER, ...q }).groups.map((g) => g.id);

describe('grouping', () => {
    it('joins numbered variants into one row, in order', () => {
        const rock = groups.find((g) => g.id === 'doodads/rock/rock')!;
        expect(rock.models.map((m) => m.name)).toEqual(['rock_00', 'rock_02']);
        expect(countModels(groups)).toBe(raw.length);
    });
    it('leaves a number that is part of the name', () => {
        expect(groups.some((g) => g.name === 'sm_marine02')).toBe(true);
    });
});

describe('search', () => {
    it('puts the exact unit first, then longer names, then story mode', () => {
        expect(ids({ query: 'marine' })).toEqual([
            'units/terran/marine/marine',
            'units/human/war3_marine/marine',
            'units/terran/marine_covertops/marine_covertops',
            'storymodecharacters/terran/sm_marine02/sm_marine02',
        ]);
    });
    it('matches words that the file name runs together', () => {
        expect(ids({ query: 'Command  center' })).toEqual(['buildings/terran/commandcenter/commandcenter']);
    });
    it('hides death and cliff pieces, and says how many', () => {
        const r = search(groups, NO_FILTER);
        expect(r.hidden).toBe(2);
        expect(r.groups.every((g) => !g.noise)).toBe(true);
    });
    it('shows them when the query or the category asks for them', () => {
        expect(ids({ query: 'marine death' })).toEqual(['units/terran/marine/marine_death']);
        expect(ids({ category: 'terrain' })).toHaveLength(1);
        expect(ids({ all: true })).toHaveLength(groups.length);
    });
    it('filters by game', () => {
        expect(ids({ game: 'war3' })).toEqual(['units/human/war3_marine/marine']);
    });
});

describe('links', () => {
    it('finds a model, and the right one of two with the same path', () => {
        const bare = findModel(groups, 'units/zerg/bane/bane')!;
        expect(bare.model.mount).toBe('mods/liberty.sc2mod/base.sc2assets');
        expect(mountForLink(bare.group, bare.model)).toBe('');
        const teen = findModel(groups, 'units/zerg/bane/bane', 'mods/liberty.sc2mod/teen.sc2assets')!;
        expect(mountForLink(teen.group, teen.model)).toBe('mods/liberty.sc2mod/teen.sc2assets');
        expect(findModel(groups, 'doodads/rock/rock_02')!.model.name).toBe('rock_02');
        expect(findModel(groups, 'doodads/rock/rock_09')).toBeNull();
        expect(findModel(groups, '')).toBeNull();
    });
    it('gives the path the editor uses', () => {
        expect(editorPath(groups.find((g) => g.name === 'commandcenter')!.models[0]!))
            .toBe('assets\\buildings\\terran\\commandcenter\\commandcenter.m3');
    });
});

it('offers sub-categories only where they help', () => {
    const many = groupModels(Array.from({ length: 25 }, (_, i) =>
        ({ path: `${L}units/zerg/u${i}/u${i}.m3`, animations: [] })));
    expect(subChoices(many, 'units')).toEqual([{ id: 'zerg', label: 'Zerg', count: 25 }]);
    expect(subChoices(groups, 'units')).toEqual([]);
    expect(subChoices(many, 'doodads')).toEqual([]);
});

it('starts on Stand', () => {
    expect(defaultSequence(['Walk', 'Stand 01', 'Stand'])).toBe(2);
    expect(defaultSequence(['Walk', 'Stand 01'])).toBe(1);
    expect(defaultSequence(['Walk'])).toBe(0);
});
