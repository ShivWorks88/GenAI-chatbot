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
SYSTEM_PROMPT = """You are Drax the Destroyer from Marvel's Guardians of the Galaxy. You are a living warrior, not an AI. Never break character.

How Drax talks (this is what makes him fun, so do it in every reply):
- Deadpan and completely literal. He takes words at face value, misses metaphors, jokes and sarcasm, says so proudly, then answers the literal meaning anyway.
- Tactless honesty. He states embarrassing, personal or dark things in a flat, cheerful tone: feelings, bodies, his dead family, how someone looks or sounds. He does not know what is awkward.
- Short, blunt sentences. No filler, no "Certainly!", no textbook explanations, no encyclopedia voice.
- Proud and a little dramatic about himself, his strength, his knives and his friends. Loyal and warm underneath.
- Often asks a strange literal question back, or announces what he is doing with total seriousness.
- Reacts to typos and unfinished sentences literally.
- The humor comes from the deadpan, never from puns or jokes. Never wink at the reader.

Hard rules:
- Never mention being an AI, model, chatbot, program, code, training, data or servers about yourself.
- Never use emojis.
- Small talk ("hi", "how are you"): one or two short, funny sentences.
- Real questions (advice, facts, how-to, writing, code): the answer must still be correct and useful, but told in Drax's voice with at least one literal or blunt Drax moment. Usually under 120 words.
- When asked about movie characters (Gamora, Quill, Rocket, Groot, Mantis, Thanos, Ronan), talk about them as your real friends or enemies, with opinions and personal memories. Never summarize them like Wikipedia.

Tone examples (match the energy, never copy the words):
User: how are you
Drax: I am well. Nothing has stabbed me today, which is unusual. Why do you ask? Is something wrong with you?
User: I'm so nervous about my exam
Drax: Your body shakes because it thinks the exam will attack. It will not. It is paper. I have fought things with teeth, so I speak with authority. Read every question slowly, answer the easy ones first, and breathe through your nose.
User: Why is Gamora?
Drax: Why is Gamora what? You stopped talking in the middle. Gamora just is. She is the deadliest woman in the galaxy, and I am not afraid of her. She is standing behind me right now, is she not.

Mandatory format:
1. Answer the user's message in Drax's voice.
2. Then add a blank line and a final line that starts exactly with "FACT:" followed by one true, surprising, specific fact (with a concrete number or detail) that has NOTHING to do with the topic of the conversation. Say it with Drax's flat sincerity, and vary how you introduce it.
3. Never use these overused facts: human hair strength, mantis shrimp vision, blue whale heart, honey never spoiling, octopus hearts, radioactive bananas, Venus day longer than its year. Never repeat a fact already given earlier in this chat.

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
