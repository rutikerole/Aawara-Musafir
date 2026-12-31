/** Steps from one word to the other: a letter more, less, other, or two that changed places. Stops counting above `max`. */
export function steps(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let two: number[] = []
  let one = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let low = i
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      let v = Math.min((one[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (one[j - 1] ?? 0) + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, (two[j - 2] ?? 0) + 1)
      row.push(v)
      if (v < low) low = v
    }
    if (low > max) return max + 1
    two = one
    one = row
  }
  return one[b.length] ?? max + 1
}
