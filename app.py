



from flask import Flask, render_template, request, jsonify
from flask_cors import CORS
import requests
import base64
import google.genai as genai   # pip install google-genai

from deep_translator import GoogleTranslator
from langdetect import detect


# ---------------- CONFIGURE YOUR API KEYS ----------------
GEMINI_API_KEY = "AIzaSyANvQNJar7tS0xa1bh4jLWMFf1Oc5qgAe0"
UNSPLASH_ACCESS_KEY = "0mcDdnBerq6Nrw40m1A5y3YROA0np8Kfk8Q33K_sKAU"
# ---------------------------------------------------------



app = Flask(__name__, static_folder="static", template_folder="templates")
CORS(app)

client = genai.Client(api_key=GEMINI_API_KEY)


# -------------------------------------------------------
# 🔍 CLEAN USER INPUT TO EXTRACT LOCATION / PLACE NAME
# -------------------------------------------------------
def clean_location_query(text: str) -> str:
    if not text:
        return ""

    low = text.lower().strip()

    # If user writes "images of goa"
    if "images of" in low:
        return text.split("images of", 1)[1].strip(" ?.!,")

    if "photos of" in low:
        return text.split("photos of", 1)[1].strip(" ?.!,")

    # Generic cleanup
    remove_words = {
        "show", "me", "some", "nice", "good", "images", "image", "photo",
        "photos", "pictures", "picture", "pics", "pic", "of", "in", "at",
        "the", "a", "an", "place", "places", "for", "about", "travel",
        "trip", "to", "please", "city", "country", "give", "display"
    }

    words = low.split()
    remaining = [w for w in words if w not in remove_words]
    cleaned = " ".join(remaining).strip()

    return cleaned


# -------------------------------------------------------
# 🖼 UNSPLASH IMAGE SEARCH (FIXED FOR GOA & ALL LOCATIONS)
# -------------------------------------------------------
def search_unsplash(query: str, per_page: int = 6):
    """
    Always returns image results — even for tricky queries like 'goa'.
    """
    if not query:
        return []

    # Single-word queries need expansion
    if len(query.split()) == 1:
        query = f"{query} travel tourism landscape"

    # Reject placeholder keys
    if not UNSPLASH_ACCESS_KEY or "YOUR_UNSPLASH" in UNSPLASH_ACCESS_KEY:
        return []

    url = "https://api.unsplash.com/search/photos"
    headers = {"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"}
    params = {
        "query": query,
        "per_page": per_page,
        "orientation": "landscape",
        "content_filter": "high"
    }

    try:
        r = requests.get(url, headers=headers, params=params, timeout=10)
        r.raise_for_status()
        data = r.json()
        results = data.get("results", [])

        urls = [p["urls"]["regular"] for p in results if "urls" in p]

        # Fallback if 0 images
        if not urls:
            fallback_queries = [
                f"{query} beach India",
                f"{query} coastline",
                f"{query} famous places",
                "India travel landscape",
                "Asian tourist spots",
            ]
            for fq in fallback_queries:
                params["query"] = fq
                r = requests.get(url, headers=headers, params=params)
                results = r.json().get("results", [])
                for p in results:
                    if "urls" in p:
                        urls.append(p["urls"]["regular"])
                if urls:
                    break

        return urls[:per_page]

    except Exception as e:
        print("Unsplash error:", e)
        return []


# -------------------------------------------------------
# 🏠 LOAD FRONTEND
# -------------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


# -------------------------------------------------------
# 💬 TEXT CHAT ENDPOINT (GEMINI + UNSPLASH)
# -------------------------------------------------------
@app.route("/api/chat", methods=["POST"])
def api_chat():
    data = request.get_json() or {}
    message = data.get("message", "").strip()

    if not message:
        return jsonify({"reply": "Please type something.", "images": []})

    # ---- Gemini Text ----
    try:
        contents = [{"role": "user", "parts": [{"text": message}]}]
        res = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=contents
        )
        reply = (res.text or "").strip()
        if not reply:
            reply = "I couldn't generate a reply. Try rephrasing."
    except Exception as e:
        print("Gemini text error:", e)
        reply = "Something went wrong with the text generator. Try again."

    # ---- Unsplash Images ----
    place = clean_location_query(message)
    images = search_unsplash(place)

    return jsonify({"reply": reply, "images": images})



    # Detect language & translate
    try:
        lang = detect(message)
    except:
        lang = "en"

    try:
        english_text = GoogleTranslator(source=lang, target="en").translate(message)
    except:
        english_text = message

    # Gemini text response
    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[{"role": "user", "parts": [{"text": english_text}]}]
        )
        english_reply = response.text.strip()
    except Exception as e:
        print("Gemini error:", e)
        english_reply = "I am having trouble right now. Please try later."

    # Translate back
    try:
        final_reply = GoogleTranslator(source="en", target=lang).translate(english_reply)
    except:
        final_reply = english_reply

    # Get images if request contains destination
    place = clean_location_query(english_text)
    images = search_unsplash(place)

    return jsonify({"reply": final_reply, "images": images, "language": lang})


# -------------------- IMAGE UPLOAD API ----------------------
@app.route("/api/image-chat", methods=["POST"])
def api_image_chat():
    file = request.files.get("image")
    question = request.form.get("question", "")

    if not file:
        return jsonify({"reply": "Please upload an image."})

    if not question:
        question = "Analyze this travel-related image and describe what it might be."

    # Detect & Translate
    try:
        lang = detect(question)
    except:
        lang = "en"

    try:
        eng_q = GoogleTranslator(source=lang, target="en").translate(question)
    except:
        eng_q = question

    img_bytes = file.read()
    img_b64 = base64.b64encode(img_bytes).decode("utf-8")

    # Gemini Vision
    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[{
                "role": "user",
                "parts": [
                    {"inline_data": {"mime_type": "image/jpeg", "data": img_b64}},
                    {"text": eng_q}
                ]
            }]
        )
        english_reply = response.text.strip()
    except Exception as e:
        print("Image analysis error:", e)
        english_reply = "I am having trouble analyzing this image. Try another one."

    # Translate back
    try:
        final_reply = GoogleTranslator(source="en", target=lang).translate(english_reply)
    except:
        final_reply = english_reply

    return jsonify({"reply": final_reply})


# ---------------- FLASK RUN ----------------
if __name__ == "__main__":
    app.run(port=5000, debug=True)