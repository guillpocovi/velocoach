import React, { useEffect, useRef, useState } from 'react'
import { BrainCircuit, Send, Sparkles, Trash2 } from 'lucide-react'
import { api } from '../api'
import type { ChatMessage } from '../types'
import { MarkdownBlock } from '../components/MarkdownBlock'

const QUICK_PROMPTS = [
  'How is my form looking today, and should I push hard on Zwift tonight?',
  'Are my weekday commutes causing too much fatigue for my FTP build?',
  'I only have 45 minutes indoors tonight and my legs feel slightly heavy. What should I ride?',
  'Based on my Progression Levels, what energy system should I prioritize over the next 2 weeks?',
]

export const CoachChatView: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [deepThink, setDeepThink] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.getChat().then((r) => setMessages(r.messages)).catch(() => {})
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const send = async (text: string) => {
    if (!text.trim() || sending) return
    setError(null)
    const optimistic: ChatMessage = {
      id: Date.now(),
      role: 'user',
      content: text.trim(),
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimistic])
    setInput('')
    setSending(true)
    try {
      const res = await api.sendChat(text.trim(), deepThink)
      setMessages((prev) => [...prev, res.reply])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSending(false)
    }
  }

  const clear = async () => {
    await api.clearChat()
    setMessages([])
  }

  return (
    <div className="card flex h-[calc(100dvh-10.5rem)] min-h-[460px] lg:h-[calc(100vh-8rem)] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">VeloCoach Interactive Chat</h2>
            <p className="text-[11px] text-slate-400">
              Grounded in your live CTL/ATL/TSB, HRV readiness, Progression Levels &amp; commute history
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={deepThink}
              onChange={(e) => setDeepThink(e.target.checked)}
              className="accent-purple-500"
            />
            <BrainCircuit className="h-3.5 w-3.5 text-purple-400" />
            <span>Deep Think (35B-think)</span>
          </label>
          <button
            onClick={clear}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="mx-auto max-w-2xl py-8 text-center">
            <h3 className="text-base font-bold text-white">Ask your cycling coach anything</h3>
            <p className="mt-1 text-xs text-slate-400">
              Every reply automatically reads your latest readiness score, PMC form, and recent commutes.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 text-left">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => send(q)}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300 hover:border-cyan-500/40 hover:text-white transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-3xl rounded-2xl px-4 py-3 ${
                m.role === 'user'
                  ? 'bg-cyan-500 text-slate-950 font-medium text-sm'
                  : 'border border-slate-800 bg-slate-900/80 text-slate-200'
              }`}
            >
              {m.role === 'assistant' ? (
                <>
                  {m.model && (
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                      {m.model}
                    </div>
                  )}
                  <MarkdownBlock content={m.content} reasoning={m.reasoning_content} />
                </>
              ) : (
                m.content
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-cyan-300 animate-pulse">
              {deepThink ? 'Qwen4-35B-A3B-think is reasoning through your training data...' : 'Qwen4-35B-A3B is analyzing your form...'}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="flex items-center gap-2 border-t border-slate-800 bg-slate-950/60 p-3.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about form, FTP focus, commute pacing, or Zwift workout swaps..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          Send
        </button>
      </form>
    </div>
  )
}
