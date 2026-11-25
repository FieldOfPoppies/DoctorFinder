import type { DoctorRecord } from '../domain/types';

export function mergeDoctors(...lists: DoctorRecord[][]): DoctorRecord[] {
  const byId = new Map<string, DoctorRecord>();
  for (const list of lists) {
    for (const doctor of list) {
      const previous = byId.get(doctor.id);
      if (!previous) {
        byId.set(doctor.id, doctor);
        continue;
      }
      byId.set(doctor.id, {
        ...doctor,
        sourceTimes: doctor.sourceTimes || previous.sourceTimes,
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
}
