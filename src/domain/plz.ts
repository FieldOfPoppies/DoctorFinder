export function validatePlz(value: string): boolean {
  return /^\d{5}$/.test(value);
}
