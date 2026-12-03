import { msg, type T } from "@/lib/i18n"
import { shortDate } from "@/lib/i18n/dates"
import type { Language } from "@/lib/language-context"
import { Award, Briefcase, BriefcaseBusiness, Building2, Calendar, FileText, Globe, GraduationCap, Hash, Languages, List, MapPin, MonitorPlay, Paperclip, Star, UserRound, Users, Video, type LucideIcon } from "lucide-react"
import type { FieldDef } from "@/components/forms/field-types"
import { COUNTRIES } from "./countries"
import { LANGUAGES, LEVELS, levelLabel } from "./languages"

/**
 * Configuration for every "Professional & qualifications" sub-section.
 * One generic list page and one generic form page render all of them,
 * so adding a field or a section only means editing this file.
 */

export type EntryValues = Record<string, string>
/** An uploaded supporting document; url opens it (the owner, their Admins and Coordinator) */
export type EntryDocument = { id: string; name: string; size: number; type: string; url?: string }

/** One entry of a profile section. The profile is the person's own: saved entries are on it, with no review. */
export type Entry = {
  id: string
  values: EntryValues
  documents: EntryDocument[]
}

export type { FieldDef }

export type FieldGroup = { title: string; fields: FieldDef[] }

/** The language an entry is shown in */
export type Shown = { t: T; language: Language }

export type MetaItem = { icon: LucideIcon; text: string; href?: string }

export type SectionDef = {
  id: string
  label: string
  /** Shorter label for the breadcrumb, e.g. "Patents" */
  shortLabel: string
  icon: LucideIcon
  /** Shown under the list heading */
  description: string
  /** Shown under the form page title */
  formDescription: string
  /** Lower-case singular noun: msg("Add award"), "New award" */
  noun: string
  groups: FieldGroup[]
  /** Field a draft needs so it can be found again in the list */
  titleField: string
  /** Pairs of date fields where the second can't be before the first */
  dateOrder?: [string, string][]
  /** Wording on the upload box, e.g. "Upload certificate" */
  documentLabel: string
  titleOf: (values: EntryValues, shown: Shown) => string
  metaOf: (values: EntryValues, shown: Shown) => MetaItem[]
  descriptionOf: (values: EntryValues, shown: Shown) => string | undefined
  /** Field holding a video link: the entry shows a player (Video lectures) */
  videoField?: string
}

/* ---------- formatting helpers ---------- */

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "2021-03-12" → "12 Mar 2021" */
export function formatDate(value: string | undefined, language: Language) {
  if (!value) return ""
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return value
  return language === "KA" ? shortDate(new Date(year, month - 1, day), language)
    : new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

export function formatPeriod(start: string | undefined, end: string | undefined, { t, language }: Shown) {
  if (!start && !end) return ""
  return `${formatDate(start, language) || "?"} - ${end ? formatDate(end, language) : t("present")}`
}

/** "https://gnsf.ge/x" → "gnsf.ge/x" */
export const displayUrl = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "")

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const allFields = (section: SectionDef) => section.groups.flatMap(group => group.fields)

const meta = (items: (MetaItem | false | undefined)[]) => items.filter((item): item is MetaItem => !!item && !!item.text)
const urlMeta = (url: string | undefined): MetaItem | undefined => url ? { icon: Globe, text: displayUrl(url), href: url } : undefined
const dateMeta = (value: string | undefined, s: Shown): MetaItem => ({ icon: Calendar, text: formatDate(value, s.language) })
const periodMeta = (v: EntryValues, s: Shown): MetaItem => ({ icon: Calendar, text: formatPeriod(v.start, v.end, s) })
const placeMeta = (s: Shown, place: string | undefined, country: string | undefined): MetaItem => ({ icon: MapPin, text: [place, country && s.t(country)].filter(Boolean).join(", ") })

/* ---------- shared fields ---------- */

