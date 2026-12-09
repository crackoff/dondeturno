import { describe, expect, it, vi } from 'vitest'
import { centerSquare, encodeUnderLimit, PHOTO_MAX_BYTES, resizePhoto } from './photo'

describe('centerSquare', () => {
  it('crops landscape images in the middle', () => {
    expect(centerSquare(4000, 3000)).toEqual({ sx: 500, sy: 0, sw: 3000, sh: 3000 })
  })

  it('crops portrait images in the middle', () => {
    expect(centerSquare(1080, 1920)).toEqual({ sx: 0, sy: 420, sw: 1080, sh: 1080 })
  })

  it('keeps square images whole', () => {
    expect(centerSquare(512, 512)).toEqual({ sx: 0, sy: 0, sw: 512, sh: 512 })
  })
})

describe('encodeUnderLimit', () => {
  it('stops at the first quality that fits', async () => {
    const encode = vi.fn(async (q: number) => new Blob([new Uint8Array(q > 0.7 ? 2000 : 500)]))
    const blob = await encodeUnderLimit(encode, 1000, [0.9, 0.8, 0.6, 0.4])
    expect(blob.size).toBe(500)
    expect(encode.mock.calls.map((c) => c[0])).toEqual([0.9, 0.8, 0.6])
  })

  it('returns the last try when nothing fits', async () => {
    const blob = await encodeUnderLimit(async () => new Blob([new Uint8Array(10)]), 5, [0.9, 0.5])
    expect(blob.size).toBe(10)
  })

  it('uses 1 MB by default', () => {
    expect(PHOTO_MAX_BYTES).toBe(1048576)
  })
})

describe('resizePhoto', () => {
  it('draws the centered square onto a 512×512 canvas and encodes JPEG', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 2000, height: 1000, close })))
    const ctx = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '', imageSmoothingEnabled: false, imageSmoothingQuality: 'low' }
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toBlob: vi.fn((cb: (b: Blob | null) => void, type: string) => cb(new Blob([new Uint8Array(100)], { type }))),
    }
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas' ? (canvas as unknown as HTMLCanvasElement) : realCreate(tag)) as typeof document.createElement)

    const out = await resizePhoto(new Blob([new Uint8Array(5)], { type: 'image/png' }))
    expect(out.type).toBe('image/jpeg')
    expect(canvas.width).toBe(512)
    expect(canvas.height).toBe(512)
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 500, 0, 1000, 1000, 0, 0, 512, 512)
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.86)
    expect(close).toHaveBeenCalled()
  })
})
