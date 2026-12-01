/** Turning a chosen file into a profile photo: checked, centre-cropped to a square and scaled to 512×512 JPEG. */

const MIN_SIZE = 400
const MAX_BYTES = 5 * 1024 * 1024
const AVATAR_SIZE = 512

/** Thrown with a message for the person */
export class PhotoError extends Error {}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new PhotoError("This file could not be read as an image.")) }
    image.src = url
  })
}

/** ~50-100 KB, whatever was chosen: small enough for the server's limits and quick to show everywhere */
export async function photoFromFile(file: File): Promise<Blob> {
  if (!["image/jpeg", "image/png"].includes(file.type)) throw new PhotoError("Choose a JPG or PNG file.")
  if (file.size > MAX_BYTES) throw new PhotoError("The photo must be 5 MB or smaller.")
  const image = await loadImage(file)
  const { naturalWidth: width, naturalHeight: height } = image
  if (width < MIN_SIZE || height < MIN_SIZE) {
    throw new PhotoError(`The photo is ${width}×${height} px. Use one at least ${MIN_SIZE}×${MIN_SIZE} px.`)
  }
  const side = Math.min(width, height)
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = AVATAR_SIZE
  const context = canvas.getContext("2d")
  if (!context) throw new PhotoError("This browser couldn't prepare the photo.")
  context.fillStyle = "#ffffff" // transparent PNG areas would otherwise turn black in JPEG
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE)
  context.imageSmoothingQuality = "high"
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => (blob ? resolve(blob) : reject(new PhotoError("This browser couldn't prepare the photo."))), "image/jpeg", 0.88))
}

export const PHOTO_HINT = "JPG or PNG, at least 400×400 px"
