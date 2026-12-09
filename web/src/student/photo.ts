// Profile photo: center-cropped to a square, resized to 512×512 and encoded as JPEG in the browser
// (the server accepts up to 1 MB and re-encodes it anyway).

export const PHOTO_SIZE = 512
export const PHOTO_MAX_BYTES = 1024 * 1024
const QUALITIES = [0.86, 0.76, 0.64, 0.5] as const

export interface CropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/** Largest centered square of a `width × height` image. */
export function centerSquare(width: number, height: number): CropRect {
  const side = Math.min(width, height)
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), sw: side, sh: side }
}

/** Encodes with falling quality until the result fits in `maxBytes` (the last try is returned anyway). */
export async function encodeUnderLimit(
  encode: (quality: number) => Promise<Blob>,
  maxBytes = PHOTO_MAX_BYTES,
  qualities: readonly number[] = QUALITIES,
): Promise<Blob> {
  let last: Blob | undefined
  for (const q of qualities) {
    last = await encode(q)
    if (last.size <= maxBytes) return last
  }
  if (!last) throw new Error('no qualities')
  return last
}

export class PhotoDecodeError extends Error {
  constructor() {
    super('photo_invalid')
    this.name = 'PhotoDecodeError'
  }
}

interface Decoded {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      /* fall back to <img> (older Safari) */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined }
  } catch {
    throw new PhotoDecodeError()
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Any image the browser can read → 512×512 JPEG under 1 MB. Throws `PhotoDecodeError` if it cannot be read. */
export async function resizePhoto(file: Blob, size = PHOTO_SIZE): Promise<Blob> {
  const img = await decode(file)
  try {
    if (!img.width || !img.height) throw new PhotoDecodeError()
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new PhotoDecodeError()
    ctx.fillStyle = '#ffffff' // transparent PNGs get a white background in JPEG
    ctx.fillRect(0, 0, size, size)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const { sx, sy, sw, sh } = centerSquare(img.width, img.height)
    ctx.drawImage(img.source, sx, sy, sw, sh, 0, 0, size, size)
    return await encodeUnderLimit(
      (q) =>
        new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoDecodeError())), 'image/jpeg', q)
        }),
    )
  } finally {
    img.close()
  }
}
