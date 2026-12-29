'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface InlinePopoverProps {
  open: boolean
  onClose: () => void
  anchorRef: React.RefObject<HTMLElement | null>
  width?: number
  align?: 'start' | 'end'
  children: React.ReactNode
}

/**
 * Portal-rendered popover anchored to a table cell or toolbar trigger.
 * Rendering into document.body guarantees it is never clipped by overflow-x-auto
 * tables or sticky headers, and automatically flips upward near the viewport bottom.
 */
export function InlinePopover({
  open,
  onClose,
  anchorRef,
  width = 256,
  align = 'start',
  children,
}: InlinePopoverProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; ready: boolean }>({
    top: 0,
    left: 0,
    width,
    ready: false,
  })

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const panelHeight = contentRef.current?.offsetHeight ?? 280
    const margin = 8
    const gap = 6
    const resolvedWidth = Math.min(width, Math.max(240, window.innerWidth - margin * 2))

    const spaceBelow = window.innerHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    let top = rect.bottom + gap
    if (spaceBelow < panelHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - panelHeight - gap)
    } else if (top + panelHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - panelHeight - margin)
    }

    let left = align === 'end' ? rect.right - resolvedWidth : rect.left
    if (left + resolvedWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - resolvedWidth - margin)
    }
    if (left < margin) {
      left = margin
    }

    setCoords({ top, left, width: resolvedWidth, ready: true })
  }, [anchorRef, align, width])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    // Re-measure once content paints in case actual height differs from estimate.
    const raf = window.requestAnimationFrame(updatePosition)
    return () => window.cancelAnimationFrame(raf)
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (contentRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    const onViewportChange = () => updatePosition()

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, onClose, anchorRef, updatePosition])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={contentRef}
      role="dialog"
      className="popover-surface dialog-in fixed z-50 overflow-hidden"
      style={{
        top: coords.top,
        left: coords.left,
        width: coords.width,
        maxWidth: 'calc(100vw - 16px)',
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      onClick={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  )
}
