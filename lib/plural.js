// Serbian plural forms: plural(1, 'osoba', 'osobe', 'osoba') → 'osoba', 3 → 'osobe', 5 → 'osoba'.
export function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
