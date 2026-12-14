export interface OutFile { name: string; type: string; data: BlobPart }

/**
 * On a phone this opens the share sheet, for example to save to OneDrive. Otherwise the files are downloaded.
 * Returns how it went: 'cancelled' means the share sheet was closed without choosing anything.
 */
export async function saveFiles(out: OutFile[]): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const files = out.map((f) => new File([f.data], f.name, { type: f.type }))
  const phone = window.matchMedia?.('(pointer: coarse)').matches
  if (phone && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // Some phones say they can share a file and then refuse: download it instead.
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    await new Promise((r) => setTimeout(r, 300))
  }
  return 'downloaded'
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
