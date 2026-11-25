export function validatePlz(value: string): boolean {
  return /^\d{5}$/.test(value);
}

export function plzFromAddress(address: string): string | null {
  return address.match(/\b\d{5}\b/)?.[0] ?? null;
}
