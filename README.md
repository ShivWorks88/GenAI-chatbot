# Drax Chat

A small AI chat app. React (Vite) UI + Python (FastAPI) backend + Groq LLM.
It answers like Drax from the Marvel movies: literal, blunt, and it always
ends with a random fact that has nothing to do with the conversation.

## Setup

You need Node.js 18+ and Python 3.10+. Get a free Groq key at
https://console.groq.com/keys

### 1. Backend (terminal 1)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Windows: copy .env.example .env
# open backend/.env and paste your key after GROQ_API_KEY=
uvicorn main:app --reload --port 8000
```

### 2. Frontend (terminal 2)

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173).

## Where things are

- `backend/main.py`: Drax's system prompt, the Groq call, the API key usage
  and the reply parser. This is all the chatbot logic.
- `src/App.jsx`: chat UI.
- `src/api.js`: one fetch call to the backend.
- `src/styles.css`: theme (colors are CSS variables at the top).

## Tweaks

- Change the model: `MODEL` in `backend/main.py` (or `GROQ_MODEL` in `.env`).
- Change the personality: `SYSTEM_PROMPT` in `backend/main.py`.

## Running as a single server

```bash
npm run build
cd backend && uvicorn main:app --port 8000
```

FastAPI serves the built React app and the API together at
http://localhost:8000. The API key stays on the server.
