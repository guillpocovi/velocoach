import React, { useState } from 'react'
import { ChevronDown, ChevronRight, BrainCircuit } from 'lucide-react'

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {p.slice(2, -2)}
        </strong>
      )
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code key={idx} className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-cyan-300">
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
    // Simple markdown table support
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
          <div key={`tbl-${i}`} className="my-3 overflow-x-auto rounded-lg border border-slate-700/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800/80 text-slate-300">
                <tr>
                  {header.map((h, ci) => (
                    <th key={ci} className="px-3 py-2 font-semibold">
                      {renderInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-300">
                {body.map((r, ri) => (
                  <tr key={ri} className="hover:bg-slate-800/40">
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
      elements.push(<hr key={i} className="my-2.5 border-slate-800" />)
    } else if (line.startsWith('# ')) {
      elements.push(
        <h2 key={i} className="mt-2 mb-1.5 text-base font-bold text-white first:mt-0">
          {renderInline(line.slice(2))}
        </h2>,
      )
    } else if (line.startsWith('### ')) {
      elements.push(
        <h4 key={i} className="mt-3 mb-1 text-sm font-semibold text-cyan-300 first:mt-0">
          {renderInline(line.slice(4))}
        </h4>,
      )
    } else if (line.startsWith('## ')) {
      elements.push(
        <h3 key={i} className="mt-4 mb-1.5 text-base font-bold text-white first:mt-0">
          {renderInline(line.slice(3))}
        </h3>,
      )
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(
        <li key={i} className="ml-4 list-disc text-sm leading-relaxed text-slate-300">
          {renderInline(line.slice(2))}
        </li>,
      )
    } else {
      elements.push(
        <p key={i} className="mb-2 text-sm leading-relaxed text-slate-300 last:mb-0">
          {renderInline(line)}
        </p>,
      )
    }
    i++
  }

  return (
    <div>
      {reasoning && (
        <div className="mb-3 rounded-lg border border-purple-500/25 bg-purple-950/20">
          <button
            type="button"
            onClick={() => setShowThink((v) => !v)}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-purple-300 hover:text-purple-200"
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            <span>Coach Deep Reasoning Trace</span>
            {showThink ? <ChevronDown className="ml-auto h-3.5 w-3.5" /> : <ChevronRight className="ml-auto h-3.5 w-3.5" />}
          </button>
          {showThink && (
            <div className="max-h-56 overflow-y-auto border-t border-purple-500/20 px-3 py-2 text-xs leading-relaxed text-slate-400 whitespace-pre-wrap">
              {reasoning}
            </div>
          )}
        </div>
      )}
      <div>{elements}</div>
    </div>
  )
}
