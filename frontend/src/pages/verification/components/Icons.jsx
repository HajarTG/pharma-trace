const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }

export const CheckIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)
export const CrossIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)
export const WarnIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4.5M12 17.5v.01" />
  </svg>
)
export const QuestionIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M9.2 9a2.9 2.9 0 1 1 4.4 2.5c-.9.6-1.6 1.1-1.6 2.3M12 17.5v.01" />
  </svg>
)
export const SearchOffIcon = (p) => (
  <svg {...base} {...p}>
    <circle cx="11" cy="11" r="6" />
    <path d="M16 16l4.5 4.5M8.5 8.5l5 5" />
  </svg>
)
