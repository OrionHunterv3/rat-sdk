/** A zip of a few text files in one folder, without compressing them. */
export function zip(files, folder) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
    return n >>> 0;
  });
  const sum = (bytes) => ~bytes.reduce((c, b) => table[(c ^ b) & 255] ^ (c >>> 8), -1) >>> 0;
  const text = new TextEncoder(), parts = [], list = [];
  let at = 0;
  const pack = (sizes, values) => {
    const view = new DataView(new ArrayBuffer(sizes.reduce((a, b) => a + b)));
    let i = 0;
    sizes.forEach((size, n) => (size === 2 ? view.setUint16(i, values[n], true) : view.setUint32(i, values[n], true), (i += size)));
    return new Uint8Array(view.buffer);
  };
  for (const [name, body] of Object.entries(files)) {
    const path = text.encode(`${folder}/${name}`), bytes = text.encode(body);
    // Version, UTF-8 names, stored, 1 January 2026.
    const about = [20, 0x800, 0, 0, 0x5c21, sum(bytes), bytes.length, bytes.length, path.length, 0];
    const sizes = [2, 2, 2, 2, 2, 4, 4, 4, 2, 2];
    parts.push(pack([4, ...sizes], [0x04034b50, ...about]), path, bytes);
    list.push(pack([4, 2, ...sizes, 2, 2, 2, 4, 4], [0x02014b50, 20, ...about, 0, 0, 0, 0, at]), path);
    at += 30 + path.length + bytes.length;
  }
  const size = list.reduce((n, p) => n + p.length, 0), n = list.length / 2;
  return new Blob([...parts, ...list, pack([4, 2, 2, 2, 2, 4, 4, 2], [0x06054b50, 0, 0, n, n, size, at, 0])], { type: "application/zip" });
}
