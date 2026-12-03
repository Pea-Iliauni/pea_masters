/** Charts whose groups can be chosen (clicking a bar filters the other visuals of a report) */
export type Pickable = { onPick?: (label: string) => void; picked?: string[] }

/** What makes a group of a chart a button: with the mouse, and from the keyboard. A screen reader says its numbers too. */
export function pickProps(label: string, { onPick, picked = [] }: Pickable, numbers: string) {
  if (!onPick) return {}
  return {
    role: "button", tabIndex: 0, "aria-pressed": picked.includes(label), "aria-label": `Choose ${label}${numbers}`,
    className: `chart-pick${picked.length && !picked.includes(label) ? " chart-dimmed" : ""}`,
    onClick: () => onPick(label),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return
      event.preventDefault()
      onPick(label)
    },
  }
}
