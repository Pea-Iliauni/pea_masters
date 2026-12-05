import { useLanguage } from "@/lib/language-context"
import { useT } from "@/lib/i18n"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { VideoPlayer } from "@/components/media/VideoPlayer"
import { ProfileEntryForm } from "../qualifications/ProfileEntryForm"
import { attachmentMeta, type Entry, type SectionDef } from "../qualifications/sections"
import { entryTitle } from "./entry-title"
import "../qualifications/QualificationsPage.css"

function EntryCard({ section, entry, onEdit, onDelete, disabled }: { section: SectionDef; entry: Entry; onEdit: () => void; onDelete: () => void; disabled: boolean }) {
  const t = useT()
  const { language } = useLanguage()
  const shown = { t, language }
  const title = entryTitle(section, entry, shown)
  const description = section.descriptionOf(entry.values, shown)
  const meta = [...section.metaOf(entry.values, shown), attachmentMeta(entry.documents.length, t)].filter(item => item !== undefined)
  return (
    <article className="entry-card">
      <div className="entry-card-heading">
        <h3>{title}</h3>
        <div className="entry-card-actions">
          <Button variant="outline" size="icon" className="icon-button" aria-label={t("Edit {title}", { title })} disabled={disabled} onClick={onEdit}><Pencil /></Button>
          <Button variant="outline" size="icon" className="icon-button danger" aria-label={t("Delete {title}", { title })} disabled={disabled} onClick={onDelete}><Trash2 /></Button>
        </div>
      </div>
      {meta.length > 0 && (
        <ul className="entry-meta">
          {meta.map(({ icon: Icon, text, href }) => (
            <li key={text}>
              <Icon aria-hidden="true" />
              {href ? <a href={href} target="_blank" rel="noopener noreferrer">{text}</a> : text}
            </li>
          ))}
        </ul>
      )}
      {description && <p className="entry-description">{description}</p>}
      {section.videoField && entry.values[section.videoField] && <VideoPlayer url={entry.values[section.videoField]} title={title} />}
    </article>
  )
}

type Props = {
  section: SectionDef
  entries: Entry[]
  /** Which entry is open in the editor: null = a new one; undefined = editor closed for this section */
  editing: string | null | undefined
  /** Another editor is open somewhere on the page */
  busy: boolean
  onAdd: () => void
  onEdit: (entryId: string) => void
  onDelete: (entryId: string) => void
  onCloseEditor: () => void
}

/** One profile section (Awards, Education, ...): its entries as cards, edited in place. */
export function QualificationSection({ section, entries, editing, busy, onAdd, onEdit, onDelete, onCloseEditor }: Props) {
  const t = useT()
  const Icon = section.icon
  const editingEntry = editing ? entries.find(entry => entry.id === editing) ?? null : null
  const headingId = `${section.id}-heading`

  return (
    <section id={section.id} className="profile-section" aria-labelledby={headingId}>
      <div className="section-heading">
        <div className="section-title">
          <span className="section-icon" aria-hidden="true"><Icon /></span>
          <div>
            <h2 id={headingId}>{t(section.label)}{entries.length > 0 && <span className="count-badge">{entries.length}</span>}</h2>
            <p>{t(section.description)}</p>
          </div>
        </div>
        <Button variant="outline" className="dashboard-button" disabled={busy} onClick={onAdd}><Plus />{t("Add {noun}", { noun: t(section.noun) })}</Button>
      </div>


      {editing !== undefined && (
        <ProfileEntryForm key={`${section.id}/${editing ?? "new"}`} section={section} entry={editingEntry} onClose={onCloseEditor} />
      )}

      {entries.length > 0 && (
        <div className="entry-list">
          {entries.map(entry => (
            <EntryCard key={entry.id} section={section} entry={entry} disabled={busy}
              onEdit={() => onEdit(entry.id)} onDelete={() => onDelete(entry.id)} />
          ))}
        </div>
      )}
    </section>
  )
}
