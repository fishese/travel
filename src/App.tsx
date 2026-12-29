import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CurrencyCalculator } from './components/CurrencyCalculator'
import { CountrySelector } from './components/CountrySelector'
import { WeatherCard, type WeatherCardHandle } from './components/WeatherCard'
import { ReminderFeed } from './components/ReminderFeed'
import { ThemeToggle } from './components/ThemeToggle'
import { TabBar } from './components/TabBar'
import { FloatingShortcut } from './components/FloatingShortcut'
import { PullToRefresh } from './components/PullToRefresh'
import { SessionBackup } from './components/SessionBackup'
import { TripPrep } from './components/TripPrep'
import { ExpenseLog } from './components/ExpenseLog'
import { TravelDayDashboard } from './components/TravelDayDashboard'
import { TripSwitcher } from './components/TripSwitcher'
import { useActiveTab } from './lib/tabs'
import { useOpenDocument } from './lib/docViewer'
import type { AddSheetTab } from './components/AddOrImportSheet'

const PlannerView = lazy(() => import('./components/PlannerView').then((m) => ({ default: m.PlannerView })))
const Cheatsheet = lazy(() => import('./components/Cheatsheet').then((m) => ({ default: m.Cheatsheet })))
const DocumentViewer = lazy(() => import('./components/DocumentViewer').then((m) => ({ default: m.DocumentViewer })))
const AddOrImportSheet = lazy(() => import('./components/AddOrImportSheet').then((m) => ({ default: m.AddOrImportSheet })))

function LoadingCard() {
  return <p className="text-sm text-[var(--color-muted)] py-6 text-center">Loading…</p>
}

function App() {
  const [activeTab, setActiveTab] = useActiveTab()
  const openDoc = useOpenDocument()
  const weatherRef = useRef<WeatherCardHandle>(null)
  const [addSheetTab, setAddSheetTab] = useState<AddSheetTab | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  function showToast(message: string) {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    // Ask the browser not to evict this app's offline data under storage pressure.
    void navigator.storage?.persist?.()
  }, [])

  async function refreshDashboard() {
    await weatherRef.current?.refresh()
  }

  function openAddSheet(tab: AddSheetTab = 'pack') {
    setAddSheetTab(tab)
  }

  return (
    <>
      <main className="min-h-screen px-3 py-3 pb-24 max-w-md mx-auto">
        <header className="flex items-center justify-between gap-2 mb-2">
          <h1 className="font-display text-lg shrink-0">Travel Toolkit</h1>
          <div className="flex items-center gap-1.5 min-w-0">
            <TripSwitcher
              onOpenImportPack={() => {
                setActiveTab('planner')
                openAddSheet('pack')
              }}
            />
            <ThemeToggle />
          </div>
        </header>

        {activeTab === 'dashboard' && (
          <PullToRefresh onRefresh={refreshDashboard}>
            <ReminderFeed />
            <TravelDayDashboard />
            <WeatherCard ref={weatherRef} />
            <CountrySelector />
            <TripPrep />
            <SessionBackup />
          </PullToRefresh>
        )}

        {activeTab === 'money' && (
          <>
            <CurrencyCalculator />
            <ExpenseLog />
          </>
        )}

        {activeTab === 'planner' && (
          <Suspense fallback={<LoadingCard />}>
            <PlannerView onOpenAdd={openAddSheet} />
          </Suspense>
        )}

        {activeTab === 'cheatsheet' && (
          <Suspense fallback={<LoadingCard />}>
            <Cheatsheet />
          </Suspense>
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-1.5rem)] rounded-xl bg-[var(--color-pine)] text-white px-3.5 py-2.5 text-xs font-medium shadow-lg text-center"
        >
          {toast}
        </div>
      )}

      {addSheetTab && (
        <Suspense fallback={null}>
          <AddOrImportSheet
            initialTab={addSheetTab}
            onClose={() => setAddSheetTab(null)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {openDoc && (
        <Suspense fallback={null}>
          <DocumentViewer />
        </Suspense>
      )}

      <FloatingShortcut />
      <TabBar />
    </>
  )
}

export default App
