// What UPX writes in a program it packed: its version, then "UPX!", the format of the header, the executable format,
// the compression method (14 is LZMA) and the level. null when the file is not packed.
import { readFileSync } from 'node:fs';

export function upxHeader(file: string) {
  const bytes = readFileSync(file);
  const at = bytes.indexOf('UPX!', 0, 'latin1');
  if (at < 5) return null;
  return { version: bytes.toString('latin1', at - 5, at - 1), format: bytes[at + 5], method: bytes[at + 6], level: bytes[at + 7] };
}
