import { useState } from 'react'
import { hapticTick } from '../lib/haptics'

interface Props {
  value: string
  label?: string
}

export function CopyPill({ value, label = 'PNR' }: Props) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
      hapticTick()
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API may be unavailable on non-HTTPS previews; ignore gracefully.
    }
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        void handleCopy()
      }}
      title={`Copy ${value}`}
      className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px] font-medium tabular text-[var(--color-ink)] hover:border-[var(--color-pine)]"
    >
      <span className="text-[var(--color-muted)]">{label}:</span>
      <span>{copied ? 'Copied!' : value}</span>
    </button>
  )
}
