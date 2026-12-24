// Sample across the entire loaded window, keeping both ends selectable.
export function markerIndices(count: number) {
  const size = Math.min(20, count)
  return Array.from({ length: size }, (_, i) => Math.round((i * (count - 1)) / Math.max(1, size - 1)))
}

// Turns are laid out in reading order. Only read geometry for the binary
// search path, rather than forcing a layout read on every earlier message.
export function readingIndex(count: number, pastEdge: (index: number) => boolean) {
  let lo = 0
  let hi = count
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (pastEdge(mid)) hi = mid
    else lo = mid + 1
  }
  return Math.min(lo, count - 1)
}