const country = (label: string = msg("Country"), required = false): FieldDef => ({ name: "country", label, type: "select", required, span: 2, options: COUNTRIES })
const startDate: FieldDef = { name: "start", label: msg("Start date"), type: "date", required: true, span: 1 }
const endDate: FieldDef = { name: "end", label: msg("End date"), type: "date", span: 1, hint: msg("Leave empty if ongoing.") }
/** Most forms end with a link to more information */
const reviewFields: FieldDef[] = [
  { name: "url", label: msg("URL"), type: "url", span: 2, placeholder: "https://" },
]


/* ---------- sections ---------- */

export const sections: SectionDef[] = [
  {
    id: "awards",
    label: msg("Awards"),
    shortLabel: "Awards",
    icon: Award,
    description: msg("Honours, prizes and distinctions. You can add several entries."),
    formDescription: msg("Honours, prizes and distinctions"),
    noun: msg("award"),
    titleField: "title",
    documentLabel: msg("Upload award certificate"),
    groups: [
      { title: msg("Award details"), fields: [
        { name: "title", label: msg("Award title"), type: "text", required: true },
        { name: "body", label: msg("Award body"), type: "text", required: true, span: 2 },
        country(),
      ] },
      { title: msg("Dates"), fields: [{ name: "date", label: msg("Award date"), type: "date", required: true, span: 1 }] },
      { title: msg("Description"), fields: [
        { name: "reason", label: msg("Reason"), type: "textarea", hint: msg("Briefly describe why the award was granted.") },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.title,
    metaOf: (v, s) => meta([dateMeta(v.date, s), { icon: Building2, text: v.body }, urlMeta(v.url)]),
    descriptionOf: v => v.reason,
  },
  {
    id: "memberships",
    label: msg("Memberships"),
    shortLabel: "Memberships",
    icon: Users,
    description: msg("Professional associations, academies and societies you belong to."),
    formDescription: msg("Associations, academies and professional societies"),
    noun: msg("membership"),
    titleField: "organisation",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload membership confirmation"),
    groups: [
      { title: msg("Membership details"), fields: [
        { name: "organisation", label: msg("Organisation"), type: "text", required: true },
        { name: "role", label: msg("Membership type / role"), type: "text", required: true, span: 2, placeholder: msg("e.g. Full member, Board member") },
        country(),
      ] },
      { title: msg("Dates"), fields: [startDate, endDate] },
      { title: msg("Additional information"), fields: reviewFields },
    ],
    titleOf: v => v.organisation,
    metaOf: (v, s) => meta([{ icon: UserRound, text: v.role }, periodMeta(v, s), urlMeta(v.url)]),
    descriptionOf: () => undefined,
  },
  {
    id: "patents",
    label: msg("Patents & licensing"),
    shortLabel: "Patents",
    icon: FileText,
    description: msg("Patents, utility models and licences for your inventions or results."),
    formDescription: msg("Patents and licensing agreements"),
    noun: msg("patent"),
    titleField: "title",
    dateOrder: [["submissionDate", "grantDate"], ["grantDate", "expiryDate"], ["submissionDate", "expiryDate"]],
    documentLabel: msg("Upload certificate"),
    groups: [
      { title: msg("Patent details"), fields: [
        { name: "kind", label: msg("Type"), type: "select", required: true, span: 2, options: [msg("Patent"), msg("Patent application"), msg("Utility model"), msg("Licence agreement")] },
        country(msg("Granting country"), true),
        { name: "title", label: msg("Patent title"), type: "text", required: true },
        { name: "inventors", label: msg("Inventor(s)"), type: "text", required: true, span: 2 },
        { name: "number", label: msg("Patent number"), type: "text", span: 2 },
      ] },
      { title: msg("Dates"), fields: [
        { name: "submissionDate", label: msg("Submission date"), type: "date", span: 1 },
        { name: "grantDate", label: msg("Grant date"), type: "date", span: 1 },
        { name: "agreementDate", label: msg("Agreement date"), type: "date", span: 1 },
        { name: "expiryDate", label: msg("Expiry date"), type: "date", span: 1 },
      ] },
      { title: msg("License & description"), fields: [
        { name: "licence", label: msg("License"), type: "text" },
        { name: "abstract", label: msg("Abstract"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.title,
    metaOf: (v, s) => meta([{ icon: FileText, text: s.t(v.kind) }, { icon: Hash, text: v.number }, v.grantDate ? dateMeta(v.grantDate, s) : dateMeta(v.submissionDate, s), placeMeta(s, undefined, v.country), urlMeta(v.url)]),
    descriptionOf: v => v.abstract,
  },
  {
    id: "committees",
    label: msg("Committees"),
    shortLabel: "Committees",
    icon: List,
    description: msg("Scientific, editorial, evaluation or university committees you serve on."),
    formDescription: msg("Scientific, editorial, evaluation and university committees"),
    noun: msg("committee"),
    titleField: "name",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload appointment letter"),
    groups: [
      { title: msg("Committee details"), fields: [
        { name: "name", label: msg("Committee"), type: "text", required: true },
        { name: "role", label: msg("Role"), type: "text", required: true, span: 2, placeholder: msg("e.g. Chair, Member, Secretary") },
        { name: "organisation", label: msg("Organisation"), type: "text", required: true, span: 2 },
        { name: "level", label: msg("Level"), type: "select", span: 2, options: [msg("University"), msg("National"), msg("International")] },
        country(),
      ] },
      { title: msg("Dates"), fields: [startDate, endDate] },
      { title: msg("Responsibilities"), fields: [
        { name: "description", label: msg("Responsibilities"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.name,
    metaOf: (v, s) => meta([{ icon: UserRound, text: v.role }, { icon: Building2, text: v.organisation }, periodMeta(v, s)]),
    descriptionOf: v => v.description,
  },
  {
    id: "employment",
    label: msg("Employment"),
    shortLabel: "Employment",
    icon: BriefcaseBusiness,
    description: msg("Academic and non-academic positions you have held."),
    formDescription: msg("Academic and non-academic positions"),
    noun: msg("position"),
    titleField: "position",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload employment confirmation"),
    groups: [
      { title: msg("Position details"), fields: [
        { name: "position", label: msg("Position"), type: "text", required: true },
        { name: "employer", label: msg("Employer"), type: "text", required: true, span: 2 },
        { name: "employmentType", label: msg("Employment type"), type: "select", span: 2, options: [msg("Full-time"), msg("Part-time"), msg("Visiting"), msg("Fixed-term contract")] },
        { name: "city", label: msg("City"), type: "text", span: 2 },
        country(),
      ] },
      { title: msg("Dates"), fields: [startDate, endDate] },
      { title: msg("Description"), fields: [
        { name: "description", label: msg("Main responsibilities"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.position,
    metaOf: (v, s) => meta([{ icon: Building2, text: v.employer }, placeMeta(s, v.city, v.country), periodMeta(v, s)]),
    descriptionOf: v => v.description,
  },
  {
    id: "education",
    label: msg("Education"),
    shortLabel: "Education",
    icon: GraduationCap,
    description: msg("Degrees and postdoctoral training, most recent first."),
    formDescription: msg("Degrees and postdoctoral training"),
    noun: msg("education entry"),
    titleField: "field",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload diploma"),
    groups: [
      { title: msg("Degree details"), fields: [
        { name: "degree", label: msg("Degree"), type: "select", required: true, span: 2, options: [msg("Bachelor (BA/BSc)"), msg("Master (MA/MSc)"), msg("Doctorate (PhD)"), msg("Postdoctoral training"), msg("Other")] },
        { name: "field", label: msg("Field of study"), type: "text", required: true, span: 2 },
        { name: "institution", label: msg("Institution"), type: "text", required: true },
        { name: "city", label: msg("City"), type: "text", span: 2 },
        country(),
      ] },
      { title: msg("Dates"), fields: [
        { name: "start", label: msg("Start date"), type: "date", span: 1 },
        { name: "end", label: msg("Graduation date"), type: "date", required: true, span: 1 },
      ] },
      { title: msg("Thesis"), fields: [
        { name: "thesis", label: msg("Thesis title"), type: "text" },
        { name: "supervisor", label: msg("Supervisor"), type: "text", span: 2 },
        { name: "diplomaNumber", label: msg("Diploma number"), type: "text", span: 2 },
        ...reviewFields,
      ] },
    ],
    titleOf: (v, { t }) => [v.degree && t(v.degree), v.field].filter(Boolean).join(" · "),
    metaOf: (v, s) => meta([{ icon: Building2, text: v.institution }, placeMeta(s, v.city, v.country), v.start ? periodMeta(v, s) : dateMeta(v.end, s)]),
    descriptionOf: (v, { t }) => v.thesis && t("Thesis: {title}", { title: v.thesis }),
  },
  {
    // Edited in a table on its own page (LanguagesPage), not through the generic form
    id: "languages",
    label: msg("Languages"),
    shortLabel: "Languages",
    icon: Languages,
    description: msg("Add every language you read, write or speak, with your level for each skill."),
    formDescription: msg("Add every language you read, write or speak, with your level for each skill."),
    noun: msg("language"),
    titleField: "language",
    documentLabel: msg("Upload language certificate"),
    groups: [
      { title: msg("Language"), fields: [
        { name: "language", label: msg("Language"), type: "select", required: true, options: LANGUAGES },
        ...(["read", "write", "speak"] as const).map(skill => ({ name: skill, label: capitalize(skill), type: "select", required: true, span: 1, options: LEVELS.map(level => level.label) }) satisfies FieldDef),
      ] },
    ],
    titleOf: (v, { t }) => t(v.language),
    metaOf: (v, s) => meta((["read", "write", "speak"] as const).map(skill => ({ icon: Languages, text: v[skill] ? `${s.t(capitalize(skill))}: ${s.t(levelLabel(v[skill]))}` : "" }))),
    descriptionOf: () => undefined,
  },
  {
    id: "consultancy",
    label: msg("Consultancy"),
    shortLabel: "Consultancy",
    icon: Briefcase,
    description: msg("Expert, advisory or consulting work for public or private organisations."),
    formDescription: msg("Expert, advisory and consulting work"),
    noun: msg("consultancy"),
    titleField: "topic",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload contract or letter"),
    groups: [
      { title: msg("Consultancy details"), fields: [
        { name: "topic", label: msg("Topic / role"), type: "text", required: true },
        { name: "client", label: msg("Client"), type: "text", required: true, span: 2 },
        { name: "clientType", label: msg("Client type"), type: "select", span: 2, options: [msg("Government"), msg("Private company"), msg("NGO"), msg("International organisation"), msg("Other")] },
        country(),
      ] },
      { title: msg("Dates"), fields: [startDate, endDate] },
      { title: msg("Description"), fields: [
        { name: "description", label: msg("Description"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.topic,
    metaOf: (v, s) => meta([{ icon: Building2, text: v.client }, periodMeta(v, s), urlMeta(v.url)]),
    descriptionOf: v => v.description,
  },
  {
    id: "creative",
    label: msg("Creative activities"),
    shortLabel: "Creative activities",
    icon: Star,
    description: msg("Exhibitions, performances, media and other creative or outreach work."),
    formDescription: msg("Exhibitions, performances, media and outreach"),
    noun: msg("creative activity"),
    titleField: "title",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload programme or evidence"),
    groups: [
      { title: msg("Activity details"), fields: [
        { name: "title", label: msg("Title"), type: "text", required: true },
        { name: "kind", label: msg("Type"), type: "select", required: true, span: 2, options: [msg("Exhibition"), msg("Performance"), msg("Film or media"), msg("Science communication"), msg("Other")] },
        { name: "role", label: msg("Your role"), type: "text", span: 2 },
        { name: "venue", label: msg("Venue / outlet"), type: "text", span: 2 },
        country(),
      ] },
      { title: msg("Dates"), fields: [
        { name: "start", label: msg("Date"), type: "date", required: true, span: 1 },
        { name: "end", label: msg("End date"), type: "date", span: 1, hint: msg("For events lasting several days.") },
      ] },
      { title: msg("Description"), fields: [
        { name: "description", label: msg("Description"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.title,
    metaOf: (v, s) => meta([{ icon: Star, text: s.t(v.kind) }, v.end ? periodMeta(v, s) : dateMeta(v.start, s), placeMeta(s, v.venue, v.country), urlMeta(v.url)]),
    descriptionOf: v => v.description,
  },
  {
    id: "videos",
    label: msg("Video lectures"),
    shortLabel: "Video lectures",
    icon: MonitorPlay,
    description: msg("Recorded lectures, talks and courses from anywhere on the web. They play right on your profile."),
    formDescription: msg("A recorded lecture, talk or course"),
    noun: msg("video lecture"),
    titleField: "title",
    documentLabel: msg("Upload slides or materials (optional)"),
    groups: [
      { title: msg("Video"), fields: [
        { name: "title", label: msg("Title"), type: "text", required: true },
        { name: "url", label: msg("Video link"), type: "url", required: true, placeholder: "https://www.youtube.com/watch?v=…", hint: msg("YouTube, Vimeo, Google Drive, Dailymotion, TED and video files (.mp4, .webm) play on PEA. Links to other sites open there.") },
        { name: "kind", label: msg("Type"), type: "select", span: 2, options: [msg("Lecture"), msg("Course or lecture series"), msg("Conference talk"), msg("Seminar or webinar"), msg("Interview"), msg("Other")] },
        { name: "language", label: msg("Language"), type: "select", span: 2, options: LANGUAGES },
        { name: "event", label: msg("Course, event or channel"), type: "text", span: 2 },
        { name: "date", label: msg("Date recorded"), type: "date", span: 2 },
      ] },
      { title: msg("Description"), fields: [
        { name: "description", label: msg("Description"), type: "textarea", placeholder: msg("What the video covers and who it is for") },
      ] },
    ],
    titleOf: v => v.title,
    metaOf: (v, s) => meta([
      { icon: Video, text: s.t(v.kind) },
      v.date ? dateMeta(v.date, s) : undefined,
      { icon: Users, text: v.event },
      { icon: Languages, text: s.t(v.language) },
    ]),  // the player links to the video itself
    descriptionOf: v => v.description,
    videoField: "url",
  },
  {
    id: "other",
    label: msg("Other activities"),
    shortLabel: "Other activities",
    icon: List,
    description: msg("Anything relevant to your evaluation that does not fit another section."),
    formDescription: msg("Other activities relevant to your evaluation"),
    noun: msg("activity"),
    titleField: "title",
    dateOrder: [["start", "end"]],
    documentLabel: msg("Upload supporting document"),
    groups: [
      { title: msg("Activity details"), fields: [
        { name: "title", label: msg("Activity"), type: "text", required: true },
        { name: "category", label: msg("Category"), type: "select", span: 2, options: [msg("Peer review"), msg("Event organisation"), msg("Mentoring"), msg("Outreach"), msg("Other")] },
        { name: "organisation", label: msg("Organisation"), type: "text", span: 2 },
      ] },
      { title: msg("Dates"), fields: [
        { name: "start", label: msg("Start date"), type: "date", span: 1 },
        { name: "end", label: msg("End date"), type: "date", span: 1 },
      ] },
      { title: msg("Description"), fields: [
        { name: "description", label: msg("Description"), type: "textarea" },
        ...reviewFields,
      ] },
    ],
    titleOf: v => v.title,
    metaOf: (v, s) => meta([{ icon: List, text: s.t(v.category) }, { icon: Building2, text: v.organisation }, v.end ? periodMeta(v, s) : dateMeta(v.start, s), urlMeta(v.url)]),
    descriptionOf: v => v.description,
  },
]

export const findSection = (id: string | undefined) => sections.find(section => section.id === id)

/** Paperclip meta item for cards with attachments */
export const attachmentMeta = (count: number, t: T): MetaItem | undefined =>
  count > 0 ? { icon: Paperclip, text: t(count === 1 ? "{n} document" : "{n} documents", { n: count }) } : undefined

/** Order on the profile: background first, then achievements, then service and other activities */
const PROFILE_ORDER = ["education", "employment", "languages", "awards", "patents", "memberships", "committees", "consultancy", "creative", "videos", "other"]
export const profileSections: SectionDef[] = PROFILE_ORDER.map(id => sections.find(section => section.id === id)).filter((s): s is SectionDef => !!s)
