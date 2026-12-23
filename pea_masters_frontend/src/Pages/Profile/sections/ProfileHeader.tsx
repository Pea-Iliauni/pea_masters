import { useT } from "@/lib/i18n"
import { useEffect, useRef, useState } from "react"
import { Camera, Download, Eye, Lock, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { removePhoto, uploadPhoto, useIdentity, useProfile } from "@/lib/profile"
import { PhotoError, photoFromFile } from "../photo-file"

/**
 * Top of the profile: photo, name, position and where the person works. The details are set by the organization;
 * the photo is the person's own: clicking it chooses a new one, saved straight away.
 *
 * When the header scrolls out of view, a slim bar with the photo, name and preview button stays at the top of the
 * page instead. It overlays the content (it takes no room), so nothing jumps when it appears.
 */
export function ProfileHeader({ onPreview, onImport }: { onPreview: () => void; onImport: () => void }) {
  const t = useT()
  const identity = useIdentity()
  const { photo } = useProfile()
  const place = [identity.position, identity.department, identity.faculty].filter(Boolean)
  const header = useRef<HTMLElement>(null)
  const [scrolledPast, setScrolledPast] = useState(false)

  useEffect(() => {
    const element = header.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setScrolledPast(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { root: element.closest(".dashboard-content"), threshold: 0 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div className="profile-sticky" aria-hidden={!scrolledPast} inert={!scrolledPast}>
        <div className={`dashboard-card profile-sticky-bar${scrolledPast ? " shown" : ""}`}>
          <div className="profile-sticky-avatar">{photo ? <img src={photo} alt="" /> : <span aria-hidden="true">{identity.initials}</span>}</div>
          <div className="profile-sticky-text">
            <p>{identity.fullName || t("My profile")}</p>
            {place.length > 0 && <small>{place.join(" · ")}</small>}
          </div>
          <Button variant="outline" className="dashboard-button" onClick={onPreview}><Eye />{t("Preview public profile")}</Button>
        </div>
      </div>

      <section ref={header} className="dashboard-card profile-header" aria-label={t("Your details")}>
        <ProfilePhoto photo={photo} initials={identity.initials} />
        <div className="profile-header-text">
          <h1>{identity.fullName || t("My profile")}</h1>
          <p>{place.length ? place.join(" · ") : identity.organization || t("No department yet")}</p>
          <small><Mail aria-hidden="true" />{identity.email}</small>
          <small className="profile-header-note"><Lock aria-hidden="true" />{t("Name, department and position are set by your organization's Admin.")}</small>
        </div>
        <div className="profile-header-actions">
          <Button variant="outline" className="dashboard-button" onClick={onImport}><Download />{t("Import from faculty page")}</Button>
          <Button variant="outline" className="dashboard-button" onClick={onPreview}><Eye />{t("Preview public profile")}</Button>
        </div>
      </section>
    </>
  )
}

/** The photo, as a button that picks a new one; saved on the server as soon as it's chosen */
function ProfilePhoto({ photo, initials }: { photo: string | null; initials: string }) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      setMessage({ ok: true, text: done })
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof PhotoError || cause instanceof ApiError ? t(cause.message) : failed })
    } finally {
      setBusy(false)
    }
  }

  const choose = (file: File | undefined) => {
    if (file) void run(async () => uploadPhoto(await photoFromFile(file)), t("Photo saved."), t("The photo couldn't be saved. Try again."))
  }

  return (
    <div className="profile-photo">
      <button type="button" className="profile-header-avatar profile-photo-button" disabled={busy}
        aria-describedby="profile-photo-hint" onClick={() => input.current?.click()}>
        {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">{initials}</span>}
        <span className="profile-photo-overlay" aria-hidden="true"><Camera /><span>{photo ? t("Change") : t("Add")}</span></span>
        <span className="profile-photo-badge" aria-hidden="true"><Camera /></span>
        <span className="sr-only">{photo ? t("Change your photo") : t("Add a photo")}</span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png" hidden
        onChange={event => { choose(event.target.files?.[0]); event.target.value = "" }} />
      <span id="profile-photo-hint" className="sr-only">{t("JPG or PNG, at least 400×400 px. Saved as soon as you choose it.")}</span>
      {photo && (
        <button type="button" className="text-action profile-photo-remove" disabled={busy}
          onClick={() => void run(removePhoto, t("Photo removed."), t("The photo couldn't be removed. Try again."))}>
          {t("Remove photo")}
        </button>
      )}
      <p className={message && !message.ok ? "field-error profile-photo-message" : "field-hint profile-photo-message"} role="status">
        {busy ? t("Saving…") : message?.text}
      </p>
    </div>
  )
}
