import { useEffect, useRef, useState } from 'react'
import { askDrax } from './api.js'

const STARTERS = [
  'Explain how APIs work',
  'Give me a 3-day workout plan',
  'What should I cook tonight?',
  'Help me write a polite email to my boss',
]

export default function App() {
  const [messages, setMessages] = useState([]) // { role, content }
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, loading])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [input])

  async function send(text) {
    const content = text.trim()
    if (!content || loading) return
    const next = [...messages, { role: 'user', content }]
    setMessages(next)
    setInput('')
    setError('')
    setLoading(true)
    try {
      const reply = await askDrax(next)
      setMessages([
        ...next,
        { role: 'assistant', content: reply.raw, text: reply.text, fact: reply.fact },
      ])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(input)
    }
  }

  function clearChat() {
    setMessages([])
    setError('')
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <i /><i /><i />
          </span>
          <div>
            <h1>Drax Chat</h1>
            <p className="model">Python + Groq</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button className="ghost" onClick={clearChat}>
            New chat
          </button>
        )}
      </header>

      <main className="stream" aria-live="polite">
        {messages.length === 0 ? (
          <section className="empty">
            <h2>I am Drax. Ask me anything.</h2>
            <p>I will answer. Then I will tell you something that has nothing to do with it.</p>
            <div className="starters">
              {STARTERS.map((s) => (
                <button key={s} onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </section>
        ) : (
          messages.map((m, i) => <Message key={i} message={m} />)
        )}

        {loading && (
          <div className="row bot">
            <div className="bubble typing" aria-label="Drax is thinking">
              <span /><span /><span />
            </div>
          </div>
        )}

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </main>

      <footer className="composer">
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Message Drax"
          aria-label="Message Drax"
        />
        <button
          className="send"
          onClick={() => send(input)}
          disabled={loading || !input.trim()}
        >
          Send
        </button>
      </footer>
    </div>
  )
}

function Message({ message }) {
  if (message.role === 'user') {
    return (
      <div className="row user">
        <div className="bubble">{message.content}</div>
      </div>
    )
  }
  const { text, fact } = message
  return (
    <div className="row bot">
      <div className="bubble">
        <p>{text}</p>
        {fact && (
          <aside className="fact">
            <span className="fact-title">Drax fact</span>
            <p>{fact}</p>
          </aside>
        )}
      </div>
    </div>
  )
}
