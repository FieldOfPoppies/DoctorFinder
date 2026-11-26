export const UMKREIS_OPTIONS = [
  { value: '-SAXONY-', label: '[leer]' },
  { value: '1', label: '1 km' },
  { value: '3', label: '3 km' },
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '15', label: '15 km' },
  { value: '20', label: '20 km' },
  { value: '25', label: '25 km' },
  { value: '30', label: '30 km' },
  { value: '50', label: '50 km' },
] as const;

export type Umkreis = (typeof UMKREIS_OPTIONS)[number]['value'];
export const DEFAULT_UMKREIS: Umkreis = '-SAXONY-';

export function isUmkreis(value: string): value is Umkreis {
  return UMKREIS_OPTIONS.some((option) => option.value === value);
}

export function umkreisLabel(value: string): string {
  return UMKREIS_OPTIONS.find((option) => option.value === value)?.label ?? value;
}
