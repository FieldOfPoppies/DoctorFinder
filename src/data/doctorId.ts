import type { DoctorRecord } from '../domain/types';

export function doctorId(record: DoctorRecord): string {
  const key = [record.name, record.address, record.phone].join('\u0000');
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
