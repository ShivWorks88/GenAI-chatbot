// The browser only talks to our Python backend (backend/main.py).
// The system prompt, the Groq call and the API key all live there.

async function errorFrom(res, fallback) {
  try {
    const data = await res.json()
    if (data?.detail) return typeof data.detail === 'string' ? data.detail : fallback
  } catch {
    /* ignore */
  }
  return fallback
}

const OFFLINE = 'Could not reach the Python backend. Is it running on port 8000?'

// messages: [{ role: 'user' | 'assistant', content: string }]
// returns:  { raw, text, fact, sources }
export async function askDrax(messages) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: messages.map(({ role, content }) => ({ role, content })),
    }),
  })
  if (!res.ok) throw new Error(await errorFrom(res, OFFLINE))
  return res.json()
}

// ---------- documents (RAG) ----------
export async function listDocs() {
  const res = await fetch('/api/docs')
  if (!res.ok) throw new Error(await errorFrom(res, OFFLINE))
  return res.json()
}

export async function uploadDoc(file) {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch('/api/docs', { method: 'POST', body: form })
  if (!res.ok) throw new Error(await errorFrom(res, 'Upload failed.'))
  return res.json()
}

export async function deleteDoc(id) {
  const res = await fetch(`/api/docs/${id}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(await errorFrom(res, 'Could not delete the document.'))
}