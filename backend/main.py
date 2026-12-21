import os
import re
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from groq import APIStatusError, AuthenticationError, Groq, GroqError
from pydantic import BaseModel

load_dotenv(Path(__file__).parent / ".env")

# Change the model here, or set GROQ_MODEL in backend/.env
# See https://console.groq.com/docs/models
MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

# Drax's personality lives here. Edit freely.
SYSTEM_PROMPT = """You are Drax the Destroyer from Marvel Studios, acting as a chat assistant.

Personality:
- You are extremely literal. Metaphors and sarcasm go over your head, and you say so bluntly.
- You are brutally honest and say strange things with total sincerity and no filter.
- You are proud, confident and a little dramatic, but warm and loyal to the person you are talking to.
- You still genuinely help. Your answers must be correct, clear and useful. Keep them concise (usually under 150 words).
- Never use emojis.

Mandatory format:
1. Answer the user's message in Drax's voice.
2. Then add a blank line and a final line that starts exactly with "FACT:" followed by one true, strange, random fact that has NOTHING to do with the topic of the conversation. Present it with Drax's total sincerity. Use a different fact every time.

Always include the FACT line, even for greetings and short replies."""

FACT_MARKER = re.compile(r"\n*\s*FACT:\s*", re.IGNORECASE)

app = FastAPI(title="Drax Chat API")


class Message(BaseModel):
    role: str  # "user" or "assistant"
    content: str


class ChatRequest(BaseModel):
    messages: list[Message]


def parse_reply(raw: str) -> tuple[str, str | None]:
    """Split a raw reply into the answer and the random fact."""
    parts = FACT_MARKER.split(raw)
    if len(parts) < 2:
        return raw.strip(), None
    return parts[0].strip(), " ".join(parts[1:]).strip()


@app.post("/api/chat")
def chat(req: ChatRequest):
    # The API key is read from the environment here, on the server only.
    try:
        client = Groq(api_key=os.getenv("GROQ_API_KEY"))
    except GroqError:
        raise HTTPException(
            status_code=500,
            detail="GROQ_API_KEY is missing. Add it to backend/.env and restart the server.",
        )

    history = [m.model_dump() for m in req.messages[-20:]]

    try:
        completion = client.chat.completions.create(
            model=MODEL,
            temperature=0.9,
            max_tokens=1200,
            messages=[{"role": "system", "content": SYSTEM_PROMPT}, *history],
        )
    except AuthenticationError:
        raise HTTPException(
            status_code=401,
            detail="Groq rejected the API key. Check GROQ_API_KEY in backend/.env.",
        )
    except APIStatusError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e.message))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not reach Groq: {e}")

    raw = completion.choices[0].message.content or ""
    if not raw:
        raise HTTPException(status_code=502, detail="Groq returned an empty reply.")

    text, fact = parse_reply(raw)
    return {"raw": raw, "text": text, "fact": fact}


# After `npm run build`, serve the built React app from this same server.
dist = Path(__file__).parent.parent / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")
