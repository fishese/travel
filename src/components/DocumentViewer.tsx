import { useEffect, useRef, useState } from 'react'
import { fileObjectUrl, getFile, type VaultFile } from '../lib/fileVault'
import { closeDocument, updateOpenDocumentPosition, useOpenDocument } from '../lib/docViewer'
import { VaultLockedError, useVaultLock } from '../lib/vaultCrypto'
import { VaultLockPanel } from './VaultLockPanel'

interface PdfPageProxy {
  getViewport: (params: { scale: number }) => { width: number; height: number }
  render: (params: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
    promise: Promise<void>
    cancel?: () => void
  }
}

interface PdfDocProxy {
  numPages: number
  getPage: (pageNumber: number) => Promise<PdfPageProxy>
}

interface PdfjsRuntime {
  GlobalWorkerOptions: { workerSrc: string }
  getDocument: (src: { data: Uint8Array; useSystemFonts?: boolean }) => {
    promise: Promise<PdfDocProxy>
    destroy: () => Promise<void>
  }
}

function isPdfFile(file: VaultFile): boolean {
  return file.mimeType === 'application/pdf' || file.label.toLowerCase().endsWith('.pdf')
}

function isHtmlFile(file: VaultFile): boolean {
  return (
    file.category === 'itinerary' ||
    file.mimeType.includes('html') ||
    /\.html?$/i.test(file.label)
  )
}

function isImageFile(file: VaultFile): boolean {
  return file.mimeType.startsWith('image/')
}

function isTextFile(file: VaultFile): boolean {
  return (
    file.mimeType.startsWith('text/') ||
    file.mimeType === 'application/json' ||
    /\.(txt|json|md|csv)$/i.test(file.label)
  )
}

function extensionForMime(mimeType: string): string {
  if (mimeType === 'application/pdf') return '.pdf'
  if (mimeType.includes('html')) return '.html'
  if (mimeType === 'image/png') return '.png'
  if (mimeType === 'image/jpeg') return '.jpg'
  if (mimeType === 'image/webp') return '.webp'
  if (mimeType === 'application/json') return '.json'
  if (mimeType === 'text/plain') return '.txt'
  return ''
}

