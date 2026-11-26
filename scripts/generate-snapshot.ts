import { readFileSync, writeFileSync } from 'node:fs';
import { fetchDoctors } from '../server/kvs.ts';
import { mergeDoctors } from '../src/data/mergeDoctors.ts';
import type { Snapshot } from '../src/domain/types';

const OUTPUT = 'src/data/snapshot.json';
const PLZ_FILE = 'fixtures/plz-dresden.txt';

async function main(): Promise<void> {
  const allPlzs = readFileSync(PLZ_FILE, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const plzs = process.env.PLZ_ONLY ? allPlzs.filter((plz) => plz === process.env.PLZ_ONLY) : allPlzs;
  const results = [];
  for (const plz of plzs) {
    results.push(await fetchDoctors(plz));
  }
  const snapshot: Snapshot = {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: `https://frigg.kvs-sachsen.de/arztsuche/ (PLZ-Liste: ${PLZ_FILE}, Psychotherapeut, plain + PT)`,
    doctors: mergeDoctors(...results),
  };
  writeFileSync(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`Wrote ${snapshot.doctors.length} doctors for ${plzs.length} PLZs to ${OUTPUT}`);
}

void main();
