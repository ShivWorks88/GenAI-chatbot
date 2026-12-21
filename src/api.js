// The browser only talks to our Python backend (backend/main.py).
// The system prompt, the Groq call and the API key all live there.

// messages: [{ role: 'user' | 'assistant', content: string }]
// returns:  { raw, text, fact }
export async function askDrax(messages) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: messages.map(({ role, content }) => ({ role, content })),
    }),
  })

  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json()).detail
    } catch {
      /* ignore */
    }
    throw new Error(
      detail ||
        'Could not reach the Python backend. Is it running on port 8000?'
    )
  }

  return res.json()
}
