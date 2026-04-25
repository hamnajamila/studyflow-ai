import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=api_key)

try:
    client.models.generate_content(model="gemini-1.5-flash", contents="hi")
    print("WORKS: gemini-1.5-flash")
except Exception as e:
    print(f"FAILED: gemini-1.5-flash - {e}")
