/** Its own thread: opens a photograph and cuts it to the size the screen can show. */
interface Ask {
  id: number
  blob: Blob
  w: number
  h: number
}
const port = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage: (m: unknown, t?: Transferable[]) => void }
port.onmessage = async (e) => {
  const { id, blob, w, h } = e.data
  try {
    const all = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    if (all.height <= h * 1.2) {
      port.postMessage({ id, img: all }, [all])
      return
    }
    const img = await createImageBitmap(all, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' })
    all.close()
    port.postMessage({ id, img }, [img])
  } catch {
    port.postMessage({ id, img: null })
  }
}
