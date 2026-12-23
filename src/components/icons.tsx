// Authored line icons: one stroke system (24px box, 1.6 stroke, round caps).
// Rendered as inline SVG; decorative ones take aria-hidden from the caller.
import type { ReactNode } from 'react'

type Props = { size?: number; className?: string }

function svg(children: ReactNode, { size = 16, className }: Props) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
      className={className} aria-hidden="true" focusable="false"
    >
      {children}
    </svg>
  )
}

export const FolderIcon = (p: Props = {}) =>
  svg(<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.5h8.5A1.5 1.5 0 0 1 21 10v7.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />, p)

export const NoteIcon = (p: Props = {}) =>
  svg(<>
    <path d="M6 3.5h8.5L19 8v12.5H6z" />
    <path d="M14 3.5V8h5" />
    <path d="M9 12.5h7M9 16h7" />
  </>, p)

export const FolderPlusIcon = (p: Props = {}) =>
  svg(<>
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.5h8.5A1.5 1.5 0 0 1 21 10v7.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
    <path d="M12 11.5v5M9.5 14h5" />
  </>, p)

export const PlusIcon = (p: Props = {}) =>
  svg(<path d="M12 5v14M5 12h14" />, p)

export const SaveIcon = (p: Props = {}) =>
  svg(<>
    <path d="M5 4h11l3 3v13H5z" />
    <path d="M8.5 4v5h7V4M8.5 20v-6h7v6" />
  </>, p)

export const ReadIcon = (p: Props = {}) =>
  svg(<>
    <path d="M4 5.5h6.5a2 2 0 0 1 2 2V19a2 2 0 0 0-2-2H4z" />
    <path d="M20 5.5h-6.5a2 2 0 0 0-2 2V19a2 2 0 0 1 2-2H20z" />
  </>, p)

export const EditIcon = (p: Props = {}) =>
  svg(<>
    <path d="M4 20h4.5L20 8.5a2.1 2.1 0 0 0-3-3L5.5 17z" />
    <path d="M14.5 7l3 3" />
  </>, p)

export const PanelIcon = (p: Props = {}) =>
  svg(<>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M9.5 4.5v15" />
  </>, p)

export const SearchIcon = (p: Props = {}) =>
  svg(<>
    <circle cx="11" cy="11" r="6" />
    <path d="M15.5 15.5L20 20" />
  </>, p)

export const CloseIcon = (p: Props = {}) =>
  svg(<path d="M6 6l12 12M18 6L6 18" />, p)

export const ChevronIcon = (p: Props = {}) =>
  svg(<path d="M9 6l6 6-6 6" />, p)

export const TrashIcon = (p: Props = {}) =>
  svg(<>
    <path d="M4 7h16" />
    <path d="M9.5 7V4.5h5V7" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M10 11v5.5M14 11v5.5" />
  </>, p)

export const AlertIcon = (p: Props = {}) =>
  svg(<>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4.5M12 17.5v.01" />
  </>, p)
