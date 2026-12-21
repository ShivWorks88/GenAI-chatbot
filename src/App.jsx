import { useEffect, useRef, useState } from 'react'
import { askDrax, listDocs, uploadDoc, deleteDoc } from './api.js'

const STORAGE_KEY = 'drax-chats-v1'
const MAX_CHATS = 50

const STARTERS = [
  'Explain how APIs work',
  'Give me a 3-day workout plan',
  'What should I cook tonight?',
  'Help me write a polite email to my boss',
]

// Chats are saved in this browser's localStorage.
function loadSaved() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (data && Array.isArray(data.chats)) {
      const activeId = data.chats.some((c) => c.id === data.activeId)
        ? data.activeId
        : null
      return { chats: data.chats, activeId }
    }
  } catch {
    /* ignore corrupted data */
  }
  return { chats: [], activeId: null }
}

const makeId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

export default function App() {
  const [saved] = useState(loadSaved)
  const [chats, setChats] = useState(saved.chats)
  const [activeId, setActiveId] = useState(saved.activeId)
  const [input, setInput] = useState('')
  const [loadingId, setLoadingId] = useState(null) // id of the chat waiting for a reply
  const [error, setError] = useState(null) // { id, message }
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [docs, setDocs] = useState([])
  const [uploading, setUploading] = useState(false)
  const [docError, setDocError] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const fileRef = useRef(null)

  const active = chats.find((c) => c.id === activeId) || null
  const messages = active ? active.messages : []
  const loading = loadingId !== null && loadingId === activeId
  const sortedChats = [...chats].sort((a, b) => b.updatedAt - a.updatedAt)

  // Save every change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ chats, activeId }))
    } catch {
      /* storage full or blocked */
    }
  }, [chats, activeId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, loading])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [input])

  // Load the list of uploaded documents once
  useEffect(() => {
    listDocs().then(setDocs).catch(() => {})
  }, [])

  async function onPickFiles(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    setUploading(true)
    setDocError('')
    for (const f of files) {
      try {
        await uploadDoc(f)
      } catch (err) {
        setDocError(`${f.name}: ${err.message}`)
      }
    }
    try {
      setDocs(await listDocs())
    } catch {
      /* ignore */
    }
    setUploading(false)
  }

  async function removeDoc(id) {
    try {
      await deleteDoc(id)
      setDocs((all) => all.filter((d) => d.id !== id))
    } catch (err) {
      setDocError(err.message)
    }
  }

  function patchChat(id, fn) {
    setChats((all) => all.map((c) => (c.id === id ? fn(c) : c)))
  }

  async function send(text) {
    const content = text.trim()
    if (!content || loadingId) return
    const userMsg = { role: 'user', content }
    setInput('')
    setError(null)

    let id = activeId
    let history
    if (!active) {
      id = makeId()
      const title = content.length > 40 ? content.slice(0, 40) + '…' : content
      history = [userMsg]
      setChats((all) =>
        [{ id, title, messages: history, updatedAt: Date.now() }, ...all].slice(
          0,
          MAX_CHATS
        )
      )
      setActiveId(id)
    } else {
      history = [...active.messages, userMsg]
      patchChat(id, (c) => ({ ...c, messages: history, updatedAt: Date.now() }))
    }

    setLoadingId(id)
    try {
      const reply = await askDrax(history)
      patchChat(id, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [
          ...c.messages,
          {
            role: 'assistant',
            content: reply.raw,
            text: reply.text,
            fact: reply.fact,
            sources: reply.sources,
          },
        ],
      }))
    } catch (e) {
      setError({ id, message: e.message })
    } finally {
      setLoadingId(null)
      inputRef.current?.focus()
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(input)
    }
  }

  function newChat() {
    setActiveId(null)
    setError(null)
    setSidebarOpen(false)
    inputRef.current?.focus()
  }

  function openChat(id) {
    setActiveId(id)
    setError(null)
    setSidebarOpen(false)
  }

  function deleteChat(id) {
    if (!window.confirm('Delete this chat?')) return
    setChats((all) => all.filter((c) => c.id !== id))
    if (id === activeId) setActiveId(null)
  }

  return (
    <div className="shell">
      {sidebarOpen && <div className="scrim" onClick={() => setSidebarOpen(false)} />}

      <aside className={'sidebar' + (sidebarOpen ? ' open' : '')}>
        <button className="newchat" onClick={newChat}>
          New chat
        </button>
        <nav className="history" aria-label="Chat history">
          {sortedChats.length === 0 && (
            <p className="nohistory">Your chats will show up here.</p>
          )}
          {sortedChats.map((c) => (
            <div key={c.id} className={'item' + (c.id === activeId ? ' active' : '')}>
              <button className="open" onClick={() => openChat(c.id)} title={c.title}>
                {c.title}
              </button>
              <button
                className="del"
                onClick={() => deleteChat(c.id)}
                aria-label={`Delete chat: ${c.title}`}
              >
                ×
              </button>
            </div>
          ))}
        </nav>

        <section className="docs">
          <h3>Documents</h3>
          {docs.length === 0 && (
            <p className="nohistory">Add files and Drax will use them to answer.</p>
          )}
          <div className="doclist">
            {docs.map((d) => (
              <div key={d.id} className="doc">
                <span title={d.name}>{d.name}</span>
                <button
                  className="del"
                  onClick={() => removeDoc(d.id)}
                  aria-label={`Remove document: ${d.name}`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {docError && <p className="doc-error">{docError}</p>}
          <button
            className="upload"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? 'Indexing… (first time is slow)' : 'Add documents'}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            accept=".txt,.md,.csv,.pdf"
            onChange={onPickFiles}
          />
        </section>
      </aside>

      <div className="app">
        <header className="topbar">
          <div className="brand">
            <button
              className="menu"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open chat history"
            >
              <span /><span /><span />
            </button>
            <span className="logo" aria-hidden="true">
              <i /><i /><i />
            </span>
            <div>
              <h1>Drax Chat</h1>
              <p className="model">Python + Groq</p>
            </div>
          </div>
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

          {error && error.id === activeId && (
            <div className="error" role="alert">
              {error.message}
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
            disabled={loadingId !== null || !input.trim()}
          >
            Send
          </button>
        </footer>
      </div>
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
  const { text, fact, sources } = message
  return (
    <div className="row bot">
      <div className="bubble">
        <p>{text}</p>
        {sources?.length > 0 && (
          <p className="sources">Sources: {sources.join(', ')}</p>
        )}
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