/** Adds `value` to `list` if it is not there, or takes it out if it is (compared with `same`). */
export function toggleIn(list, value, same = (a, b) => a === b) {
  const i = list.findIndex((x) => same(x, value));
  if (i > -1) list.splice(i, 1);
  else list.push(value);
}
