export function readLocal<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(`myvault:${key}`)
    return stored ? (JSON.parse(stored) as T) : fallback
  } catch (error) {
    throw new Error(`Could not read local demo data (${key}).`, { cause: error })
  }
}

export function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`myvault:${key}`, JSON.stringify(value))
  } catch (error) {
    throw new Error(`Could not save local demo data (${key}).`, { cause: error })
  }
}
