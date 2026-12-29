import { useEffect, useState } from 'react'
import { useLive } from '../companion/store'
import { db } from '../core/db'

export function useFileUrl(id: string | undefined): { url?: string; type?: string; name?: string; missing: boolean } {
  const row = useLive(async () => (id ? ((await db.files.get(id)) ?? null) : null), [id])
  const [url, set] = useState<string>()
  useEffect(() => {
    if (!row) return
    const u = URL.createObjectURL(row.blob)
    set(u)
    return () => URL.revokeObjectURL(u)
  }, [row])
  return { url, type: row?.type, name: row?.name, missing: row === null }
}

export function FileImg({ id, alt }: { id: string; alt: string }) {
  const f = useFileUrl(id)
  if (f.missing) return <div className="img-gone">This photo is not on this phone. A backup may have it.</div>
  return f.url ? <img src={f.url} alt={alt} /> : <div className="img-wait" />
}

/** Tickets and papers: a picture shows at full width, anything else opens. */
export function FileCard({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const f = useFileUrl(id)
  if (f.missing) return <div className="img-gone">This file is not on this phone.</div>
  return (
    <div className="file">
      {f.type?.startsWith('image/') && f.url ? (
        <a href={f.url} target="_blank" rel="noreferrer">
          <img src={f.url} alt={f.name ?? 'Attached picture'} />
        </a>
      ) : (
        <a className="btn wide" href={f.url} download={f.name} target="_blank" rel="noreferrer">
          Open {f.name}
        </a>
      )}
      {onRemove && (
        <button type="button" className="quiet" onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  )
}
