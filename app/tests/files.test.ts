import { beforeEach, expect, it, vi } from 'vitest';
import { LocalFiles } from '../src/files';

let n = 0;
beforeEach(() => {
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:' + ++n, revokeObjectURL: vi.fn() });
});
const pick = (...paths: string[]) => {
    const files = new LocalFiles();
    files.add(paths.map((path) => ({ path, file: {} as File })));
    return files;
};

it('finds a texture wherever the pick started, in any case', () => {
    expect(pick('X.DDS').urlFor('Assets\\Textures\\x.dds')).toMatch(/^blob:/);
    expect(pick('my/mod/Assets/Textures/x.dds').urlFor('assets/textures/x.dds')).toMatch(/^blob:/);
    expect(pick('x.tga').urlFor('assets/textures/x.dds')).toMatch(/^blob:/);
    expect(pick('y.dds').urlFor('assets/textures/x.dds')).toBeNull();
});

it('prefers the file whose folders match', () => {
    const files = pick('b/other/x.dds', 'a/assets/textures/x.dds');
    expect(files.urlFor('assets/textures/x.dds')).toBe(files.urlFor('a/assets/textures/x.dds'));
});

it('gives a lone model every animation file, and several only their own', () => {
    expect(pick('a.m3', 'z.m3a').animationsFor('a.m3')).toEqual(['z.m3a']);
    const two = pick('zealot.m3', 'marine.m3', 'zealot_anims.m3a', 'other.m3a');
    expect(two.animationsFor('zealot.m3')).toEqual(['zealot_anims.m3a']);
    expect(two.models()).toEqual(['marine.m3', 'zealot.m3']);
});

it('replaces a file that is picked again', () => {
    const files = pick('x.dds');
    const first = files.urlFor('x.dds');
    files.add([{ path: 'x.dds', file: {} as File }]);
    expect(files.urlFor('x.dds')).not.toBe(first);
    expect(files.size).toBe(1);
});
