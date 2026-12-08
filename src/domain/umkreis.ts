export const DEFAULT_UMKREIS = '-SAXONY-';
export const DEFAULT_RADIUS_OPTION = { value: DEFAULT_UMKREIS, label: '[leer]' } as const;

export interface RadiusOption {
  value: string;
  label: string;
}

// Syntax only. Membership must be verified against the current KVS options.
export function isUmkreis(value: unknown): value is string {
  return typeof value === 'string' && (value === DEFAULT_UMKREIS || /^[0-9]{1,10}$/.test(value));
}

export function isRadiusOptions(value: unknown): value is RadiusOption[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  return value.every((option) => {
    if (!option || !isUmkreis(option.value) || typeof option.label !== 'string' ||
        !option.label.trim() || seen.has(option.value)) return false;
    seen.add(option.value);
    return true;
  });
}
