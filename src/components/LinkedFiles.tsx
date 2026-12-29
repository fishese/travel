import { useVaultFiles, openVaultFile, type VaultCategory } from '../lib/fileVault'
import { useActiveTrip, tripMatches } from '../lib/trips'

interface Props {
  linkedId: string
  category?: VaultCategory
}

/** Documents linked to this record (metadata-only lookup — zero blob decryption). */
export function LinkedFiles({ category, linkedId }: Props) {
  const { files } = useVaultFiles(category)
  const { activeTripId } = useActiveTrip()
  const linked = files.filter(
    (f) => (f.linkedId === linkedId || f.linkedIds?.includes(linkedId)) && tripMatches(f, activeTripId),
  )

  if (linked.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {linked.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            openVaultFile(f)
          }}
          title={f.label}
          className="flex items-center gap-1 max-w-full rounded-full border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-0.5 text-xs text-[var(--color-pine)] hover:border-[var(--color-pine)]"
        >
          <span aria-hidden>{f.protected ? '🔒' : f.mimeType === 'application/pdf' ? '📄' : '📎'}</span>
          <span className="max-w-[10rem] truncate">{f.label}</span>
        </button>
      ))}
    </div>
  )
}
