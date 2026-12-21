import { emblem, obscura, layman } from './paths'

// Both parts share one vertical extent, so equal heights keep the lockup's proportions.
export function Emblem() {
  return (
    <svg viewBox="318 265 200 239" fill="currentColor" aria-hidden="true" className="logo-emblem">
      <path fillRule="evenodd" d={emblem} />
    </svg>
  )
}
export function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <Emblem />
      <svg viewBox="566 265 459 239" fill="currentColor" className="logo-wordmark">
        <path fillRule="evenodd" d={obscura} />
        <path fillRule="evenodd" d={layman} />
      </svg>
    </span>
  )
}
