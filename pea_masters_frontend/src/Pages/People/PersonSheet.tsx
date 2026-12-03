import { useT } from "@/lib/i18n"
import { useState, type FormEvent } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import "@/components/forms/forms.css"
import type { Role } from "@/lib/auth"
import { ApiError } from "@/lib/api"
import { useLanguage } from "@/lib/language-context"
import { groupByFaculty, localName, peopleApi, roleHints, roleLabels, type Person, type Position, type Unit } from "@/lib/people"

const allRoles: Role[] = ["admin", "coordinator", "member"]

type Props = {
  orgId: string
  person: Person
  units: Unit[]
  positions: Position[]
  /** Admins: name, department, position and roles. Coordinators: the name of their own Researchers. */
  canManageRoles: boolean
  onClose: () => void
  onSaved: (person: Person, message: string) => void
  /** Closes the panel and opens the Structure tab */
  onAddDepartment: () => void
}

/** Side panel to change someone's name and, for Admins, their department, position and roles. People are added on
 * the Add people page (ImportPeoplePage.tsx). */
export function PersonSheet({ orgId, person, units, positions, canManageRoles, onClose, onSaved, onAddDepartment }: Props) {
  const t = useT()
  const { language } = useLanguage()
  const [name, setName] = useState(person.display_name)
  const [departmentId, setDepartmentId] = useState(person.department?.id ?? "")
  const [positionId, setPositionId] = useState(person.position?.id ?? "")
  const [roles, setRoles] = useState<Set<Role>>(new Set(person.roles))
  const [coordinatesId, setCoordinatesId] = useState(person.coordinates?.id ?? "")
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState("")
  const [saving, setSaving] = useState(false)

  const groups = groupByFaculty(units, language)
  const hasDepartments = groups.some(group => group.departments.length > 0)
  const removesRole = person.roles.some(role => !roles.has(role))
  const facultyLabel = (group: (typeof groups)[number]) => (group.faculty ? localName(group.faculty.name, language) : t("Not in a faculty"))

  function toggleRole(role: Role) {
    setRoles(current => {
      const next = new Set(current)
      if (next.has(role)) next.delete(role)
      else next.add(role)
      return next
    })
    setErrors(current => ({ ...current, roles: "", coordinates: "" }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const found: Record<string, string> = {}
    if (!name.trim()) found.name = t("Name is required.")
    if (canManageRoles && roles.size === 0) found.roles = t("Choose at least one role.")
    if (canManageRoles && roles.has("coordinator") && !coordinatesId) found.coordinates = t("Choose the department they coordinate.")
    setErrors(found)
    setFailure("")
    if (Object.keys(found).length) return

    setSaving(true)
    try {
      let saved = person
      const changes: { display_name?: string; department_id?: string | null; position_id?: string | null } = {}
      if (name.trim() !== person.display_name) changes.display_name = name.trim()
      if (canManageRoles && (departmentId || null) !== (person.department?.id ?? null)) changes.department_id = departmentId || null
      const wantedPosition = departmentId ? positionId || null : null
      if (canManageRoles && wantedPosition !== (person.position?.id ?? null)) changes.position_id = wantedPosition
      if (Object.keys(changes).length) saved = await peopleApi.update(orgId, person.id, changes)

      if (canManageRoles) {
        const roleList = allRoles.filter(role => roles.has(role))
        const wantedCoordinates = roles.has("coordinator") ? coordinatesId : null
        const rolesChanged = roleList.join() !== person.roles.join() || wantedCoordinates !== (person.coordinates?.id ?? null)
        if (rolesChanged) {
          saved = await peopleApi.setRoles(orgId, person.id, { roles: roleList, coordinates_unit_id: wantedCoordinates, reason: reason.trim() || null })
        }
      }
      onSaved(saved, t("Changes to {name} were saved.", { name: saved.display_name }))
    } catch (cause) {
      setFailure(cause instanceof ApiError ? t(cause.message) : t("Something went wrong. Please try again."))
      setSaving(false)
    }
  }

  /** Departments grouped by faculty, for a <select> */
  const departmentOptions = (disable?: (unit: Unit) => string | null) => groups.filter(group => group.departments.length > 0).map(group => (
    <optgroup key={group.faculty?.id ?? "none"} label={facultyLabel(group)}>
      {group.departments.map(unit => {
        const note = disable?.(unit) ?? null
        return <option key={unit.id} value={unit.id} disabled={note !== null}>{localName(unit.name, language)}{note ? ` (${note})` : ""}</option>
      })}
    </optgroup>
  ))

  const nameHint = name.trim() !== person.display_name
    ? t("Your correction will be kept: Google won't change it.")
    : person.name_source === "google"
      ? t("Official name from their Google account. If you change it, your version is kept.")
      : person.name_source === "manual"
        ? t("Corrected in PEA. Google won't change it.")
        : t("Will be replaced by their official Google name when they first sign in.")

  return (
    <Sheet open onOpenChange={open => { if (!open) onClose() }}>
      <SheetContent className="form-sheet" showCloseButton={false}>
        <div className="form-sheet-header">
          <div>
            <SheetTitle>{t("Edit {name}", { name: person.display_name })}</SheetTitle>
            <SheetDescription>{person.email}</SheetDescription>
          </div>
          <SheetClose render={<Button variant="outline" size="icon" className="icon-button" aria-label={t("Close")} />}><X /></SheetClose>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={submit} aria-busy={saving}>
          <div className="form-sheet-body">
            <div className="form-grid">
              {failure && <div className="form-error-summary form-field span-4" role="alert">{t(failure)}</div>}

              <div className="form-field span-4">
                <label htmlFor="person-name">{t("Full name *")}</label>
                <input id="person-name" className="form-control" type="text" autoComplete="off" value={name}
                  placeholder={t("Name Surname")} aria-invalid={errors.name ? true : undefined}
                  aria-describedby={errors.name ? "person-name-error" : "person-name-hint"}
                  onChange={event => { setName(event.target.value); setErrors(current => ({ ...current, name: "" })) }} />
                {errors.name
                  ? <p id="person-name-error" className="field-error">{errors.name}</p>
                  : <p id="person-name-hint" className="field-hint">{nameHint}</p>}
              </div>

              <div className="form-field span-4">
                <label htmlFor="person-department">{t("Department")}</label>
                {!canManageRoles ? (
                  <>
                    <p id="person-department" className="read-only-value">{person.department ? localName(person.department.name, language) : t("None")}</p>
                    <p className="field-hint">{t("Only Admins can move people to another department.")}</p>
                  </>
                ) : !hasDepartments ? (
                  <div className="empty-departments">
                    <p>{t("There are no departments yet. Add faculties and departments first, then come back to choose one.")}</p>
                    <Button type="button" variant="outline" className="dashboard-button" onClick={onAddDepartment}>{t("Go to Structure")}</Button>
                  </div>
                ) : (
                  <select id="person-department" className="form-control" value={departmentId} data-empty={departmentId ? undefined : true}
                    onChange={event => setDepartmentId(event.target.value)}>
                    <option value="">{t("No department")}</option>
                    {departmentOptions()}
                  </select>
                )}
              </div>

              {canManageRoles && (
                <div className="form-field span-4">
                  <label htmlFor="person-position">{t("Academic position")}</label>
                  <select id="person-position" className="form-control" value={departmentId ? positionId : ""} disabled={!departmentId}
                    data-empty={positionId && departmentId ? undefined : true} aria-describedby="person-position-hint"
                    onChange={event => setPositionId(event.target.value)}>
                    <option value="">{t("No position")}</option>
                    {[...positions].sort((a, b) => localName(a.name, language).localeCompare(localName(b.name, language)))
                      .map(position => <option key={position.id} value={position.id}>{localName(position.name, language)}</option>)}
                  </select>
                  <p id="person-position-hint" className="field-hint">
                    {!departmentId ? t("Choose a department first: the position is held in a department.") : positions.length === 0 ? t("Add academic positions in the Structure tab.") : t("For example Professor or Associate Professor.")}
                  </p>
                </div>
              )}

              {canManageRoles && (
                <fieldset className="form-field span-4 role-fieldset" aria-describedby={errors.roles ? "person-roles-error" : undefined}>
                  <legend>{t("Roles *")}</legend>
                  {allRoles.map(role => (
                    <label key={role} className="role-option">
                      <input type="checkbox" className="form-checkbox" checked={roles.has(role)} onChange={() => toggleRole(role)} />
                      <span><strong>{t(roleLabels[role])}</strong><small>{t(roleHints[role])}</small></span>
                    </label>
                  ))}
                  {errors.roles && <p id="person-roles-error" className="field-error">{errors.roles}</p>}
                </fieldset>
              )}

              {canManageRoles && roles.has("coordinator") && hasDepartments && (
                <div className="form-field span-4">
                  <label htmlFor="person-coordinates">{t("Coordinates department *")}</label>
                  <select id="person-coordinates" className="form-control" value={coordinatesId} data-empty={coordinatesId ? undefined : true}
                    aria-invalid={errors.coordinates ? true : undefined}
                    aria-describedby={errors.coordinates ? "person-coordinates-error" : "person-coordinates-hint"}
                    onChange={event => { setCoordinatesId(event.target.value); setErrors(current => ({ ...current, coordinates: "" })) }}>
                    <option value="">{t("Choose a department")}</option>
                    {departmentOptions(unit => unit.coordinator && unit.coordinator.id !== person.id ? t("Coordinator: {name}", { name: unit.coordinator.display_name }) : null)}
                  </select>
                  {errors.coordinates
                    ? <p id="person-coordinates-error" className="field-error">{errors.coordinates}</p>
                    : <p id="person-coordinates-hint" className="field-hint">{t("Each department has one Coordinator, who reviews its Researchers' evaluations.")}</p>}
                </div>
              )}

              {canManageRoles && removesRole && (
                <div className="form-field span-4">
                  <label htmlFor="person-reason">{t("Reason for removing a role")}</label>
                  <input id="person-reason" className="form-control" type="text" value={reason} maxLength={500}
                    placeholder={t("Optional, kept in the audit log")} onChange={event => setReason(event.target.value)} />
                </div>
              )}
            </div>
          </div>
          <div className="form-sheet-footer">
            <Button type="button" variant="outline" className="dashboard-button" onClick={onClose}>{t("Cancel")}</Button>
            <Button type="submit" className="dashboard-button" disabled={saving}>{saving ? t("Saving…") : t("Save changes")}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
