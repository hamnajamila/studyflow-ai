import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=api_key)

print("Finding a working model...")
working_models = []
for model in client.models.list():
    model_id = model.name
    if "embedding" in model_id or "veo" in model_id or "imagen" in model_id:
        continue
        
    try:
        client.models.generate_content(
            model=model_id,
            contents="hi"
        )
        print(f"WORKS: {model_id}")
        working_models.append(model_id)
    except Exception as e:
        err_msg = str(e)
        if "limit: 0" in err_msg:
             print(f"LIMIT 0: {model_id}")
        elif "PERMISSION_DENIED" in err_msg:
             print(f"DENIED: {model_id}")
        else:
             print(f"ERROR: {model_id} - {err_msg[:30]}")

if working_models:
    print(f"\nRecommended: {working_models[0]}")
else:
    print("\nNo working models found.")