function shareFilename(file: VaultFile): string {
  const clean = file.label.replace(/[\\/:*?"<>|]/g, '_').trim() || 'document'
  if (/\.[a-z0-9]{2,5}$/i.test(clean)) return clean
  return clean + extensionForMime(file.mimeType)
}

async function shareOrDownload(file: VaultFile) {
  const name = shareFilename(file)
  const shareable = new File([file.blob], name, { type: file.mimeType })
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean
    share?: (data: { files?: File[]; title?: string }) => Promise<void>
  }
  if (nav.share && nav.canShare?.({ files: [shareable] })) {
    try {
      await nav.share({ files: [shareable], title: file.label })
      return
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      // Fall through to download
    }
  }
  const url = URL.createObjectURL(file.blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function PdfCanvasView({
  file,
  zoom,
  resumeTick,
  initialScrollTop,
}: {
  file: VaultFile
  zoom: number
  resumeTick: number
  initialScrollTop?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const [pdfDoc, setPdfDoc] = useState<PdfDocProxy | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const restoredScrollRef = useRef(false)
  const initialScrollTopRef = useRef(initialScrollTop)

  // Effect 1: Load PDF document (destroys task cleanly on unmount/file/resume change)
  useEffect(() => {
    let cancelled = false
    let task: { promise: Promise<PdfDocProxy>; destroy: () => Promise<void> } | null = null
    setPdfDoc(null)
    setNumPages(0)
    setLoading(true)
    setError(null)

    async function load() {
      try {
        const [pdfjsMod, workerMod] = await Promise.all([
          import('pdfjs-dist/legacy/build/pdf.mjs'),
          import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
        ])
        const pdfjs = pdfjsMod as unknown as PdfjsRuntime
        pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default as string

        const bytes = new Uint8Array(await file.blob.arrayBuffer())
        if (cancelled) return
        task = pdfjs.getDocument({ data: bytes, useSystemFonts: true })
        const doc = await task.promise
        if (cancelled) return
        setNumPages(doc.numPages)
        setPdfDoc(doc)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load this PDF.')
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [file, resumeTick])

  // Effect 2: Render pages strictly after React commits all <canvas> elements
  useEffect(() => {
    if (!pdfDoc || numPages === 0) return
    let cancelled = false
    const renderTasks: Array<{ cancel?: () => void }> = []

    async function renderPages() {
      setLoading(true)
      setError(null)
      try {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
        const containerWidth = Math.max(260, (containerRef.current?.clientWidth ?? window.innerWidth) - 16)

        for (let pageNum = 1; pageNum <= pdfDoc!.numPages; pageNum++) {
          if (cancelled) return
          const page = await pdfDoc!.getPage(pageNum)
          const canvas = canvasRefs.current[pageNum - 1]
          if (!canvas) continue
          const unscaled = page.getViewport({ scale: 1 })
          const fitScale = containerWidth / unscaled.width
          const cssScale = fitScale * zoom
          const viewport = page.getViewport({ scale: cssScale * dpr })
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = `${Math.floor(unscaled.width * cssScale)}px`
          canvas.style.height = `${Math.floor(unscaled.height * cssScale)}px`
          const ctx = canvas.getContext('2d')
          if (!ctx) continue
          const rt = page.render({ canvasContext: ctx, viewport })
          renderTasks.push(rt)
          await rt.promise
        }

        if (!cancelled && !restoredScrollRef.current && initialScrollTopRef.current && containerRef.current) {
          containerRef.current.scrollTop = initialScrollTopRef.current
          restoredScrollRef.current = true
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not render this PDF.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void renderPages()
    return () => {
      cancelled = true
      for (const rt of renderTasks) rt.cancel?.()
    }
  }, [pdfDoc, numPages, zoom, resumeTick])

  function handleScroll() {
    const el = containerRef.current
    if (!el) return
    const scrollTop = el.scrollTop
    let active = 1
    for (let i = 0; i < canvasRefs.current.length; i++) {
      const c = canvasRefs.current[i]
      if (!c) continue
      if (c.offsetTop - 80 <= scrollTop) active = i + 1
    }
    setCurrentPage(active)
    updateOpenDocumentPosition({ page: active, scrollTop })
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="relative flex-1 overflow-auto bg-[var(--color-border)]/40 p-2"
    >
      {loading && (
        <div className="sticky top-2 z-10 flex justify-center pointer-events-none">
          <span className="rounded-full bg-[var(--color-ink)]/80 text-white text-xs px-3 py-1">
            Rendering PDF…
          </span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[var(--color-amber)] bg-[var(--color-surface)] p-4 m-2 space-y-2 text-center">
          <p className="text-sm font-semibold">Couldn’t preview this PDF</p>
          <p className="text-xs text-[var(--color-muted)]">{error}</p>
          <button
            type="button"
            onClick={() => void shareOrDownload(file)}
            className="rounded-lg bg-[var(--color-pine)] text-white px-4 py-2 text-sm"
          >
            Open / Save file
          </button>
        </div>
      )}
      <div className="flex flex-col items-center gap-3 min-w-fit mx-auto pb-8">
        {Array.from({ length: numPages }, (_, idx) => (
          <canvas
            key={`${resumeTick}-${idx}`}
            ref={(el) => {
              canvasRefs.current[idx] = el
            }}
            className="bg-white shadow-md rounded-sm block"
          />
        ))}
      </div>
      {numPages > 1 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-[var(--color-ink)]/80 text-white text-xs px-3 py-1 tabular pointer-events-none">
          Page {currentPage} / {numPages}
        </div>
      )}
    </div>
  )
}

function ImageBlobView({ file, zoom, resumeTick }: { file: VaultFile; zoom: number; resumeTick: number }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const objectUrl = fileObjectUrl(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, resumeTick])

  if (!url) return null
  return (
    <div className="flex-1 overflow-auto bg-neutral-950 flex items-center justify-center p-2">
      <img
        src={url}
        alt={file.label}
        style={
          zoom === 1
            ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }
            : { width: `${Math.round(zoom * 100)}%`, maxWidth: 'none', height: 'auto' }
        }
        className="block rounded-sm"
      />
    </div>
  )
}

function HtmlBlobView({ file, resumeTick }: { file: VaultFile; resumeTick: number }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const objectUrl = fileObjectUrl(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, resumeTick])

  if (!url) return null
  // Full trust iframe intentionally preserved so personally-authored itinerary
  // HTML files with in-page #anchor links and sticky navs work properly.
  return <iframe key={resumeTick} src={url} title={file.label} className="flex-1 w-full border-0 bg-white" />
}

function TextBlobView({ file }: { file: VaultFile }) {
  const [text, setText] = useState<string>('Loading…')

  useEffect(() => {
    let cancelled = false
    void file.blob.text().then((content) => {
      if (!cancelled) setText(content.slice(0, 120_000))
    })
    return () => {
      cancelled = true
    }
  }, [file])

  return (
    <div className="flex-1 overflow-auto p-3 bg-[var(--color-surface)]">
      <pre className="text-xs whitespace-pre-wrap break-words font-mono">{text}</pre>
    </div>
  )
}

export function DocumentViewer() {
  const openDoc = useOpenDocument()
  const vault = useVaultLock()
  const [file, setFile] = useState<VaultFile | null>(null)
  const [loading, setLoading] = useState(true)
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [resumeTick, setResumeTick] = useState(0)

  // Re-hydrate from IndexedDB whenever returning from background so mobile OS
  // tab/canvas/blob eviction never leaves a dead blank screen.
  useEffect(() => {
    if (!openDoc) return
    function onVisibility() {
      if (document.visibilityState === 'visible') {
        setResumeTick((t) => t + 1)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [openDoc])

  useEffect(() => {
    if (!openDoc) return
    if (vault.status === 'loading') return
    let cancelled = false
    setLoading(true)
    setError(null)
    setLocked(false)

    getFile(openDoc.fileId)
      .then((loaded) => {
        if (cancelled) return
        if (!loaded) {
          // File no longer exists — return cleanly to the underlying screen.
          closeDocument()
          return
        }
        setFile(loaded)
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof VaultLockedError) {
          setLocked(true)
          setFile(null)
        } else {
          setError(err instanceof Error ? err.message : 'Could not open this file.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [openDoc, vault.status, resumeTick])

  useEffect(() => {
    setZoom(1)
  }, [openDoc?.fileId])

  if (!openDoc) return null

  const showZoom = file && (isPdfFile(file) || isImageFile(file))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={file?.label ?? 'Document viewer'}
      className="fixed inset-0 z-50 bg-[var(--color-paper)] flex flex-col"
    >
      <header className="flex items-center gap-2 px-2 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] shrink-0">
        <button
          type="button"
          onClick={closeDocument}
          aria-label="Back"
          className="rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-xs font-medium shrink-0"
        >
          ← Back
        </button>
        <span className="text-sm font-semibold truncate flex-1 min-w-0">
          {file?.label ?? (locked ? 'Locked document' : 'Loading…')}
        </span>
        {showZoom && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
              aria-label="Zoom out"
              className="w-7 h-7 rounded-lg border border-[var(--color-border)] text-sm flex items-center justify-center"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => (z === 1 ? 1.75 : 1))}
              aria-label="Toggle zoom"
              className="px-1.5 h-7 rounded-lg text-xs tabular text-[var(--color-muted)]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
              aria-label="Zoom in"
              className="w-7 h-7 rounded-lg border border-[var(--color-border)] text-sm flex items-center justify-center"
            >
              +
            </button>
          </div>
        )}
        {file && (
          <button
            type="button"
            onClick={() => void shareOrDownload(file)}
            aria-label="Share or download file"
            className="rounded-lg bg-[var(--color-pine)] text-white px-2.5 py-1.5 text-xs font-medium shrink-0"
          >
            Share
          </button>
        )}
      </header>

      {locked ? (
        <div className="flex-1 p-4 flex flex-col justify-center max-w-md mx-auto w-full space-y-3">
          <VaultLockPanel />
          <button
            type="button"
            onClick={closeDocument}
            className="w-full rounded-lg border border-[var(--color-border)] py-2 text-sm"
          >
            Return to app
          </button>
        </div>
      ) : error ? (
        <div className="flex-1 p-4 flex flex-col items-center justify-center text-center space-y-3">
          <p className="text-sm font-semibold">Couldn’t open document</p>
          <p className="text-xs text-[var(--color-muted)]">{error}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setResumeTick((t) => t + 1)}
              className="rounded-lg bg-[var(--color-pine)] text-white px-4 py-2 text-sm"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={closeDocument}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
            >
              Back
            </button>
          </div>
        </div>
      ) : loading && !file ? (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-sm text-[var(--color-muted)]">Loading document…</p>
        </div>
      ) : file ? (
        isPdfFile(file) ? (
          <PdfCanvasView file={file} zoom={zoom} resumeTick={resumeTick} initialScrollTop={openDoc.scrollTop} />
        ) : isImageFile(file) ? (
          <ImageBlobView file={file} zoom={zoom} resumeTick={resumeTick} />
        ) : isHtmlFile(file) ? (
          <HtmlBlobView file={file} resumeTick={resumeTick} />
        ) : isTextFile(file) ? (
          <TextBlobView file={file} />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <span className="text-4xl" aria-hidden>📄</span>
            <p className="text-sm font-semibold">{file.label}</p>
            <p className="text-xs text-[var(--color-muted)]">
              {(file.size / 1024).toFixed(1)} KB · {file.mimeType}
            </p>
            <button
              type="button"
              onClick={() => void shareOrDownload(file)}
              className="rounded-lg bg-[var(--color-pine)] text-white px-4 py-2 text-sm"
            >
              Open / Save file
            </button>
          </div>
        )
      ) : null}
    </div>
  )
}
