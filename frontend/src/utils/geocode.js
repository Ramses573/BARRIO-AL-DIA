/**
 * Infers the Costa Rica canton name from coordinates.
 */
export const inferCantonFromCoords = (latVal, lngVal) => {
  const latNum = Number(latVal)
  const lngNum = Number(lngVal)
  if (lngNum > -83.85 && latNum > 9.8) return 'Turrialba'
  if (latNum < 9.75 && lngNum < -83.95) return 'Tarrazú'
  return 'Cartago'
}

/**
 * Resolves a human-readable street/neighborhood name + coordinates using Nominatim.
 * Always falls back cleanly to "Punto en <Cantón> (lat, lng)".
 */
export const reverseGeocodeLocation = async (latVal, lngVal, timeoutMs = 2200) => {
  const latNum = Number(latVal)
  const lngNum = Number(lngVal)
  const canton = inferCantonFromCoords(latNum, lngNum)
  const coordsText = `(${latNum.toFixed(4)}, ${lngNum.toFixed(4)})`
  const fallback = `Punto en ${canton} ${coordsText}`

  if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return fallback

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latNum}&lon=${lngNum}&zoom=18&accept-language=es`,
      { signal: controller.signal }
    )
    clearTimeout(timer)

    if (res.ok) {
      const data = await res.json()
      const addr = data?.address || {}
      const poiName = data?.name || addr.amenity || addr.shop || addr.building || addr.office || addr.tourism || addr.leisure || addr.healthcare || addr.public_building
      const street = addr.road || addr.pedestrian || addr.suburb || addr.neighbourhood || addr.hamlet
      const locality = addr.city || addr.town || addr.village || canton
      const parts = [poiName, street, locality].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx)
      if (parts.length > 0) {
        return `${parts.join(', ')} ${coordsText}`
      }
    }
  } catch {
    // Fallback al cantón con coordenadas
  }

  return fallback
}
