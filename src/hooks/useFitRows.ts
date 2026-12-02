import { useEffect, useState, type RefObject } from 'react'

/**
 * Number of full rows that fit in the element's current height.
 * The element should be the scroll area that holds the table (header row included).
 * Re-measures when the window or the element resizes.
 */
export function useFitRows(
  ref: RefObject<HTMLElement | null>,
  { rowHeight, headerHeight = 41, min = 5, max = 50, fallback = 12, rowSelector = 'tbody tr, [data-card-row]', gap = 0, stretchedRows = false }: {
    rowHeight: number
    /** Rows are stretched to fill the height, so their measured height must not drive the count. */
    stretchedRows?: boolean
    headerHeight?: number
    /** Element whose height is one row (tables use the first body row). */
    rowSelector?: string
    /** Space between rows, added to the measured row height. */
    gap?: number
    min?: number
    max?: number
    fallback?: number
  },
): number {
  const [rows, setRows] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // When the rendered rows still overflow (rows taller than estimated, e.g. a two-line due date),
    // cap the count one lower until the area is resized. This removes the half-row inner scroll.
    let cap = Number.POSITIVE_INFINITY
    let lastHeight = 0
    let current = fallback
    const measure = () => {
      const style = window.getComputedStyle(el)
      const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
      const height = el.clientHeight - padding
      if (height <= 0) return
      if (Math.abs(height - lastHeight) > 1) {
        cap = Number.POSITIVE_INFINITY
        lastHeight = height
      }
      // Prefer the real rendered sizes; fall back to the given estimates before rows exist.
      // First row that is actually shown (phone cards and desktop table rows share the selector).
      const measured = stretchedRows ? 0 : [...el.querySelectorAll(rowSelector)].map((n) => n.getBoundingClientRect().height).find((h) => h > 0)
      const row = (measured || rowHeight) + gap
      const head = el.querySelector('thead')?.getBoundingClientRect().height ?? headerHeight
      let fit = Math.floor((height - head + gap - 1) / row)
      const overflowing = el.scrollHeight - el.clientHeight > 1 && el.querySelectorAll(rowSelector).length >= current
      if (overflowing && current > min) cap = Math.min(cap, current - 1)
      fit = Math.min(fit, cap)
      current = Math.max(min, Math.min(max, fit))
      setRows(current)
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(el)
    // Rows render after the first measurement; measure again once real rows exist.
    let frame = 0
    const mutation = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(measure)
        })
      : null
    mutation?.observe(el, { childList: true, subtree: true })
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      mutation?.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
    }
  }, [ref, rowHeight, headerHeight, min, max, rowSelector, gap, stretchedRows, fallback])
  return rows
}

/** Number of columns a CSS grid currently renders (reads grid-template-columns). */
export function useGridColumns(ref: RefObject<HTMLElement | null>, fallback = 1): number {
  const [columns, setColumns] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const template = window.getComputedStyle(el).gridTemplateColumns
      const count = template && template !== 'none' ? template.trim().split(/\s+/).length : fallback
      setColumns(Math.max(1, count))
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [ref, fallback])
  return columns
}
