import "./eva.css"

/**
 * EVA's face, drawn in SVG so it follows the colour theme (the ring, ears and sparkle use the brand colour).
 *
 *   classic    the main identity, with a sparkle: the chat window's header
 *   dot        small dot eyes: the corner button
 *   companion  rosy cheeks: the dashboard's welcome
 *
 * Moods show what EVA is doing; each face has its own resting mood.
 */
export type EvaVariant = "classic" | "dot" | "companion"
export type EvaMood = "idle" | "welcoming" | "thinking" | "listening" | "notification" | "attention" | "success" | "sleeping" | "confused"

const resting: Record<EvaVariant, EvaMood> = { classic: "welcoming", dot: "idle", companion: "welcoming" }

const L = 47 // eye centres
const R = 73
const EY = 54

function eyes(mood: EvaMood) {
  const each = (x: number) => {
    switch (mood) {
      case "welcoming":
      case "notification":
        return <path d={`M${x - 6} ${EY + 3} Q${x} ${EY - 7} ${x + 6} ${EY + 3}`} />
      case "thinking":
        return <path d={`M${x - 6} ${EY} H${x + 6}`} />
      case "success":
        return <path d={`M${x - 6} ${EY} L${x - 2} ${EY + 4} L${x + 6} ${EY - 5}`} />
      case "sleeping":
        return <path d={`M${x - 6} ${EY - 2} Q${x} ${EY + 6} ${x + 6} ${EY - 2}`} />
      case "confused":
        return x === L ? <path d={`M${x - 6} ${EY - 4} L${x + 6} ${EY + 1}`} /> : <path d={`M${x + 6} ${EY - 4} L${x - 6} ${EY + 1}`} />
      default: // idle, listening, attention
        return <path d={`M${x} ${EY - 4} V${EY + 4}`} />
    }
  }
  return <g className="eva-eyes">{each(L)}{each(R)}</g>
}

function mouth(mood: EvaMood) {
  switch (mood) {
    case "thinking":
      return <g className="eva-dots">{[53, 60, 67].map(x => <circle key={x} cx={x} cy={71} r={2} />)}</g>
    case "listening":
      return <circle className="eva-mouth" cx={60} cy={71} r={3} />
    case "attention":
    case "confused":
      return <path className="eva-mouth" d="M53 74 Q60 68 67 74" />
    case "sleeping":
      return <path className="eva-mouth" d="M56 72 H64" />
    case "idle":
      return <path className="eva-mouth" d="M54 68 Q60 74 66 68" />
    default: // welcoming, notification, success
      return <path className="eva-mouth" d="M50 67 Q60 77 70 67" />
  }
}

type Props = {
  variant?: EvaVariant
  mood?: EvaMood
  size?: number
  /** A number in a red badge (notification) */
  badge?: number
  /** Describes the face for screen readers; without it the face is decoration */
  label?: string
  className?: string
}

export function EvaFace({ variant = "classic", mood, size = 40, badge, label, className = "" }: Props) {
  const shown = mood ?? resting[variant]
  const marked = shown === "success" || shown === "confused" || (badge ?? 0) > 0
  return (
    <svg
      className={`eva-face ${className}`}
      data-mood={shown}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <rect className="eva-ear" x="9" y="45" width="16" height="30" rx="8" />
      <rect className="eva-ear" x="95" y="45" width="16" height="30" rx="8" />
      <circle className="eva-shell" cx="60" cy="60" r="44" />
      <circle className="eva-visor" cx="60" cy="61" r="34" />
      {variant === "companion" && <g className="eva-blush"><ellipse cx="40" cy="65" rx="5" ry="2.5" /><ellipse cx="80" cy="65" rx="5" ry="2.5" /></g>}
      <g className="eva-features">{eyes(shown)}{mouth(shown)}</g>
      {variant === "classic" && !marked && <path className="eva-sparkle" d="M101 6 Q103 15 112 17 Q103 19 101 28 Q99 19 90 17 Q99 15 101 6Z" />}
      {(badge ?? 0) > 0 && <g className="eva-badge"><circle cx="101" cy="19" r="15" /><text x="101" y="25" textAnchor="middle">{badge! > 9 ? "9+" : badge}</text></g>}
      {shown === "success" && !badge && <g className="eva-check"><circle cx="101" cy="19" r="15" /><path d="M94 19 L99 24 L108 14" /></g>}
      {shown === "confused" && !badge && <text className="eva-question" x="102" y="28" textAnchor="middle">?</text>}
    </svg>
  )
}
