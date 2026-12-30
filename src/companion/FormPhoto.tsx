import { useEffect, useRef, useState } from 'react'
import { type Cut, fitting, paint } from '../ui/form-photo'
import { saveAs, toast } from '../ui/kit'

/** The forms refuse a photo straight from the phone: it is fifty times too big. Made here, it never leaves the phone. */
export function FormPhoto() {
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [cut, setCut] = useState<Cut>({ near: 1, x: 0.5, y: 0.5 })
  const [said, setSaid] = useState('')
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (img && cv.current) paint(cv.current, img, cut)
  }, [img, cut])
  useEffect(() => () => img?.close(), [img])
  const move = (c: Partial<Cut>) => {
    setCut({ ...cut, ...c })
    setSaid('')
  }
  const save = async () => {
    if (!img) return
    const c = document.createElement('canvas')
    const out = await fitting((q, scale) =>
      paint(c, img, cut, scale) ? new Promise((r) => c.toBlob(r, 'image/jpeg', q)) : Promise.resolve(null),
    )
    if (!out) return setSaid('This picture did not get to 20 to 50 KB. Take another one, in front of a plain wall.')
    saveAs(out, 'permit-photo.jpg')
    setSaid(`Saved as permit-photo.jpg, ${Math.round(out.size / 1000)} KB. Look in Downloads.`)
  }
  return (
    <section className="block form-photo">
      <h3>The photo for the forms</h3>
      <p>Arunachal takes only 20 to 50 KB. This makes one that fits, 35 by 45 mm. Light background, no cap, face to the camera.</p>
      <label className="btn wide">
        {img ? 'Another picture' : 'Pick a picture of your face'}
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              setImg(await createImageBitmap(f, { imageOrientation: 'from-image' }))
              setCut({ near: 1, x: 0.5, y: 0.5 })
              setSaid('')
            } catch {
              toast('This phone cannot open that picture. Take a new one or a screenshot of it.')
            }
          }}
        />
      </label>
      {img && (
        <>
          <canvas ref={cv} aria-label="The photo as the form gets it" role="img" />
          {(
            [
              ['Closer', 'near', 1, 4],
              ['Left or right', 'x', 0, 1],
              ['Up or down', 'y', 0, 1],
            ] as const
          ).map(([name, k, min, max]) => (
            <label key={k}>
              {name}
              <input type="range" min={min} max={max} step={0.01} value={cut[k]} onChange={(e) => move({ [k]: Number(e.target.value) })} />
            </label>
          ))}
          <button type="button" className="btn main wide" onClick={save}>
            Save it for the form
          </button>
        </>
      )}
      <p aria-live="polite">{said}</p>
    </section>
  )
}
