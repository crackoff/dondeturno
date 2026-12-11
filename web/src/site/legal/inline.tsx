// Renders the inline markup of the legal texts: `[label](url)`, `**bold**` and `code`.
// A url starting with "/" is an in-app link (it must be one of the legal pages); anything else is an external link.
import { Link } from '@tanstack/react-router'
import type { ReactElement, ReactNode } from 'react'
import type { LegalPath } from '@/lib/legalPaths'
import { parseInline } from './parseInline'

const linkClass = 'font-medium text-ac underline underline-offset-2 hover:text-tx'

export function Inline({ text }: { text: string }): ReactElement {
  const nodes: ReactNode[] = parseInline(text).map((p, i) => {
    switch (p.kind) {
      case 'bold':
        return (
          <strong key={i} className="font-semibold text-tx">
            {p.text}
          </strong>
        )
      case 'code':
        return (
          <code key={i} className="rounded-md bg-sf2 px-1.5 py-0.5 font-mono text-[0.9em] text-tx">
            {p.text}
          </code>
        )
      case 'link':
        if (p.href.startsWith('/')) {
          return (
            <Link key={i} to={p.href as LegalPath} className={linkClass}>
              {p.text}
            </Link>
          )
        }
        return (
          <a key={i} href={p.href} className={linkClass} {...(p.href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            {p.text}
          </a>
        )
      default:
        return p.text
    }
  })
  return <>{nodes}</>
}
