import { useRef, useState } from 'react'
import { saveFile, type VaultCategory } from '../lib/fileVault'
import { cleanFileLabel } from '../lib/tripPack/schema'
import { hapticConfirm } from '../lib/haptics'

interface Props {
  recordId: string
  category: VaultCategory
  tripId?: string
  compact?: boolean
  onAttached?: () => void
}

export function InlineAttachButton({ recordId, category, tripId, compact = false, onAttached }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setBusy(true)
    setError('')
    try {
      for (const file of Array.from(files)) {
        await saveFile(file, cleanFileLabel(file.name), category, {
          tripId,
          linkedIds: [recordId],
          protected: false,
        })
      }
      hapticConfirm()
      onAttached?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach file.')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,image/*"
        onChange={(e) => void handleFiles(e.target.files)}
        className="sr-only"
        tabIndex={-1}
      />
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation()
          inputRef.current?.click()
        }}
        className={
          compact
            ? 'text-xs text-[var(--color-pine)] underline disabled:opacity-50'
            : 'inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-pine)] disabled:opacity-50'
        }
      >
        <span aria-hidden>📎</span>
        <span>{busy ? 'Attaching…' : 'Attach'}</span>
      </button>
      {error && <span className="text-[11px] text-[var(--color-danger)]">{error}</span>}
    </span>
  )
}
