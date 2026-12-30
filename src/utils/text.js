/** Romanian count: 1 test, 5 teste, 31 de teste. */
export function count(n, one, many) {
  if (n === 1) return `1 ${one}`;
  const rest = n % 100;
  return `${n} ${n !== 0 && (rest === 0 || rest >= 20) ? "de " : ""}${many}`;
}
