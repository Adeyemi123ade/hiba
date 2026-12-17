import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { clsx } from 'clsx'
import { Card } from '@/components/ui/card'
import { useSession } from '@/features/auth/use-session'
import { ImagePickerDialog } from '@/features/images/image-components'
import { outlineBtn, useBlobUrls, useLibrary } from '@/features/images/use-library'
import {
  AUTO_IMAGES_MAX, AUTO_IMAGE_NOTE_MAX, EMPTY_AUTO_IMAGES, loadAutoImages, saveAutoImages, type AutoImageSet,
} from '@/features/images/auto-images'

/**
 * Images for automatic posts (owner, 17 Dec 2026, HPD-223). The person marks images from their
 * library and writes one line about each; I pick the one that fits each automatic post, and the
 * default goes on when none does. Saved on this device, like the library.
 */
export function AutoImageSettings() {
  const userId = useSession().session?.user.id
  const library = useLibrary(userId)
  const [set, setSet] = useState<AutoImageSet>(EMPTY_AUTO_IMAGES)
  const [picking, setPicking] = useState(false)
  const [saved, setSaved] = useState<'' | 'saved' | 'failed'>('')

  // Read once the library is known, so images deleted from it since are left out.
  useEffect(() => {
    if (!userId || !library.isSuccess) return
    setSet(loadAutoImages(userId, new Set(library.data.map((i) => i.id))))
  }, [userId, library.isSuccess, library.data])

  const marked = set.items.map((item) => ({ item, image: library.data?.find((i) => i.id === item.id) }))
    .filter((m): m is { item: typeof m.item; image: NonNullable<typeof m.image> } => Boolean(m.image))
  const urls = useBlobUrls(marked.map((m) => ({ id: m.image.id, blob: m.image.thumb })))

  function update(next: AutoImageSet) {
    setSet(next)
    if (userId) setSaved(saveAutoImages(userId, next) ? 'saved' : 'failed')
  }

  const setNote = (id: string, note: string) =>
    update({ ...set, items: set.items.map((i) => (i.id === id ? { ...i, note: note.slice(0, AUTO_IMAGE_NOTE_MAX) } : i)) })
  const remove = (id: string) =>
    update({ items: set.items.filter((i) => i.id !== id), defaultId: set.defaultId === id ? null : set.defaultId })
  const makeDefault = (id: string) => update({ ...set, defaultId: id })

  if (!userId) return null
  const room = AUTO_IMAGES_MAX - set.items.length

  return (
    <Card>
      <p className="text-sm text-[var(--color-text-secondary)]">
        When I publish automatically, I put one of these images on the post. Write a short line about each one, so I pick the one that fits. When none fits, I use your default.
      </p>

      {library.isLoading && <p className="mt-4 text-sm text-[var(--color-text-secondary)]">Loading your images...</p>}
      {library.isError && <p role="alert" className="mt-4 text-sm text-[var(--color-error)]">Your images could not be loaded on this device.</p>}
      {library.isSuccess && !library.data.length && (
        <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
          Your library on this device is empty. <Link to="/images" className="font-semibold text-[var(--color-primary-dark)] underline">Add images</Link> first.
        </p>
      )}

      {marked.length > 0 && (
        <ul className="mt-4 flex flex-col gap-4" aria-label="Images for automatic posts">
          {marked.map(({ item, image }) => {
            const isDefault = set.defaultId === item.id
            return (
              <li key={item.id} className="flex gap-3">
                <img src={urls[image.id]} alt="" className="h-20 w-20 shrink-0 rounded-[var(--radius-sm)] object-cover" />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`auto-note-${item.id}`} className="sr-only">What is in this image</label>
                  <textarea id={`auto-note-${item.id}`} rows={2} value={item.note} maxLength={AUTO_IMAGE_NOTE_MAX}
                    placeholder="What is in it? For example: me speaking at a product meetup"
                    onChange={(e) => setNote(item.id, e.target.value)}
                    className="w-full resize-none rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-text-primary)]" />
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                    <button type="button" aria-pressed={isDefault} onClick={() => makeDefault(item.id)}
                      className={clsx('rounded-full px-3 py-1 font-semibold',
                        isDefault ? 'bg-[var(--color-primary-dark)] text-white' : 'border border-[var(--color-primary)] text-[var(--color-primary-dark)]')}>
                      {isDefault ? 'Default' : 'Make default'}
                    </button>
                    <button type="button" onClick={() => remove(item.id)} className="font-semibold text-[var(--color-text-secondary)] underline">
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {library.isSuccess && library.data.length > 0 && room > 0 && (
        <button type="button" className={clsx(outlineBtn, 'mt-4')} onClick={() => setPicking(true)}>
          <Plus size={16} aria-hidden="true" /> Add from your images
        </button>
      )}
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]" aria-live="polite">
        {saved === 'saved' ? 'Saved on this device.' : ''}
      </p>
      {saved === 'failed' && <p role="alert" className="text-sm text-[var(--color-error)]">This could not be saved on this device. Please try again.</p>}

      <ImagePickerDialog userId={userId} open={picking} max={room} onClose={() => setPicking(false)}
        exclude={set.items.map((i) => i.id)}
        onPickIds={async (ids) => {
          const items = [...set.items, ...ids.map((id) => ({ id, note: '' }))]
          update({ items, defaultId: set.defaultId ?? ids[0] ?? null })
        }} />
    </Card>
  )
}
