/** Shrinks a photo to something a phone can keep 500 of. Redrawing it also drops GPS and camera data. */
export async function shrinkPhoto(file: Blob, long = 2200, quality = 0.84): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const k = Math.min(1, long / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    const pen = c.getContext('2d')
    pen?.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    // A phone short of memory gives no pen, and an empty sheet would be kept in place of his picture.
    if (!pen) return file
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality))
    return out ?? file
  } catch {
    // An unknown format is still his photo. Keep it as it is.
    return file
  }
}
