import React, { useState } from 'react'
import { ChevronDown, ChevronRight, BrainCircuit } from 'lucide-react'

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {p.slice(2, -2)}
        </strong>
      )
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code
          key={idx}
          className="mono rounded-[6px] px-1.5 py-0.5 text-[12px]"
          style={{ backgroundColor: 'var(--bg-raised)', color: 'var(--accent)' }}
        >
          {p.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>
  })
}

export const MarkdownBlock: React.FC<{
  content: string
  reasoning?: string | null
}> = ({ content, reasoning }) => {
  const [showThink, setShowThink] = useState(false)
  const lines = content.split('\n')

  const elements: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (!line) {
      i++
      continue
    }
    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim())
        i++
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s:-]+\|$/.test(l.replace(/\|/g, '|')))
        .map((l) =>
          l
            .split('|')
            .slice(1, -1)
            .map((c) => c.trim()),
        )
      if (rows.length > 0) {
        const [header, ...body] = rows
        elements.push(
          <div
            key={`tbl-${i}`}
            className="my-3 overflow-x-auto rounded-[8px]"
            style={{ border: '1px solid var(--border-default)' }}
          >
            <table className="w-full text-left type-caption">
              <thead style={{ backgroundColor: 'var(--bg-raised)', color: 'var(--text-primary)' }}>
                <tr>
                  {header.map((h, ci) => (
                    <th key={ci} className="px-3 py-2 font-semibold">
                      {renderInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((r, ri) => (
                  <tr key={ri} style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    {r.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 align-top">
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
      }
      continue
    }
    if (line === '---' || line === '***') {
      elements.push(<hr key={i} className="my-3" style={{ borderColor: 'var(--border-subtle)' }} />)
    } else if (line.startsWith('# ')) {
      elements.push(
        <h2 key={i} className="type-title-2 mt-2 mb-2 first:mt-0" style={{ color: 'var(--text-primary)' }}>
          {renderInline(line.slice(2))}
        </h2>,
      )
    } else if (line.startsWith('### ')) {
      elements.push(
        <h4 key={i} className="type-headline mt-4 mb-1 first:mt-0" style={{ color: 'var(--accent)' }}>
          {renderInline(line.slice(4))}
        </h4>,
      )
    } else if (line.startsWith('## ')) {
      elements.push(
        <h3 key={i} className="type-title-2 mt-4 mb-1.5 first:mt-0" style={{ color: 'var(--text-primary)' }}>
          {renderInline(line.slice(3))}
        </h3>,
      )
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(
        <li key={i} className="ml-4 list-disc type-body" style={{ color: 'var(--text-secondary)' }}>
          {renderInline(line.slice(2))}
        </li>,
      )
    } else {
      elements.push(
        <p key={i} className="mb-2 type-body last:mb-0" style={{ color: 'var(--text-secondary)' }}>
          {renderInline(line)}
        </p>,
      )
    }
    i++
  }

  return (
    <div>
      {reasoning && (
        <div
          className="mb-3 rounded-[8px]"
          style={{ backgroundColor: 'var(--purple-soft)', border: '1px solid var(--purple-border)' }}
        >
          <button
            type="button"
            aria-expanded={showThink}
            onClick={() => setShowThink((v) => !v)}
            className="flex min-h-[36px] w-full items-center gap-2 px-3 py-2 type-caption cursor-pointer"
            style={{ color: 'var(--purple)' }}
          >
            <BrainCircuit className="h-4 w-4 shrink-0" />
            <span>Coach Deep Reasoning Trace</span>
            {showThink ? <ChevronDown className="ml-auto h-4 w-4" /> : <ChevronRight className="ml-auto h-4 w-4" />}
          </button>
          {showThink && (
            <div
              className="max-h-56 overflow-y-auto px-3 py-2 type-caption whitespace-pre-wrap"
              style={{ borderTop: '1px solid var(--purple-border)', color: 'var(--text-secondary)' }}
            >
              {reasoning}
            </div>
          )}
        </div>
      )}
      <div>{elements}</div>
    </div>
  )
}
