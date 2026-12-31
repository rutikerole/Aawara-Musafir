/** What can be read on this ink: paper on a dark one, the state's own black on a light one. */
export function onInk(hot: string, key: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => (Number.parseInt(hot.slice(i, i + 2), 16) / 255) ** 2.2)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? key : '#fff6df'
}
