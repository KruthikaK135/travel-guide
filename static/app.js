const API_CHAT = "/api/chat";
const API_IMAGE_CHAT = "/api/image-chat";

let speakEnabled = false;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.continuous = false;
  recognition.interimResults = false;
}

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) {
    window.scrollTo({ top: el.offsetTop - 70, behavior: "smooth" });
  }
}

function quickCategory(topic) {
  scrollToSection("chat");
  let msg;
  switch (topic) {
    case "Beaches":
      msg = "Suggest some beautiful beach destinations and what to do there.";
      break;
    case "Mountains":
      msg = "Best mountain destinations with trekking options.";
      break;
    default:
      msg = topic;
  }
  sendMessage(msg);
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function markdownToHtml(md) {
  if (!md) return "";
  let html = escapeHtml(md);
  html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

  const lines = html.split(/\n/);
  let inList = false;
  let result = "";
  for (let line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("- ")) {
      if (!inList) {
        result += "<ul>";
        inList = true;
      }
      result += "<li>" + trimmed.substring(2) + "</li>";
    } else {
      if (inList) {
        result += "</ul>";
        inList = false;
      }
      if (trimmed.length > 0) {
        result += "<p>" + trimmed + "</p>";
      } else {
        result += "<br>";
      }
    }
  }
  if (inList) result += "</ul>";
  return result;
}

function appendChat(role, text) {
  const win = document.getElementById("chatWindow");
  const msg = document.createElement("div");
  msg.className = "chat-message " + (role === "user" ? "you" : "bot");

  const bubble = document.createElement("div");
  bubble.className = "chat-bubble " + (role === "user" ? "you" : "bot");
  bubble.innerHTML = markdownToHtml(text);

  msg.appendChild(bubble);
  win.appendChild(msg);
  win.scrollTop = win.scrollHeight;
}

function speakText(text) {
  if (!speakEnabled) return;
  if (!("speechSynthesis" in window)) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  window.speechSynthesis.speak(utter);
}

function renderImages(images) {
  const grid = document.getElementById("chatImages");
  const empty = document.getElementById("chatImagesEmpty");
  grid.innerHTML = "";
  if (!images || images.length === 0) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  images.forEach(src => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Destination image";
    grid.appendChild(img);
  });
}

async function sendMessage(textOverride) {
  const input = document.getElementById("chatInput");
  const text = (textOverride || input.value).trim();
  if (!text) return;

  input.value = "";
  appendChat("user", text);

  try {
    const res = await fetch(API_CHAT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text })
    });

    if (!res.ok) throw new Error("Network error");

    const data = await res.json();
    const reply = data.reply || "I couldn't generate a reply.";
    appendChat("assistant", reply);
    speakText(reply);

    const images = Array.isArray(data.images) ? data.images : [];
    renderImages(images);
  } catch (e) {
    console.error(e);
    appendChat(
      "assistant",
      "I couldn't reach the backend. Make sure app.py is running and your API keys are correct."
    );
  }
}

function generateTripPlan() {
  const from = document.getElementById("tripFrom").value || "my city";
  const to = document.getElementById("tripTo").value || "a nice destination";
  const start = document.getElementById("tripStart").value || "a start date";
  const end = document.getElementById("tripEnd").value || "an end date";
  const people = document.getElementById("tripPeople").value || "2";
  const budget = document.getElementById("tripBudget").value || "flexible budget";

  const msg =
    `Plan a trip from ${from} to ${to} between ${start} and ${end} for ${people} people ` +
    `with a budget of ${budget}. Give a day-wise itinerary, hotel suggestions in 3 budgets, ` +
    `local food to try, and important travel tips.`;

  scrollToSection("chat");
  sendMessage(msg);
}

// Voice input button
document.getElementById("voiceInputBtn").addEventListener("click", () => {
  if (!recognition) {
    alert("Your browser does not support voice input.");
    return;
  }
  const btn = document.getElementById("voiceInputBtn");
  btn.textContent = "🎤 Listening...";
  recognition.start();

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    document.getElementById("chatInput").value = transcript;
  };
  recognition.onerror = () => {
    btn.textContent = "🎤 Speak";
  };
  recognition.onend = () => {
    btn.textContent = "🎤 Speak";
  };
});

// Voice output toggle
document.getElementById("voiceToggleBtn").addEventListener("click", () => {
  speakEnabled = !speakEnabled;
  const btn = document.getElementById("voiceToggleBtn");
  btn.textContent = speakEnabled ? "🔊 Voice: On" : "🔊 Voice: Off";
  if (speakEnabled && !("speechSynthesis" in window)) {
    alert("Your browser does not support speech output.");
  }
});

// Send & Enter key
document.getElementById("chatSendBtn").addEventListener("click", () => sendMessage());
document.getElementById("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    sendMessage();
  }
});

// Quick template buttons
document.querySelectorAll(".chat-tag-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const msg = btn.getAttribute("data-msg");
    sendMessage(msg);
  });
});

// Image upload & ask
document.getElementById("imageAskBtn").addEventListener("click", async () => {
  const input = document.getElementById("imageInput");
  const file = input.files[0];
  const question = document.getElementById("imageQuestion").value.trim();

  if (!file) {
    alert("Please upload an image first.");
    return;
  }

  appendChat("user", "[Image uploaded] " + (question || ""));

  try {
    const form = new FormData();
    form.append("image", file);
    form.append("question", question);

    const res = await fetch(API_IMAGE_CHAT, {
      method: "POST",
      body: form
    });
    if (!res.ok) throw new Error("Image API error");

    const data = await res.json();
    const reply = data.reply || "I couldn't analyze this image.";
    appendChat("assistant", reply);
    speakText(reply);
  } catch (e) {
    console.error(e);
    appendChat("assistant", "I had trouble analyzing this image. Please try again.");
  }
});
