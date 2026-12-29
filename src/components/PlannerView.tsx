import { useState } from 'react'
import { useSetting } from '../lib/useSetting'
import { TripTimeline } from './TripTimeline'
import { FlightsSection } from './FlightsSection'
import { HotelsSection } from './HotelsSection'
import { BookingsSection } from './BookingsSection'
import { DocumentVault } from './DocumentVault'
import { DiveCertsSection } from './DiveCertsSection'
import { VaultLockPanel } from './VaultLockPanel'
import type { AddSheetTab } from './AddOrImportSheet'

type PlannerTab = 'timeline' | 'bookings' | 'files' | 'wallet'
type BookingFilter = 'all' | 'flights' | 'hotels' | 'other'

interface Props {
  onOpenAdd: (tab?: AddSheetTab) => void
}

export function PlannerView({ onOpenAdd }: Props) {
  const [subTab, setSubTab] = useSetting<PlannerTab>('travel_planner_subtab', 'timeline')
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>('all')

  return (
    <div className="space-y-3 mt-1">
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-4 gap-0.5 rounded-xl bg-[var(--color-surface)] p-1 border border-[var(--color-border)]">
          {([
            ['timeline', 'Timeline'],
            ['bookings', 'Bookings'],
            ['files', 'Files'],
            ['wallet', 'Wallet'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={
                'rounded-lg py-1.5 text-xs font-medium transition-colors ' +
                (subTab === key
                  ? 'bg-[var(--color-pine)] text-white'
                  : 'text-[var(--color-muted)]')
              }
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onOpenAdd('pack')}
          className="rounded-xl bg-[var(--color-pine)] text-white px-3 py-2 text-xs font-semibold shrink-0"
        >
          + Add
        </button>
      </div>

      {subTab === 'timeline' && <TripTimeline onOpenAdd={() => onOpenAdd('pack')} />}

      {subTab === 'bookings' && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', 'All'],
              ['flights', 'Flights'],
              ['hotels', 'Hotels'],
              ['other', 'Trains & Activities'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBookingFilter(key)}
                className={
                  'rounded-full px-2.5 py-1 text-xs border ' +
                  (bookingFilter === key
                    ? 'bg-[var(--color-pine)] text-white border-[var(--color-pine)]'
                    : 'border-[var(--color-border)] text-[var(--color-muted)] bg-[var(--color-surface)]')
                }
              >
                {label}
              </button>
            ))}
          </div>
          {(bookingFilter === 'all' || bookingFilter === 'flights') && <FlightsSection />}
          {(bookingFilter === 'all' || bookingFilter === 'hotels') && <HotelsSection />}
          {(bookingFilter === 'all' || bookingFilter === 'other') && <BookingsSection />}
        </div>
      )}

      {subTab === 'files' && <DocumentVault />}

      {subTab === 'wallet' && (
        <div className="space-y-3">
          <VaultLockPanel />
          <DiveCertsSection />
        </div>
      )}
    </div>
  )
}
