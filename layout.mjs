// Compile only the short-name, ordinary-file subset written by PGlite 0.5.8.
// The table describes structure. It deliberately contains no values or timestamps.
export function compileLayout(bytes) {
  const fail = () => { throw new Error('Unsupported PGlite data directory'); };
  if (!Buffer.isBuffer(bytes) || bytes.length % 512 || bytes.length > 64 * 1024 ** 2) fail();
  const result = [];
  let at = 0;
  while (at + 512 <= bytes.length && bytes[at] !== 0) {
    const header = bytes.subarray(at, at + 512);
    const field = (start, width) => {
      const area = header.subarray(start, start + width);
      const end = area.indexOf(0);
      if (end < 0 || area.subarray(end).some(n => n !== 0)) fail();
      return area.toString('latin1', 0, end);
    };
    const number = (start, width) => {
      const digits = field(start, width);
      if (!/^[0-7]+$/.test(digits)) fail();
      return Number.parseInt(digits, 8);
    };
    const name = field(0, 100);
    const size = number(124, 12);
    const type = header[156];
    const checksum = header.reduce((sum, b, i) => sum + (i >= 148 && i < 156 ? 32 : b), 0);
    if (header[155] !== 32 || checksum !== number(148, 7) || field(257, 6) !== 'ustar' || field(345, 131) !== '' ||
        !/^\/[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(name) ||
        (type !== 48 && type !== 53) || (type === 53 && size !== 0)) fail();
    result.push([name, at + 512, type === 53 ? -1 : size]);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  if (bytes.length !== at + 1024 || bytes.subarray(at).some(b => b !== 0)) fail();
  return JSON.stringify(result) + '\n';
}
