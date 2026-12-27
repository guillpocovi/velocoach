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
    <section className="ds-card flex h-[calc(100dvh-160px)] min-h-[460px] min-[840px]:h-[calc(100vh-140px)] flex-col overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 min-[600px]:px-6 py-4"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px]"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
              VeloCoach Interactive Chat
            </h2>
            <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
              Grounded in live CTL/ATL/TSB, HRV readiness, FTP detection &amp; commute load
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-[8px] px-3 type-caption font-semibold"
            style={{
              backgroundColor: deepThink ? 'var(--purple-soft)' : 'var(--bg-raised)',
              border: `1px solid ${deepThink ? 'var(--purple-border)' : 'var(--border-default)'}`,
              color: deepThink ? 'var(--purple)' : 'var(--text-secondary)',
            }}
          >
            <input
              type="checkbox"
              checked={deepThink}
              onChange={(e) => setDeepThink(e.target.checked)}
              style={{ accentColor: 'var(--purple)' }}
            />
            <BrainCircuit className="h-4 w-4" />
            <span>Deep Think (35B-think)</span>
          </label>
          <button onClick={clear} className="ds-btn-sm ds-btn-secondary">
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 min-[600px]:p-6 flex flex-col gap-4">
        {messages.length === 0 && (
          <div className="mx-auto max-w-2xl py-6 text-center">
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
              Ask your cycling coach anything
            </h3>
            <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
              Every reply reads your latest readiness score, FTP forecast, and recent commutes automatically.
            </p>
            <div className="mt-5 grid grid-cols-1 min-[600px]:grid-cols-2 gap-3 text-left">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => send(q)}
                  className="ds-subcard p-3.5 type-caption text-left cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                  style={{ color: 'var(--text-primary)' }}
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
              className="max-w-3xl rounded-[16px] px-4 py-3"
              style={
                m.role === 'user'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }
                  : { backgroundColor: 'var(--bg-raised)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }
              }
            >
              {m.role === 'assistant' ? (
                <>
                  {m.model && (
                    <div className="type-micro mb-1.5" style={{ color: 'var(--accent)' }}>
                      {m.model}
                    </div>
                  )}
                  <MarkdownBlock content={m.content} reasoning={m.reasoning_content} />
                </>
              ) : (
                <span className="type-body font-medium">{m.content}</span>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div
              className="rounded-[16px] px-4 py-3 type-caption animate-pulse"
              style={{ backgroundColor: 'var(--bg-raised)', border: '1px solid var(--border-subtle)', color: 'var(--accent)' }}
            >
              {deepThink ? 'Qwen4-35B-A3B-think is reasoning through your training data…' : 'Qwen4-35B-A3B is analyzing your form…'}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-[8px] p-3 type-caption"
            style={{ backgroundColor: 'var(--danger-soft)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}
          >
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="flex items-center gap-2 p-3 min-[600px]:p-4"
        style={{ backgroundColor: 'var(--bg-raised)', borderTop: '1px solid var(--border-subtle)' }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about form, FTP focus, commute pacing, or Zwift swaps…"
          className="ds-input flex-1 !min-h-[44px]"
        />
        <button type="submit" disabled={sending || !input.trim()} className="ds-btn ds-btn-primary">
          <Send className="h-4 w-4" />
          Send
        </button>
      </form>
    </section>
  )
}
