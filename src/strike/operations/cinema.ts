/** The glass over a cutscene: letterbox, title card, captions and the skip hint. Never takes input. */
import './cinema.css'

export type Card = { eyebrow: string; title: string; meta: string }

export function makeCinema(host: HTMLElement) {
  const doc = host.ownerDocument
  const el = (tag: string, name: string, parent: HTMLElement) => {
    const node = doc.createElement(tag)
    node.className = name
    parent.appendChild(node)
    return node
  }
  const root = el('div', 'strike-cinema', host)
  root.hidden = true
  const veil = el('div', 'sc-veil', root)
  el('div', 'sc-shade', root)
  el('div', 'sc-bar sc-top', root)
  el('div', 'sc-bar sc-bottom', root)
  const card = el('div', 'sc-card', root)
  const eyebrow = el('p', 'sc-eyebrow', card),
    title = el('h2', 'sc-title', card),
    meta = el('p', 'sc-meta', card)
  const caption = el('div', 'sc-caption', root)
  caption.setAttribute('role', 'status')
  caption.setAttribute('aria-live', 'polite')
  const who = el('span', 'sc-who', caption),
    words = el('p', 'sc-words', caption)
  const skip = el('p', 'sc-skip', root)
  skip.textContent = 'Space / click to skip'
  const track = el('div', 'sc-track', root)
  const done = el('i', 'sc-done', track)
  let black = -1
  return {
    open(kind: string) {
      root.hidden = false
      root.dataset.kind = kind
      card.classList.remove('on')
      caption.classList.remove('on')
    },
    card(c: Card | null) {
      if (c) {
        eyebrow.textContent = c.eyebrow
        title.textContent = c.title
        meta.textContent = c.meta
      }
      card.classList.toggle('on', !!c)
    },
    caption(speaker: string, text: string) {
      if (words.textContent !== text) words.textContent = text
      who.textContent = speaker
      caption.classList.toggle('on', !!text)
    },
    frame(dark: number, progress: number) {
      const d = Math.round(Math.max(0, Math.min(1, dark)) * 100) / 100
      if (d !== black) veil.style.opacity = String((black = d))
      done.style.transform = `scaleX(${Math.max(0, Math.min(1, progress)).toFixed(3)})`
    },
    show(on: boolean) {
      root.hidden = !on
    },
    dispose() {
      root.remove()
    },
  }
}
