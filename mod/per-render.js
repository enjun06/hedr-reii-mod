/**
 * `shared()` menyalin seluruh nilai tiap dipanggil (data Tagteam: 10 ms), jadi tiap key dibaca sekali per render.
 * Key di `big` dipertahankan antar-render selama `<key>.v` tidak berubah.
 */
export function perRender(source, big = []) {
  const values = new Map();
  const versions = new Map();
  return {
    start: () => {
      for (const key of [...values.keys()]) {
        const version = big.includes(key) ? source(`${key}.v`) : undefined;
        if (version === undefined || version !== versions.get(key)) values.delete(key);
      }
    },
    read: (key) => {
      if (!values.has(key)) {
        if (big.includes(key)) versions.set(key, source(`${key}.v`));
        values.set(key, source(key));
      }
      return values.get(key);
    },
  };
}

/** Hasil disimpan selama objek pertamanya sama; argumen lain harus selalu sama untuk objek itu. */
export function byObject(fn) {
  const results = new WeakMap();
  return (object, ...rest) => {
    if (!object) return fn(object, ...rest);
    if (!results.has(object)) results.set(object, fn(object, ...rest));
    return results.get(object);
  };
}
