// Files picked or dropped by the visitor. They are only ever read here, in the
// page: nothing in this module makes a request.

const TEXTURES = ['.dds', '.tga', '.png'];

export interface PickedFile {
    /** Relative to what was picked, `/`-separated. */
    path: string;
    file: File;
}

const lower = (p: string) => p.replaceAll('\\', '/').toLowerCase();
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const stem = (p: string) => p.replace(/\.[^.]*$/, '');

export class LocalFiles {
    private byPath = new Map<string, PickedFile>();
    private urls = new Map<string, string>();

    /** Adds to what is there; a file picked again replaces its earlier copy. */
    add(files: PickedFile[]) {
        for (const f of files) {
            const key = lower(f.path);
            const old = this.urls.get(key);
            if (old) {
                URL.revokeObjectURL(old);
                this.urls.delete(key);
            }
            this.byPath.set(key, f);
        }
    }
    get size() { return this.byPath.size; }

    models(): string[] {
        return this.withExt('.m3');
    }
    /**
     * A model does not name its animation files. With one model, all of them
     * are taken to be its; with several, those whose name starts with its own.
     */
    animationsFor(model: string): string[] {
        const all = this.withExt('.m3a');
        if (this.models().length === 1) return all;
        const name = stem(base(lower(model)));
        return all.filter((a) => base(a).startsWith(name));
    }
    /** An object URL for the file a model means by `name`, or null. */
    urlFor(name: string): string | null {
        const key = this.find(lower(name));
        if (!key) return null;
        let url = this.urls.get(key);
        if (!url) this.urls.set(key, url = URL.createObjectURL(this.byPath.get(key)!.file));
        return url;
    }

    // A model says `assets/textures/x.dds`; the pick may start anywhere above
    // or below that, or be flat. The longest shared ending wins.
    private find(name: string): string | null {
        if (this.byPath.has(name)) return name;
        const isTexture = TEXTURES.some((e) => name.endsWith(e));
        for (const wanted of isTexture ? [name, ...TEXTURES.map((e) => stem(name) + e)] : [name]) {
            let best: string | null = null;
            let bestLength = 0;
            for (const key of this.byPath.keys()) {
                const n = sharedEnding(key, wanted);
                if (n > bestLength) { best = key; bestLength = n; }
            }
            if (best) return best;
        }
        return null;
    }
    private withExt(ext: string): string[] {
        return [...this.byPath.keys()].filter((k) => k.endsWith(ext)).sort();
    }
}

function sharedEnding(a: string, b: string): number {
    const x = a.split('/').reverse();
    const y = b.split('/').reverse();
    let n = 0;
    while (n < x.length && n < y.length && x[n] === y[n]) n++;
    return n;
}

export function fromInput(list: FileList): PickedFile[] {
    return [...list].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
}

/** Files of a drop, with folders walked. */
export async function fromDrop(data: DataTransfer): Promise<PickedFile[]> {
    // The entries must be taken before the first await: the list empties then.
    // https://developer.mozilla.org/en-US/docs/Web/API/DataTransferItem/webkitGetAsEntry
    const entries = [...data.items].map((i) => i.webkitGetAsEntry()).filter((e) => e !== null);
    const out: PickedFile[] = [];
    const walk = async (entry: FileSystemEntry): Promise<void> => {
        if (entry.isFile) {
            const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
            out.push({ path: entry.fullPath.replace(/^\//, ''), file });
            return;
        }
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        // readEntries answers in batches; an empty one is the end.
        for (;;) {
            const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
            if (!batch.length) return;
            for (const e of batch) await walk(e);
        }
    };
    for (const e of entries) await walk(e);
    return out;
}
