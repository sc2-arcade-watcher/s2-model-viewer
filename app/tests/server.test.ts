import { expect, it } from 'vitest';
import { assetUrlOn, readIndex } from '../src/server';

const build = { build: 'B1-r1', index: '/v1/index/B1-r1.json', stock: '/v1/stock/B1-r1/' };

it('gives one URL to every spelling of a path', () => {
    const url = '/v1/stock/B1-r1/assets/textures/recall%20logo.dds';
    expect(assetUrlOn(build, 'Assets\\Textures\\Recall Logo.dds')).toBe(url);
    expect(assetUrlOn(build, 'assets/textures/recall logo.dds')).toBe(url);
});

it('writes out the animations the index numbers', () => {
    expect(readIndex({ animations: ['a.m3a', 'b.m3a'], models: [['x.m3', [1, 0]], ['y.m3']] })).toEqual([
        { path: 'x.m3', animations: ['b.m3a', 'a.m3a'] },
        { path: 'y.m3', animations: [] },
    ]);
});
