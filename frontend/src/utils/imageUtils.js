/**
 * Comprime y redimensiona una imagen en el navegador antes de adjuntarla o subirla.
 * Si el navegador no soporta canvas o la carga falla, devuelve el archivo original sin fallar.
 */
export async function compressImageFile(file, options = {}) {
  const { maxDimension = 1280, quality = 0.78 } = options

  if (!file || typeof document === 'undefined' || typeof Image === 'undefined') {
    const previewUrl = file && typeof URL !== 'undefined' ? URL.createObjectURL(file) : ''
    return { file, previewUrl, sizeKb: file ? Math.round(file.size / 1024) : 0 }
  }

  const objectUrl = URL.createObjectURL(file)

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = reject
      image.src = objectUrl
    })

    const { width, height } = img
    if (!width || !height) {
      return { file, previewUrl: objectUrl, sizeKb: Math.round(file.size / 1024) }
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height))
    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return { file, previewUrl: objectUrl, sizeKb: Math.round(file.size / 1024) }
    }

    ctx.drawImage(img, 0, 0, targetW, targetH)

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    )

    if (!blob || blob.size >= file.size) {
      return { file, previewUrl: objectUrl, sizeKb: Math.round(file.size / 1024) }
    }

    URL.revokeObjectURL(objectUrl)
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagen'
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now()
    })

    return {
      file: compressedFile,
      previewUrl: URL.createObjectURL(compressedFile),
      sizeKb: Math.max(1, Math.round(compressedFile.size / 1024))
    }
  } catch {
    return { file, previewUrl: objectUrl, sizeKb: Math.round(file.size / 1024) }
  }
}
