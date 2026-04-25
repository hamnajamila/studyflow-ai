import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=api_key)

models_to_try = [
    "gemini-flash-latest",
    "gemini-1.5-flash-8b",
    "gemini-pro-latest",
    "gemini-2.5-flash",
    "gemini-2.0-flash-lite"
]

print("Testing models for quota...")
for model_id in models_to_try:
    try:
        response = client.models.generate_content(
            model=model_id,
            contents="hi"
        )
        print(f"WORKS: {model_id}")
    except Exception as e:
        print(f"FAILED: {model_id} - {e}")
