/** Pengganti expo-file-system di tes: mencatat file yang ditulis dan mengingat ukurannya. */
export const written = [];
const sizes = new Map();
export const Paths = {
  cache: { toString: () => 'cache://', list: () => [...sizes.keys()].map((uri) => ({ uri, delete: () => sizes.delete(uri) })) },
};
export class File {
  constructor(dir, name) {
    this.uri = `${dir}${name}`;
  }
  get exists() {
    return sizes.has(this.uri);
  }
  get size() {
    return sizes.get(this.uri) ?? 0;
  }
  create() {
    sizes.set(this.uri, 0);
  }
  async write(bytes) {
    sizes.set(this.uri, bytes.length);
    written.push({ uri: this.uri, size: bytes.length });
  }
}
