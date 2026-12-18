function matchingEdge(
  before: string,
  after: string,
  limit: number,
  suffix: boolean,
) {
  const matches = (from: number, to: number) =>
    suffix
      ? before.slice(before.length - to, before.length - from) ===
        after.slice(after.length - to, after.length - from)
      : before.slice(from, to) === after.slice(from, to);
  if (matches(0, limit)) return limit;

  // Skip already matched spans when narrowing down the first difference.
  let low = 0;
  let high = limit;
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (matches(low, middle)) low = middle;
    else high = middle;
  }
  return low;
}

export function changedSpan(before: string, after: string) {
  const length = Math.min(before.length, after.length);
  const from = matchingEdge(before, after, length, false);
  const tail = matchingEdge(before, after, length - from, true);
  return {
    from,
    beforeEnd: before.length - tail,
    afterEnd: after.length - tail,
  };
}
