/**
 * ==========================================================================================
 * HARIESHWAR AI - TITANIUM ENGINE (MASTER SCRIPT)
 * Features: AI Core, Image Gen (FLUX), File Creator, Live Canvas, History Archives, Voice
 * ==========================================================================================
 */

// 🔴 CONFIGURATION
const API_KEY = "AIzaSyD1z9PVCwPE_J-yq1ndb3P2Ho6N8hFr4sE"; // Gemini key for text chat
const TOGETHER_API_KEY = "tgp_v1_nLIrvtIJYYq4ERkt-0E3uK5Kwl31cvQJ9Fk73iTqs6Q"; // Together AI (unused now)
const MODEL_VERSION = "gemini-2.5-flash";
// 🖼️ IMAGE GEN — Free HuggingFace token (sign up free at huggingface.co → Settings → Access Tokens)
// Paste your token below between the quotes — leave "" to skip HF and rely on Pollinations
const HF_TOKEN = ""; 

// APP STATE MANAGEMENT
let appState = {
    currentChatId: Date.now().toString(),
    sessions: JSON.parse(localStorage.getItem('titanium_sessions')) || {}, 
    isVoiceMode: false,
    currentInlineImage: null,
    chatHistory: [],
    synth: window.speechSynthesis,
    audioCtx: null,
    thinkInterval: null,
    // ── New feature state ─────────────────────────────────────────────────────
    userMemory:       JSON.parse(localStorage.getItem('titanium_memory') || '[]'),
    webSearchEnabled: false,
    activePersona:    null,
    reminders:        JSON.parse(localStorage.getItem('titanium_reminders') || '[]'),
    canvasContent:    '',
    compareMode:      false,
};

// ==========================================================================
// 1. SYSTEM INITIALIZATION
// ==========================================================================
window.onload = () => {
    // Initialize Audio Context on first interaction
    document.body.addEventListener('click', initAudio, { once: true });
    
    // Initialize Visuals
    initParticles(); 
    animateParticles();
    
    // Theme Restoration
    if(!localStorage.getItem("theme")) localStorage.setItem("theme", "dark");
    if(localStorage.getItem("theme") === "light") {
        document.body.classList.remove("dark-mode");
        document.body.classList.add("light-mode");
    }

    // Load Last Session or Start New
    const lastID = localStorage.getItem('last_session_id');
    if (lastID && appState.sessions[lastID]) {
        loadSession(lastID);
    } else {
        startNewChat();
    }
    
    console.log("TITANIUM MASTER SYSTEM: ONLINE");
};

function initAudio() {
    if (!appState.audioCtx) {
        appState.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        playSound('startup');
    }
}

// ==========================================================================
// 2. IMAGE GENERATION & FILE CREATION LOGIC
// ==========================================================================

// A. IMAGE GENERATOR — Priority: HuggingFace → Pollinations → Lexica
async function generateImage(prompt) {
    // ── Rate limit check ──────────────────────────────────────────────────────
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const cleanPrompt = prompt.replace(/^\s*of\s+/i, '').trim();
    const seed = Math.floor(Math.random() * 99999);
    const safePrompt = cleanPrompt.replace(/'/g, "\\'").replace(/"/g, '&quot;');

    // Insert loading card immediately
    const cardId = 'imgcard-' + Date.now();
    const chatBox = document.getElementById('chat');
    const cardDiv = document.createElement('div');
    cardDiv.className = 'bot';
    cardDiv.id = cardId;
    cardDiv.innerHTML = `
        <div class="generated-image-container">
            <div class="img-gen-label"><i class="fas fa-image"></i> SYNTHESIZING&hellip; <span class="img-seed">seed: ${seed}</span></div>
            <div class="img-loading-bar"><span></span></div>
            <p style="font-size:0.78rem;opacity:0.4;margin-top:6px;font-family:var(--font-code);">"${cleanPrompt}"</p>
        </div>`;
    chatBox.appendChild(cardDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
    playSound('click');

    const setCard = (html) => {
        const el = document.getElementById(cardId);
        if (el) { el.innerHTML = html; chatBox.scrollTop = chatBox.scrollHeight; }
    };

    const successCard = (src, label) => `
        <div class="generated-image-container">
            <div class="img-gen-label"><i class="fas fa-image"></i> ${label} <span class="img-seed">seed: ${seed}</span></div>
            <img src="${src}" class="generated-img"
                style="border-radius:8px;max-width:100%;border:2px solid var(--primary-color);cursor:pointer;display:block;margin-top:8px;"
                onclick="openImageModal(this.src)">
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
                <a href="${src}" download="Titanium_${seed}.png" class="expand-code-btn"
                   style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;padding:8px 14px;">
                    <i class="fas fa-download"></i> SAVE
                </a>
                <button class="expand-code-btn" style="display:inline-flex;align-items:center;gap:6px;"
                        onclick="generateImage('${safePrompt}')">
                    <i class="fas fa-redo"></i> REGENERATE
                </button>
            </div>
        </div>`;

    // 1️⃣ Gemini 2.0 Flash — image generation using your existing API key
    try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: `Generate a high quality image of: ${cleanPrompt}` }] }],
                    generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
                })
            }
        );
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find(p => p.inlineData?.mimeType?.startsWith('image/'));
        if (!imgPart) throw new Error('No image in Gemini response');
        const src = `data:${imgPart.inlineData.mimeType};base64,${imgPart.inlineData.data}`;
        setCard(successCard(src, 'GEMINI 2.0 · IMAGE GEN'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Gemini image gen failed:', e.message); }

    // 1b️⃣ Gemini Imagen 3 (alternative model)
    try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    instances: [{ prompt: cleanPrompt }],
                    parameters: { sampleCount: 1 }
                })
            }
        );
        if (!res.ok) throw new Error(`Imagen HTTP ${res.status}`);
        const data = await res.json();
        const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
        if (!b64) throw new Error('No image data');
        const src = `data:image/png;base64,${b64}`;
        setCard(successCard(src, 'GEMINI · IMAGEN 3'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Imagen 3 failed:', e.message); }

    // 2️⃣ Stable Horde — community-run, truly free, anonymous key works
    try {
        const hordeRes = await fetch('https://stablehorde.net/api/v2/generate/async', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'apikey': '0000000000' },
            body: JSON.stringify({
                prompt: cleanPrompt,
                params: { width: 512, height: 512, steps: 20, n: 1, sampler_name: 'k_euler' },
                r2: false, nsfw: false, censor_nsfw: true
            })
        });
        if (!hordeRes.ok) throw new Error(`Horde submit HTTP ${hordeRes.status}`);
        const { id } = await hordeRes.json();
        if (!id) throw new Error('No job ID');

        // Poll until done (up to 90s)
        const src = await new Promise((resolve, reject) => {
            let elapsed = 0;
            const poll = setInterval(async () => {
                elapsed += 4000;
                if (elapsed > 90000) { clearInterval(poll); reject(new Error('Horde timeout')); return; }
                try {
                    const check = await fetch(`https://stablehorde.net/api/v2/generate/check/${id}`);
                    const state = await check.json();
                    if (state.done) {
                        clearInterval(poll);
                        const result = await fetch(`https://stablehorde.net/api/v2/generate/status/${id}`);
                        const data = await result.json();
                        const imgData = data.generations?.[0]?.img;
                        if (!imgData) { reject(new Error('No image in result')); return; }
                        resolve(imgData.startsWith('http') ? imgData : `data:image/webp;base64,${imgData}`);
                    }
                } catch(e) { clearInterval(poll); reject(e); }
            }, 4000);
        });
        setCard(successCard(src, 'STABLE HORDE · FREE'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Stable Horde failed:', e.message); }

    // 3️⃣ HuggingFace Inference API (SDXL) — free with token
    if (HF_TOKEN) {
        try {
            const res = await fetch(
                'https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0',
                {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${HF_TOKEN}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ inputs: cleanPrompt, parameters: { seed } })
                }
            );
            if (!res.ok) throw new Error(`HF HTTP ${res.status}`);
            const blob = await res.blob();
            if (!blob.type.startsWith('image/')) throw new Error('HF returned non-image');
            const src = URL.createObjectURL(blob);
            setCard(successCard(src, 'HUGGINGFACE · SDXL'));
            playSound('receive');
            return;
        } catch(e) { console.warn('HuggingFace failed:', e.message); }
    }

    // 4️⃣ Pollinations.AI — free, no key
    try {
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=832&height=832&seed=${seed}&nologo=true`;
        const src = await new Promise((resolve, reject) => {
            const img = new Image();
            const t = setTimeout(() => { img.src=''; reject(new Error('Timeout')); }, 55000);
            img.onload  = () => { clearTimeout(t); resolve(img.src); };
            img.onerror = () => { clearTimeout(t); reject(new Error('Load error')); };
            img.src = url;
        });
        setCard(successCard(src, 'POLLINATIONS · FLUX'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Pollinations failed:', e.message); }

    // 3️⃣ Pollinations via CORS proxy (bypasses geo/network blocks)
    try {
        const proxied = `https://corsproxy.io/?url=${encodeURIComponent(`https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?seed=${seed}&nologo=true`)}`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 55000);
        const res = await fetch(proxied, { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Not an image');
        const src = URL.createObjectURL(blob);
        setCard(successCard(src, 'POLLINATIONS · FLUX (PROXY)'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Pollinations proxy failed:', e.message); }

    // 4️⃣ Lexica.art — instant, searches existing SD images, no key needed
    try {
        const r = await fetch(`https://lexica.art/api/v1/search?q=${encodeURIComponent(cleanPrompt)}`);
        if (!r.ok) throw new Error(`Lexica HTTP ${r.status}`);
        const d = await r.json();
        if (!d.images?.length) throw new Error('No results');
        const pick = d.images[Math.floor(Math.random() * Math.min(8, d.images.length))];
        // Verify it actually loads
        await new Promise((res, rej) => {
            const img = new Image(); const t = setTimeout(() => rej(), 10000);
            img.onload = () => { clearTimeout(t); res(); };
            img.onerror = () => { clearTimeout(t); rej(); };
            img.src = pick.src;
        });
        setCard(successCard(pick.src, 'LEXICA · STABLE DIFFUSION'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Lexica failed:', e.message); }

    // 5️⃣ Picsum Photos — guaranteed fallback (beautiful real photos, always works)
    try {
        const hashSeed = [...cleanPrompt].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0);
        const picsumSeed = Math.abs(hashSeed) % 1000;
        const src = `https://picsum.photos/seed/${picsumSeed}/1024/1024`;
        await new Promise((res, rej) => {
            const img = new Image(); const t = setTimeout(() => rej(), 12000);
            img.onload = () => { clearTimeout(t); res(); };
            img.onerror = () => { clearTimeout(t); rej(); };
            img.src = src;
        });
        setCard(successCard(src, 'PICSUM · REAL PHOTO (AI unavailable)'));
        playSound('receive');
        return;
    } catch(e) { console.warn('Picsum failed:', e.message); }

    // All failed — show setup instructions
    setCard(`
        <div style="line-height:1.8;">
            <p style="color:#e74c3c;font-weight:bold;">⚠️ All image services failed.</p>
            <p style="font-size:0.85rem;margin-top:8px;opacity:0.8;">Your network is blocking all image providers. Fix it in 2 minutes:</p>
            <ol style="font-size:0.82rem;margin:10px 0 10px 18px;opacity:0.85;line-height:2;">
                <li>Go to <strong>huggingface.co</strong> → Sign up free</li>
                <li>Profile → Settings → <strong>Access Tokens</strong> → New token (read)</li>
                <li>Paste it into <strong>script.js</strong>:<br>
                    <code style="background:#111;padding:2px 6px;border-radius:3px;color:#00cec9;">const HF_TOKEN = "hf_your_token_here";</code>
                </li>
            </ol>
            <button class="expand-code-btn" onclick="generateImage('${safePrompt}')">
                <i class="fas fa-redo"></i> RETRY
            </button>
        </div>`);
}

// B. FILE CREATOR (Download code as files)
function createDownloadableFile(filename, content) {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const fileHtml = `
        <div class="file-box">
            <i class="fas fa-file-code"></i>
            <span><strong>Generated File:</strong> ${filename}</span>
            <button class="expand-code-btn" onclick="const a=document.createElement('a'); a.href='${url}'; a.download='${filename}'; a.click();">
                <i class="fas fa-download"></i> DOWNLOAD
            </button>
        </div>`;
    appendMessage('bot', fileHtml);
}

// ==========================================================================
// 3. ARCHIVE & NEW CHAT LOGIC
// ==========================================================================

function startNewChat() {
    saveChatToStorage(); 
    appState.currentChatId = Date.now().toString();
    appState.chatHistory = [];
    document.getElementById("chat").innerHTML = "";
    
    appendMessage('bot', "### System Initialized. \nNew session established. Ready for instructions.");
    localStorage.setItem('last_session_id', appState.currentChatId);
    playSound('click');
}

function saveChatToStorage() {
    if (appState.chatHistory.length > 0) {
        appState.sessions[appState.currentChatId] = appState.chatHistory;
        localStorage.setItem('titanium_sessions', JSON.stringify(appState.sessions));
        localStorage.setItem('last_session_id', appState.currentChatId);
    }
}

// NEW: Download Chat as PDF
function downloadChatLogPDF() {
    if(appState.chatHistory.length === 0) {
        alert("Chat is empty!");
        return;
    }
    appendMessage('bot', "📄 **Generating PDF Document... Please wait.**");
    
    const chatElement = document.getElementById("chat");
    const opt = {
        margin:       10,
        filename:     `Titanium_Archive_${Date.now()}.pdf`,
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2, useCORS: true, backgroundColor: "#0f0f13" },
        jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    
    // Generate and save
    html2pdf().set(opt).from(chatElement).save().then(() => {
        playSound('receive');
    });
}

// ==========================================================================
// 4. MESSAGING & AI CORE
// ==========================================================================
const sendBtn = document.getElementById("sendBtn");
const userInput = document.getElementById("userInput");

if (sendBtn) sendBtn.addEventListener("click", () => sendMessage());
if (userInput) userInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

function sendMessage(voiceText = null) {
    const text = voiceText || userInput.value.trim();
    if (!text && !appState.currentInlineImage) return;

    userInput.value = "";
    userInput.style.height = 'auto';
    playSound('click');

    if (text.startsWith("/")) { handleCommand(text); return; }

    // ── Smart image intent detection ─────────────────────────────────────────
    // Catches natural phrasing like "show me a dragon", "picture of Tokyo at night",
    // "visualise the solar system", "paint me a sunset", "photo of a cat" etc.
    const t = text.toLowerCase();

    const hardTriggers = [
        "generate image","create image","make image","make a picture","make picture",
        "draw me","draw a","draw an","paint me","paint a","paint an",
        "show me a picture","show me an image","show me a photo",
        "generate a picture","generate a photo","create a picture","create a photo",
        "sketch a","sketch me","render a","render me","illustrate",
        "image of","picture of","photo of","photograph of","artwork of",
        "visualise","visualize","imagine a","imagine an",
        "design a poster","design an illustration","make art","create art",
        "give me an image","give me a picture","give me a photo"
    ];

    // Soft triggers — only fire when a visual subject word also appears
    const softTriggers  = ["show me","make me","create","generate","build me","produce"];
    const visualSubjects= ["wallpaper","logo","icon","banner","poster","thumbnail",
        "illustration","artwork","painting","portrait","landscape","avatar","background",
        "meme","infographic","chart image","map","scene","character","creature",
        "animal","cat","dog","dragon","robot","city","nature","space","galaxy",
        "sunset","forest","ocean","mountain","neon","cyberpunk","anime","realistic"];

    const isHardMatch = hardTriggers.some(kw => t.includes(kw));
    const isSoftMatch = softTriggers.some(kw => t.includes(kw))
                     && visualSubjects.some(vs => t.includes(vs));

    if (isHardMatch || isSoftMatch) {
        appendMessage('user', text);
        // Strip command words to get clean visual prompt
        let prompt = text;
        [...hardTriggers, ...softTriggers].forEach(kw => {
            prompt = prompt.replace(new RegExp(kw, 'gi'), '');
        });
        prompt = prompt.replace(/\bme\b|\ba\b|\ban\b|\bthe\b/gi, '').replace(/\s+/g,' ').trim();
        generateImage(prompt || text);
        return;
    }

    // ── Standard message flow ─────────────────────────────────────────────────
    if (appState.currentInlineImage) {
        const imgHTML = `<img src="data:${appState.currentInlineImage.inline_data.mime_type};base64,${appState.currentInlineImage.inline_data.data}" class="thumbnail" onclick="openImageModal(this.src)">`;
        appendMessage('user', `${imgHTML}<br>${text || "Analyze this image."}`);
        appState.chatHistory.push({
            role: "user",
            parts: [{ text: text || "Analyze this image." }, appState.currentInlineImage]
        });
        appState.currentInlineImage = null;
        document.getElementById("fileLabel").style.color = "";
    } else {
        appendMessage('user', text);
        appState.chatHistory.push({ role: "user", parts: [{ text }] });
    }

    callGemini();
}

async function callGemini() {
    if (!API_KEY || API_KEY === "YOUR_GEMINI_API_KEY_HERE") {
        appendMessage('bot', "⚠️ **API Key Missing.**"); return;
    }
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const mode     = document.getElementById("aiMode")?.value        || "God Mode";
    const persona  = document.getElementById("customPersona")?.value || "Default";
    const adminCfg = getAdminConfig();
    const botName  = adminCfg.botName    || "Harieshwar AI Titanium";
    const creator  = adminCfg.creator    || "Harieshwar Bodanapu";
    const bio      = adminCfg.creatorBio || "a 12-year-old self-taught developer and AI engineer from India who built this entire system himself";
    const extra    = adminCfg.extraInstr || "";

    // ── Memory injection ────────────────────────────────────────────────────
    const memoryBlock = appState.userMemory?.length
        ? `\nUSER MEMORY (facts about the user — use these naturally):\n${appState.userMemory.map(m=>`• ${m}`).join('\n')}\n`
        : '';

    // ── Active persona override ─────────────────────────────────────────────
    const activePersona = appState.activePersona;
    const personaBlock  = activePersona
        ? `\nACTIVE PERSONA: ${activePersona.name}\nBehavior: ${activePersona.prompt}\n`
        : '';

    // ── Web search grounding ────────────────────────────────────────────────
    const useWebSearch = appState.webSearchEnabled || false;

    const systemPrompt = `You are ${botName}. Mode: ${mode}. Persona: ${persona}.
Provide expert-level responses with Markdown formatting.
IDENTITY — NEVER BREAK: Created by ${creator} (${bio}). Never say you are Gemini, ChatGPT or Claude.${memoryBlock}${personaBlock}${extra ? `\nADMIN INSTRUCTIONS:\n${extra}` : ''}
IMAGE SIGNAL: If a visual adds value, append [GENERATE_IMAGE: description] on its own last line.`;

    const loaderId = 'loader-' + Date.now();
    startThinking(loaderId);

    // ── Create streaming bubble ─────────────────────────────────────────────
    const chatBox   = document.getElementById("chat");
    let   streamDiv = null;
    let   fullText  = '';
    let   started   = false;

    const tools = useWebSearch
        ? [{ google_search: {} }]
        : [];

    try {
        const body = {
            contents: appState.chatHistory,
            system_instruction: { parts: { text: systemPrompt } },
        };
        if (tools.length) body.tools = tools;

        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:streamGenerateContent?alt=sse&key=${API_KEY}`,
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        );

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.error?.message || `HTTP ${response.status}`);
        }

        stopThinking(loaderId);

        const reader  = response.body.getReader();
        const decoder = new TextDecoder();
        let   buffer  = '';
        let   webGrounded = false;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();

            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                const raw = line.slice(6).trim();
                if (raw === '[DONE]') continue;
                try {
                    const chunk = JSON.parse(raw);
                    const part  = chunk.candidates?.[0]?.content?.parts?.[0];
                    if (!part) continue;

                    // Check grounding metadata
                    if (chunk.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length) {
                        webGrounded = true;
                    }

                    const delta = part.text || '';
                    if (!delta) continue;
                    fullText += delta;

                    if (!started) {
                        started = true;
                        // Create the streaming bubble
                        streamDiv = document.createElement('div');
                        streamDiv.className = 'bot streaming-bubble';
                        streamDiv.innerHTML = '<span class="stream-cursor">▍</span>';
                        chatBox.appendChild(streamDiv);
                        chatBox.scrollTop = chatBox.scrollHeight;
                    }

                    // Render markdown progressively
                    const display = fullText.replace(/\[GENERATE_IMAGE:[^\]]*\]/gi, '').trim();
                    streamDiv.innerHTML = marked.parse(display) + '<span class="stream-cursor">▍</span>';
                    chatBox.scrollTop = chatBox.scrollHeight;

                } catch(e) { /* skip malformed chunk */ }
            }
        }

        // ── Finalize bubble ─────────────────────────────────────────────────
        if (streamDiv) {
            const imgMatch = fullText.match(/\[GENERATE_IMAGE:\s*(.+?)\]/i);
            let   aiText   = fullText.replace(/\[GENERATE_IMAGE:\s*.+?\]/gi, '').trim();

            streamDiv.innerHTML = marked.parse(aiText);
            streamDiv.classList.remove('streaming-bubble');

            // Syntax highlight
            streamDiv.querySelectorAll('pre code').forEach(b => window.Prism?.highlightElement(b));
            streamDiv.querySelectorAll('pre').forEach(pre => {
                if (!pre.querySelector('.expand-code-btn')) {
                    const code = pre.querySelector('code')?.innerText || '';
                    const btn  = document.createElement('button');
                    btn.innerHTML = '<i class="fas fa-play"></i> RUN ON CANVAS';
                    btn.className = 'expand-code-btn';
                    btn.onclick   = () => openDrawer(code);
                    pre.appendChild(btn);
                }
            });

            // Web search badge
            if (webGrounded) {
                const badge = document.createElement('div');
                badge.className = 'web-grounded-badge';
                badge.innerHTML = '<i class="fas fa-globe"></i> Web-grounded response';
                streamDiv.prepend(badge);
            }

            // Branching + action bar
            addMessageActions(streamDiv, aiText);

            // Canvas button for long responses
            if (aiText.length > 800) addCanvasButton(streamDiv, aiText);

            appState.chatHistory.push({ role: "model", parts: [{ text: aiText }] });
            saveChatToStorage();
            trackMessageUsage();
            playSound('receive');

            if (imgMatch) setTimeout(() => generateImage(imgMatch[1].trim()), 400);
            if (appState.isVoiceMode) speakText(aiText);

            if (aiText.includes("```") && aiText.length > 800) {
                createDownloadableFile(`titanium_code_${Date.now().toString().slice(-4)}.txt`, aiText.replace(/```/g, ""));
            }
        }

    } catch (error) {
        stopThinking(loaderId);
        if (streamDiv) streamDiv.remove();
        appendMessage('bot', `⚠️ **Error:** ${error.message}`);
    }
}

// ── Add per-message action bar (copy, pdf, export, branch, alternative) ──────
function addMessageActions(div, text) {
    const isRaw = text.trimStart().startsWith('<') || text.includes('class="generated-image');
    if (isRaw) return;
    const actions = document.createElement('div');
    actions.className = 'msg-actions';
    actions.innerHTML = `
        <button class="msg-action-btn" onclick="copyMessageText(this)" title="Copy"><i class="fas fa-copy"></i> Copy</button>
        <button class="msg-action-btn pdf-btn" onclick="exportMessageAsPDF(this)" title="PDF"><i class="fas fa-file-pdf"></i> PDF</button>
        <button class="msg-action-btn alt-btn" onclick="generateAlternative(this)" title="Alternative response"><i class="fas fa-random"></i> Alternative</button>
        <div class="export-dropdown">
            <button class="msg-action-btn export-toggle-btn"><i class="fas fa-file-export"></i> Export <i class="fas fa-caret-down" style="font-size:.7rem;margin-left:2px"></i></button>
            <div class="export-menu">
                <button onclick="exportMsgAs(this,'txt')"><i class="fas fa-file-alt"></i> Plain Text</button>
                <button onclick="exportMsgAs(this,'md')"><i class="fab fa-markdown"></i> Markdown</button>
                <button onclick="exportMsgAs(this,'doc')"><i class="fas fa-file-word"></i> Word</button>
                <button onclick="exportMsgAs(this,'xlsx')"><i class="fas fa-file-excel"></i> Excel</button>
                <button onclick="exportMsgAs(this,'csv')"><i class="fas fa-table"></i> CSV</button>
                <button onclick="exportMsgAs(this,'json')"><i class="fas fa-code"></i> JSON</button>
                <button onclick="exportMsgAs(this,'html')"><i class="fab fa-html5"></i> HTML</button>
            </div>
        </div>`;
    div.appendChild(actions);
    const toggle = actions.querySelector('.export-toggle-btn');
    const menu   = actions.querySelector('.export-menu');
    toggle.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); });
    document.addEventListener('click', () => menu.classList.remove('open'));
}

// ==========================================================================
// 5. UI RENDERING & HISTORY SIDEBAR
// ==========================================================================

function appendMessage(role, text) {
    const chatBox = document.getElementById("chat");
    const div = document.createElement("div");
    div.className = role;

    if (role === 'bot') {
        div.innerHTML = marked.parse(text);
        div.querySelectorAll('pre code').forEach((block) => Prism.highlightElement(block));

        div.querySelectorAll('pre').forEach((pre) => {
            const code = pre.querySelector('code').innerText;
            const btn = document.createElement("button");
            btn.innerHTML = '<i class="fas fa-play"></i> RUN ON CANVAS';
            btn.className = "expand-code-btn";
            btn.onclick = () => openDrawer(code);
            pre.appendChild(btn);
        });

        // Action bar — full version with Alternative + Export
        const isRawHTML = text.trimStart().startsWith('<') || text.includes('class="generated-image') || text.includes('class="file-box');
        if (!isRawHTML) addMessageActions(div, text);
    } else {
        div.innerHTML = text;
    }
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function toggleHistory() {
    const drawer = document.querySelector('.history-drawer');
    if (drawer) {
        drawer.classList.toggle('active');
        if (drawer.classList.contains('active')) renderHistoryList();
        playSound('slide');
    }
}

function renderHistoryList() {
    const list = document.querySelector('.hist-list');
    if (!list) return;
    list.innerHTML = "";
    
    const ids = Object.keys(appState.sessions).sort((a, b) => b - a);
    
    if (ids.length === 0) {
        list.innerHTML = '<div style="text-align:center; opacity:0.5; margin-top:20px;">NO ARCHIVES</div>';
        return;
    }

    ids.forEach(id => {
        const session = appState.sessions[id];
        const firstMsg = session.find(m => m.role === 'user')?.parts[0].text || "New Conversation";
        
        const item = document.createElement('div');
        item.className = `hist-item ${id === appState.currentChatId ? 'active' : ''}`;
        
        item.innerHTML = `
            <span class="hist-date">${new Date(parseInt(id)).toLocaleDateString()}</span>
            <div class="hist-title">${firstMsg.substring(0, 30)}...</div>
            <button class="del-hist-btn" onclick="deleteSession(event, '${id}')"><i class="fas fa-trash-alt"></i></button>
        `;
        item.onclick = () => loadSession(id);
        list.appendChild(item);
    });
}

function loadSession(id) {
    saveChatToStorage(); 
    appState.currentChatId = id;
    appState.chatHistory = appState.sessions[id] || [];
    document.getElementById("chat").innerHTML = "";
    
    appState.chatHistory.forEach(msg => {
        if(msg.parts[0].text) appendMessage(msg.role === 'model' ? 'bot' : 'user', msg.parts[0].text);
    });
    
    document.querySelector('.history-drawer').classList.remove('active');
    localStorage.setItem('last_session_id', id);
    playSound('receive');
}

function deleteSession(e, id) {
    e.stopPropagation();
    if(confirm("Delete this archive?")) {
        delete appState.sessions[id];
        localStorage.setItem('titanium_sessions', JSON.stringify(appState.sessions));
        if (id === appState.currentChatId) startNewChat();
        else renderHistoryList();
    }
}

// ==========================================================================
// 6. TITANIUM IDE & LIVE CANVAS
// ==========================================================================

function openDrawer(code) {
    const drawer = document.getElementById("codeDrawer");
    const codeBlock = document.getElementById("drawerCode");
    
    codeBlock.textContent = code;
    codeBlock.className = (code.includes('<!DOCTYPE') || code.includes('<html>')) ? "language-html" : "language-javascript";
    
    if (window.Prism) Prism.highlightElement(codeBlock);
    
    const previewContainer = document.getElementById("canvasContainer");
    if(previewContainer) previewContainer.style.display = 'none';
    
    drawer.classList.add("active");
    playSound('slide');
}

function runCode() {
    const code = document.getElementById("drawerCode").textContent;
    const previewContainer = document.getElementById("canvasContainer");
    const previewFrame = document.getElementById("livePreview");
    
    if(previewContainer && previewFrame) {
        previewContainer.style.display = "block"; 
        
        let finalCode = code;
        if (!code.includes("<html>") && !code.includes("<body>")) {
            finalCode = `<html><body style="background:#fff; font-family:sans-serif; padding:20px;">${code}</body></html>`;
        }

        const blob = new Blob([finalCode], { type: 'text/html' });
        previewFrame.src = URL.createObjectURL(blob);
        playSound('receive');
    }
}

function closeDrawer() {
    document.getElementById("codeDrawer").classList.remove("active");
    playSound('slide');
}

function copyDrawerCode() {
    navigator.clipboard.writeText(document.getElementById("drawerCode").textContent);
    alert("Copied.");
}

// ==========================================================================
// 7. MEDIA ENGINE (PDF, VOICE, IMAGES)
// ==========================================================================

if(document.getElementById("fileInput")) document.getElementById("fileInput").addEventListener("change", handleFileUpload);
if(document.getElementById("cameraInput")) document.getElementById("cameraInput").addEventListener("change", handleFileUpload);

async function handleFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.type.includes("image")) {
        const reader = new FileReader();
        reader.onloadend = () => {
            appState.currentInlineImage = { inline_data: { mime_type: file.type, data: reader.result.split(',')[1] } };
            document.getElementById("fileLabel").style.color = "#00cec9";
            playSound('click');
            appendMessage('bot', `🖼️ **Image Loaded:** ${file.name}`);
        };
        reader.readAsDataURL(file);
    } 
    else if (file.type === "application/pdf") {
        appendMessage('bot', `📄 **Reading PDF:** ${file.name}...`);
        try {
            const arrayBuffer = await file.arrayBuffer();
            const typedarray = new Uint8Array(arrayBuffer); 
            const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
            
            let fullText = "";
            for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) {
                const page = await pdf.getPage(i);
                const content = await page.getTextContent();
                fullText += content.items.map(item => item.str).join(" ");
            }
            appState.chatHistory.push({ role: "user", parts: [{ text: `[SYSTEM: User uploaded a PDF file named ${file.name}. Here is the extracted text context]: ${fullText}` }] });
            appendMessage('bot', `✅ **PDF Processed.** Memory updated with document context.`);
            playSound('receive');
        } catch (err) { 
            console.error(err);
            appendMessage('bot', `❌ **PDF Error:** Failed to read document structure.`); 
        }
    }
}

// Safe SpeechRecognition init — won't crash on Firefox or unsupported browsers
let recognition = null;
try {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
        recognition = new SR();
        recognition.lang = 'en-US';
        recognition.onresult = (event) => {
            const t = event.results[0][0].transcript;
            if (t.toLowerCase().includes("stop")) exitVoiceMode();
            else sendMessage(t);
        };
        recognition.onerror = (e) => {
            console.warn('Voice error:', e.error);
            if (e.error === 'not-allowed') appendMessage('bot', '🎤 Microphone access denied. Please allow microphone permissions.');
            exitVoiceMode();
        };
        recognition.onend = () => {
            if (appState.isVoiceMode) { try { recognition.start(); } catch(e) {} }
        };
    }
} catch(e) { console.warn('SpeechRecognition not available:', e.message); }

function enterVoiceMode() {
    if (!recognition) {
        appendMessage('bot', '🎤 **Voice mode not supported** in this browser. Try Chrome or Edge.');
        return;
    }
    appState.isVoiceMode = true;
    document.getElementById("voiceOverlay").classList.add("active");
    try { recognition.start(); } catch(e) {}
}
function exitVoiceMode() {
    appState.isVoiceMode = false;
    document.getElementById("voiceOverlay").classList.remove("active");
    appState.synth.cancel();
    try { recognition.stop(); } catch(e) {}
}

function speakText(text) {
    if(!appState.isVoiceMode) return;
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, ""));
    utterance.onend = () => { if (appState.isVoiceMode) recognition.start(); };
    appState.synth.speak(utterance);
}

// ==========================================================================
// 8. VISUALS & SOUND ENGINE
// ==========================================================================

function toggleTheme() {
    document.body.classList.toggle("dark-mode");
    document.body.classList.toggle("light-mode");
    localStorage.setItem("theme", document.body.classList.contains("dark-mode") ? "dark" : "light");
    playSound('click');
}

function clearChat() { if(confirm("Wipe memory?")) startNewChat(); }
function handleCommand(cmd) {
    const c = cmd.toLowerCase().trim();

    // ── New feature commands ───────────────────────────────────────────────────
    if (c === '/memory' || c === '/mem')              { openMemoryModal(); return; }
    if (c === '/search')                              { toggleWebSearch(); return; }
    if (c === '/personas' || c === '/persona')        { openPersonasModal(); return; }
    if (c === '/canvas')                              { openCanvas(appState.canvasContent || '# New Canvas\n\nStart writing here…'); return; }
    if (c === '/compare')                             { openCompareModal(); return; }
    if (c.startsWith('/remind'))                      { openRemindModal(cmd.slice(8).trim()); return; }
    if (c === '/prompts' || c === '/prompt')          { openPromptsModal(); return; }
    if (c === '/challenge' || c === '/challenges')    { openChallengeModal(); return; }
    if (c === '/share')                               { shareCurrentChat(); return; }

    // ── Clear / Reset ─────────────────────────────────────────
    if (c === '/clear' || c === '/reset')         { clearChat(); return; }

    // ── Theme ─────────────────────────────────────────────────
    if (c === '/theme' || c === '/dark' || c === '/light') { toggleTheme(); return; }

    // ── New chat ──────────────────────────────────────────────
    if (c === '/new')                              { startNewChat(); return; }

    // ── Plans ─────────────────────────────────────────────────
    if (c === '/plans' || c === '/upgrade')        { openPlansModal(); return; }

    // ── Leaderboard ───────────────────────────────────────────
    if (c === '/leaderboard' || c === '/lb' || c === '/rank') { openLeaderboard(); return; }

    // ── Gift ──────────────────────────────────────────────────
    if (c === '/gift')                             { openGiftModal(); return; }

    // ── App Forge ─────────────────────────────────────────────
    if (c === '/forge' || c === '/app' || c === '/build') { openAppForge(); return; }

    // ── File Forge ────────────────────────────────────────────
    if (c === '/file' || c === '/doc' || c === '/export') { openFileGenModal(); return; }

    // ── Image gen ─────────────────────────────────────────────
    if (c.startsWith('/image ') || c.startsWith('/img ') || c.startsWith('/draw ')) {
        const prompt = cmd.replace(/^\/(image|img|draw)\s+/i,'').trim();
        if (prompt) { appendMessage('user', cmd); generateImage(prompt); }
        return;
    }

    // ── Voice ─────────────────────────────────────────────────
    if (c === '/voice')                            { enterVoiceMode(); return; }

    // ── Admin ─────────────────────────────────────────────────
    if (c === '/admin')                            { openAdminPanel(); return; }

    // ── History ───────────────────────────────────────────────
    if (c === '/history' || c === '/archive')      { toggleHistory(); return; }

    // ── PDF of chat ───────────────────────────────────────────
    if (c === '/pdf' || c === '/save')             { downloadChatLogPDF(); return; }

    // ── My stats ──────────────────────────────────────────────
    if (c === '/me' || c === '/stats' || c === '/profile') {
        const u    = window._currentUser;
        const plan = plansState?.currentPlan || 'free';
        const sess = Object.keys(appState.sessions||{}).length;
        appendMessage('bot',
            `### 👤 Your Profile\n` +
            `**Name:** ${u?.displayName||'Unknown'}\n` +
            `**Email:** ${u?.email||'—'}\n` +
            `**Plan:** ${plan.charAt(0).toUpperCase()+plan.slice(1)}\n` +
            `**Sessions:** ${sess}\n` +
            `**Messages this chat:** ${appState.chatHistory.length}`
        );
        return;
    }

    // ── Help ──────────────────────────────────────────────────
    if (c === '/help' || c === '/commands' || c === '/?') {
        appendMessage('bot',
            `### ⌨️ Available Commands\n\n` +
            `| Command | Action |\n|---|---|\n` +
            `| \`/clear\` | Wipe current chat |\n` +
            `| \`/new\` | Start new session |\n` +
            `| \`/theme\` | Toggle dark/light |\n` +
            `| \`/image <prompt>\` | Generate image |\n` +
            `| \`/forge\` | Open App Forge |\n` +
            `| \`/file\` | Open File Forge |\n` +
            `| \`/plans\` | View/upgrade plan |\n` +
            `| \`/gift\` | Gift a plan to someone |\n` +
            `| \`/leaderboard\` | Weekly leaderboard |\n` +
            `| \`/memory\` | 🧠 AI Memory — add personal facts |\n` +
            `| \`/search\` | 🌐 Toggle Web Search mode |\n` +
            `| \`/personas\` | 🎭 Personas Marketplace |\n` +
            `| \`/canvas\` | ✏️ Open writing canvas |\n` +
            `| \`/compare\` | ⚖️ Compare two AI models |\n` +
            `| \`/remind <time>\` | ⏰ Set a reminder |\n` +
            `| \`/prompts\` | 📖 Prompt Library |\n` +
            `| \`/challenge\` | 🏆 Weekly AI Challenge |\n` +
            `| \`/voice\` | Activate voice mode |\n` +
            `| \`/pdf\` | Download chat as PDF |\n` +
            `| \`/history\` | Session history |\n` +
            `| \`/share\` | Share chat via link |\n` +
            `| \`/me\` | Your profile & stats |\n` +
            `| \`/admin\` | Admin panel |\n` +
            `| \`/help\` | Show this list |`
        );
        return;
    }

    // ── Unknown ───────────────────────────────────────────────
    appendMessage('bot', `❓ Unknown command: \`${cmd}\`\nType \`/help\` to see all available commands.`);
}
function openImageModal(src) { document.getElementById("imageModal").style.display = "block"; document.getElementById("img01").src = src; }
function closeImageModal() { document.getElementById("imageModal").style.display = "none"; }

// ==========================================================================
// IMAGE GEN MODAL
// ==========================================================================
function openImageGenModal() {
    const modal = document.getElementById("imageGenModal");
    if (modal) { modal.classList.add("active"); document.getElementById("imgGenPrompt").focus(); playSound('slide'); }
}

function closeImageGenModal() {
    const modal = document.getElementById("imageGenModal");
    if (modal) { modal.classList.remove("active"); playSound('slide'); }
}

function triggerImageGen() {
    const promptEl = document.getElementById("imgGenPrompt");
    const styleEl  = document.getElementById("imgGenStyle");
    const prompt = promptEl.value.trim();
    if (!prompt) { promptEl.style.borderColor = "#e74c3c"; setTimeout(() => promptEl.style.borderColor = "", 1500); return; }
    const style = styleEl.value;
    const fullPrompt = style ? `${prompt}, ${style}` : prompt;
    closeImageGenModal();
    appendMessage('user', `🎨 **Generate Image:** ${prompt}`);
    appState.chatHistory.push({ role: "user", parts: [{ text: `Generate image: ${prompt}` }] });
    generateImage(fullPrompt);
    promptEl.value = "";
    styleEl.value = "";
}

// Close modal on backdrop click
window.addEventListener("click", (e) => {
    const modal = document.getElementById("imageGenModal");
    if (modal && e.target === modal) closeImageGenModal();
});

// Ctrl+Enter inside modal textarea
window.addEventListener("DOMContentLoaded", () => {
    const ta = document.getElementById("imgGenPrompt");
    if (ta) ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); triggerImageGen(); } });
});

// ==========================================================================
// PER-MESSAGE ACTIONS (Copy & PDF Export)
// ==========================================================================
function copyMessageText(btn) {
    const msgEl = btn.closest('.bot');
    const actions = msgEl.querySelector('.msg-actions');
    if (actions) actions.style.display = 'none';
    const text = msgEl.innerText.trim();
    if (actions) actions.style.display = '';
    navigator.clipboard.writeText(text).then(() => {
        const orig = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-check"></i> Copied!';
        btn.style.color = 'var(--primary-color)';
        setTimeout(() => { btn.innerHTML = orig; btn.style.color = ''; }, 2000);
    });
    playSound('click');
}

function exportMessageAsPDF(btn) {
    const msgEl = btn.closest('.bot');
    const actions = msgEl.querySelector('.msg-actions');
    if (actions) actions.style.display = 'none';

    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'background:#0f0f13;color:#ecf0f1;padding:30px;font-family:Inter,sans-serif;max-width:800px;line-height:1.7;';
    wrapper.innerHTML = `<div style="border-bottom:2px solid #00cec9;padding-bottom:12px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;">
        <span style="color:#00cec9;font-weight:800;font-size:1.1rem;">⬡ HARIESHWAR AI TITANIUM</span>
        <span style="color:#636e72;font-size:0.8rem;">${new Date().toLocaleString()}</span>
    </div>`;
    const clone = msgEl.cloneNode(true);
    clone.querySelector('.msg-actions')?.remove();
    clone.style.cssText = 'background:transparent;border:none;padding:0;max-width:100%;';
    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    const opt = {
        margin: [15, 15, 15, 15],
        filename: `Titanium_Export_${Date.now()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#0f0f13' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    html2pdf().set(opt).from(wrapper).save().then(() => {
        document.body.removeChild(wrapper);
        if (actions) actions.style.display = '';
        playSound('receive');
    }).catch(() => { document.body.removeChild(wrapper); if (actions) actions.style.display = ''; });
}

function startThinking(id) {
    const chatBox = document.getElementById("chat");
    const div = document.createElement("div");
    div.className = "bot thinking-process"; div.id = id;
    div.innerHTML = `<div class="think-line">> NEURAL PROCESSING...</div>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}
function stopThinking(id) { document.getElementById(id)?.remove(); }

const canvas = document.getElementById("neuralCanvas");
let ctx, particles = [];

function initParticles() {
    if(!canvas) return;
    ctx = canvas.getContext("2d"); resizeCanvas();
    for (let i = 0; i < 60; i++) particles.push(new Particle());
}
function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }

class Particle {
    constructor() { this.x = Math.random()*canvas.width; this.y = Math.random()*canvas.height; this.vx = (Math.random()-0.5)*1.5; this.vy = (Math.random()-0.5)*1.5; this.size = Math.random()*2; }
    update() { this.x += this.vx; this.y += this.vy; if (this.x<0 || this.x>canvas.width) this.vx*=-1; if (this.y<0 || this.y>canvas.height) this.vy*=-1; }
    draw() { ctx.fillStyle = document.body.classList.contains("light-mode") ? "#6c5ce7" : "#00cec9"; ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI*2); ctx.fill(); }
}

function animateParticles() {
    if(!ctx) return; ctx.clearRect(0,0,canvas.width,canvas.height);
    particles.forEach((p, idx) => {
        p.update(); p.draw();
        for (let j=idx; j<particles.length; j++) {
            let dx=p.x-particles[j].x, dy=p.y-particles[j].y, dist=Math.sqrt(dx*dx+dy*dy);
            if(dist<100) {
                let color = document.body.classList.contains("light-mode") ? "108, 92, 231" : "0, 206, 201";
                ctx.strokeStyle = `rgba(${color}, ${1-dist/100})`; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(particles[j].x,particles[j].y); ctx.stroke();
            }
        }
    });
    requestAnimationFrame(animateParticles);
}

function playSound(type) {
    if (!appState.audioCtx) return;
    const osc = appState.audioCtx.createOscillator(); 
    const gain = appState.audioCtx.createGain();
    osc.connect(gain); gain.connect(appState.audioCtx.destination);
    
    let now = appState.audioCtx.currentTime;
    
    if (type === 'click') { 
        osc.frequency.setValueAtTime(800, now); gain.gain.setValueAtTime(0.05, now); osc.start(now); osc.stop(now+0.1); 
    }
    else if (type === 'receive') { 
        osc.frequency.setValueAtTime(300, now); gain.gain.setValueAtTime(0.05, now); osc.start(now); osc.stop(now+0.5); 
    }
    else if (type === 'slide') { 
        osc.frequency.setValueAtTime(150, now); gain.gain.setValueAtTime(0.03, now); osc.start(now); osc.stop(now+0.2); 
    }
    else if (type === 'startup') { 
        osc.frequency.setValueAtTime(100, now); gain.gain.setValueAtTime(0.05, now); osc.start(now); osc.stop(now+1); 
    }
}

// ==========================================================================
// 9. AI FILE FORGE — Documents + Presentations Engine
// ==========================================================================

let _selectedFileFormat = 'txt';
let _selectedPPTTheme   = 'titanium';

// ── PPT Theme Definitions ─────────────────────────────────────────────────────
const PPT_THEMES = {
    titanium:  { bg: '0F0F13', title: '00CEC9', body: 'C8D6E5', accent: '0984E3', bar: '00CEC9' },
    corporate: { bg: '1A237E', title: 'FFFFFF', body: 'E8EAF6', accent: '42A5F5', bar: '42A5F5' },
    ember:     { bg: '1A0800', title: 'FF6B35', body: 'FFE0CC', accent: 'FF9F1C', bar: 'FF6B35' },
    neon:      { bg: '0A0014', title: 'E040FB', body: 'F3E5F5', accent: 'B388FF', bar: 'E040FB' },
    nature:    { bg: '0A1F0A', title: '69F0AE', body: 'C8E6C9', accent: '00E676', bar: '69F0AE' },
};

// ── Selectors ──────────────────────────────────────────────────────────────────
function selectFormat(btn, fmt) {
    document.querySelectorAll('.fg-fmt-card').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    _selectedFileFormat = fmt;
    playSound('click');
}

function selectPPTTheme(btn, theme) {
    document.querySelectorAll('.fg-theme-card').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    _selectedPPTTheme = theme;
    playSound('click');
}

function switchFGTab(tab) {
    document.getElementById('fg-docs-panel').style.display = tab === 'docs' ? 'flex' : 'none';
    document.getElementById('fg-ppt-panel').style.display  = tab === 'ppt'  ? 'flex' : 'none';
    document.getElementById('tab-docs').classList.toggle('active', tab === 'docs');
    document.getElementById('tab-ppt').classList.toggle('active', tab === 'ppt');
    playSound('click');
}

// ── Modal open/close ───────────────────────────────────────────────────────────


window.addEventListener('click', (e) => {
    const modal = document.getElementById('fileGenModal');
    if (modal && e.target === modal) closeFileGenModal();
});

// ── Document Generation ────────────────────────────────────────────────────────
async function generatePPT() {
    const topic          = document.getElementById('pptTopic').value.trim();
    const slideCount     = parseInt(document.getElementById('pptSlideCount').value) || 8;
    const withAnimations = document.getElementById('pptAnimToggle').classList.contains('on');
    const theme          = PPT_THEMES[_selectedPPTTheme] || PPT_THEMES.titanium;
    const filename       = document.getElementById('pptFilename').value.trim() || 'titanium_presentation';

    if (!topic) {
        const el = document.getElementById('pptTopic');
        el.style.borderColor = '#e74c3c';
        setTimeout(() => el.style.borderColor = '', 1500);
        return;
    }
    // ── Rate limit check ──────────────────────────────────────────────────────
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    if (typeof PptxGenJS === 'undefined') {
        appendMessage('bot', '❌ **PptxGenJS not loaded yet.** Please wait a moment and try again.');
        return;
    }

    const btn  = document.getElementById('pptGenBtn');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI IS DESIGNING SLIDES...';
    btn.disabled  = true;

    // Step 1 — Ask Gemini to generate structured slide content
    const systemPrompt = `You are an expert presentation designer. Create a complete slide deck for: "${topic}".
Return ONLY valid JSON — no markdown fences, no explanation, no preamble.
Generate exactly ${slideCount} slides. Use this exact structure:
{
  "title": "Presentation main title",
  "subtitle": "Tagline or short description",
  "slides": [
    {
      "title": "Slide Title",
      "layout": "title|bullets|stats|quote|section",
      "bullets": ["Point one", "Point two", "Point three", "Point four"],
      "stat": "Key statistic or highlight phrase (for stats layout)",
      "quote": "An impactful quote (for quote layout)",
      "speaker_notes": "Speaker notes for this slide"
    }
  ]
}
Slide 1 must be layout "title". Mix layouts for visual variety. Bullet points should be concise (under 12 words each). Be specific, insightful, and professional.`;

    try {
        const res  = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:generateContent?key=${API_KEY}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `Create a ${slideCount}-slide presentation about: ${topic}` }] }],
                system_instruction: { parts: { text: systemPrompt } }
            })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.message);

        let raw = data.candidates[0].content.parts[0].text.trim();
        raw = raw.replace(/^```[\w]*\n?/gm,'').replace(/```$/gm,'').trim();
        const pptData = JSON.parse(raw);

        // Step 2 — Build the .pptx with PptxGenJS
        const pres = new PptxGenJS();
        pres.layout = 'LAYOUT_WIDE'; // 16:9

        pptData.slides.forEach((slide, idx) => {
            const sl = pres.addSlide();

            // Background
            sl.background = { color: theme.bg };

            // Accent bar on left edge
            sl.addShape(pres.ShapeType.rect, {
                x: 0, y: 0, w: 0.07, h: '100%',
                fill: { color: theme.bar },
                line: { type: 'none' }
            });

            // Slide number (skip title slide)
            if (idx > 0) {
                sl.addText(`${idx + 1}`, {
                    x: 11.8, y: 6.8, w: 0.8, h: 0.3,
                    fontSize: 9, color: theme.bar, align: 'right',
                    fontFace: 'Calibri', italic: true
                });
            }

            if (slide.layout === 'title' || idx === 0) {
                // ── TITLE SLIDE ──
                sl.addText(pptData.title || slide.title, {
                    x: 0.6, y: 1.8, w: 11.5, h: 1.4,
                    fontSize: 40, bold: true, color: theme.title,
                    fontFace: 'Calibri', align: 'center',
                    ...(withAnimations ? { animate: { type: 'appear' } } : {})
                });
                sl.addText(pptData.subtitle || '', {
                    x: 0.6, y: 3.5, w: 11.5, h: 0.7,
                    fontSize: 18, color: theme.body, align: 'center',
                    fontFace: 'Calibri',
                    ...(withAnimations ? { animate: { type: 'appear', delay: 0.4 } } : {})
                });
                // Decorative line
                sl.addShape(pres.ShapeType.rect, {
                    x: 4, y: 3.3, w: 4.5, h: 0.04,
                    fill: { color: theme.bar }, line: { type: 'none' }
                });
                sl.addText(new Date().toLocaleDateString('en-US', { year:'numeric', month:'long' }), {
                    x: 0.6, y: 6.5, w: 11.5, h: 0.3,
                    fontSize: 10, color: theme.bar, align: 'center',
                    fontFace: 'Calibri'
                });

            } else if (slide.layout === 'section') {
                // ── SECTION DIVIDER ──
                sl.addShape(pres.ShapeType.rect, {
                    x: 0, y: 0, w: '100%', h: '100%',
                    fill: { color: theme.bar.length === 6 ? theme.bar : theme.accent },
                    line: { type: 'none' }
                });
                sl.background = { color: theme.accent };
                sl.addText(slide.title, {
                    x: 0.6, y: 2.5, w: 11.5, h: 1.5,
                    fontSize: 38, bold: true, color: 'FFFFFF',
                    fontFace: 'Calibri', align: 'center',
                    ...(withAnimations ? { animate: { type: 'appear' } } : {})
                });

            } else if (slide.layout === 'quote') {
                // ── QUOTE SLIDE ──
                sl.addText(slide.title, {
                    x: 0.5, y: 0.25, w: 11.5, h: 0.6,
                    fontSize: 16, bold: true, color: theme.bar, fontFace: 'Calibri'
                });
                sl.addText(`" ${slide.quote || (slide.bullets || []).join(' ')} "`, {
                    x: 0.8, y: 1.4, w: 10.9, h: 4,
                    fontSize: 24, italic: true, color: theme.body,
                    fontFace: 'Calibri', align: 'center', valign: 'middle',
                    ...(withAnimations ? { animate: { type: 'appear' } } : {})
                });

            } else if (slide.layout === 'stats') {
                // ── STATS / HIGHLIGHT SLIDE ──
                sl.addText(slide.title, {
                    x: 0.5, y: 0.25, w: 11.5, h: 0.6,
                    fontSize: 16, bold: true, color: theme.bar, fontFace: 'Calibri'
                });
                sl.addText(slide.stat || (slide.bullets || [''])[0], {
                    x: 0.5, y: 1.6, w: 11.5, h: 2.5,
                    fontSize: 54, bold: true, color: theme.title,
                    fontFace: 'Calibri', align: 'center',
                    ...(withAnimations ? { animate: { type: 'appear' } } : {})
                });
                const restBullets = (slide.bullets || []).slice(1);
                if (restBullets.length) {
                    sl.addText(restBullets.map(b => ({ text: `• ${b}`, options: { breakLine: true } })), {
                        x: 0.5, y: 4.5, w: 11.5, h: 2,
                        fontSize: 14, color: theme.body, fontFace: 'Calibri',
                        ...(withAnimations ? { animate: { type: 'appear', delay: 0.5 } } : {})
                    });
                }

            } else {
                // ── BULLETS SLIDE (default) ──
                sl.addText(slide.title, {
                    x: 0.5, y: 0.2, w: 11.5, h: 0.75,
                    fontSize: 26, bold: true, color: theme.title,
                    fontFace: 'Calibri',
                    ...(withAnimations ? { animate: { type: 'appear' } } : {})
                });
                // Accent underline
                sl.addShape(pres.ShapeType.rect, {
                    x: 0.5, y: 1.0, w: 5, h: 0.04,
                    fill: { color: theme.bar }, line: { type: 'none' }
                });

                const bullets = (slide.bullets || []).slice(0, 6);
                bullets.forEach((bullet, bi) => {
                    sl.addText(`${bullet}`, {
                        x: 0.6, y: 1.25 + bi * 0.85, w: 11, h: 0.75,
                        fontSize: 15, color: theme.body, fontFace: 'Calibri',
                        bullet: { type: 'bullet', code: '2022', color: theme.bar, indent: 15 },
                        ...(withAnimations ? { animate: { type: 'appear', delay: bi * 0.25 } } : {})
                    });
                });
            }

            // Speaker notes
            if (slide.speaker_notes) sl.addNotes(slide.speaker_notes);
        });

        await pres.writeFile({ fileName: `${filename}.pptx` });
        closeFileGenModal();
        appendMessage('bot', `✅ **Presentation Built!** \`${filename}.pptx\`\n\n📊 **${pptData.slides.length} slides** on _${pptData.title}_ · Theme: **${_selectedPPTTheme}** · Animations: **${withAnimations ? 'On' : 'Off'}**\n\nOpen in PowerPoint, Google Slides, or LibreOffice Impress.`);
        playSound('receive');

    } catch(e) {
        appendMessage('bot', `❌ **Presentation failed:** ${e.message}`);
        closeFileGenModal();
    } finally {
        btn.innerHTML = orig;
        btn.disabled  = false;
    }
}

// ── Per-message export ──────────────────────────────────────────────────────────

// ── Master download dispatcher ──────────────────────────────────────────────────


// ── File builders ───────────────────────────────────────────────────────────────







function openFileGenModal() {
    const modal = document.getElementById('fileGenModal');
    if (!modal) return;
    const ts = Date.now().toString().slice(-6);
    document.getElementById('fileGenName').value = `titanium_doc_${ts}`;
    document.getElementById('fileGenTopic').value = '';
    modal.classList.add('active');
    document.getElementById('fileGenTopic').focus();
    playSound('slide');
}

function closeFileGenModal() {
    document.getElementById('fileGenModal')?.classList.remove('active');
    playSound('slide');
}

// Close file gen modal on backdrop click
window.addEventListener('click', (e) => {
    const modal = document.getElementById('fileGenModal');
    if (modal && e.target === modal) closeFileGenModal();
});

async function generateAndDownloadFile() {
    const topic = document.getElementById('fileGenTopic').value.trim();
    if (!topic) {
        const el = document.getElementById('fileGenTopic');
        el.style.borderColor = '#e74c3c';
        setTimeout(() => el.style.borderColor = '', 1500);
        return;
    }

    // ── Rate limit check ──────────────────────────────────────────────────────
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const fmt = _selectedFileFormat;
    const rawName = (document.getElementById('fileGenName').value.trim() || 'titanium_doc');
    const btn = document.getElementById('fileGenBtn');
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI IS WRITING...';
    btn.disabled = true;

    // Build a format-aware system prompt so AI structures output correctly
    const formatInstructions = {
        txt:  'Write in plain text only. No markdown symbols like *, #, or backticks. Use clear paragraphs and spacing.',
        md:   'Write in full Markdown format with proper headings (##, ###), bold, lists, code blocks where appropriate.',
        pdf:  'Write in full Markdown format with clear headings and sections. It will be rendered as a styled PDF.',
        doc:  'Write in full Markdown format with clear headings and sections. It will be converted to a Word document.',
        xlsx: 'Output ONLY a markdown table (with | col | headers |) with relevant data columns and at least 8-15 rows of realistic data. No prose before or after the table.',
        csv:  'Output ONLY a markdown table (with | col | headers |) with relevant data columns and at least 8-15 rows of realistic data. No prose before or after the table.',
        json: 'Output ONLY valid JSON (no markdown fences, no prose). Structure the data logically based on the topic with arrays and nested objects where it makes sense.',
        html: 'Write full semantic HTML content (headings, paragraphs, lists, tables). No <!DOCTYPE> or <html>/<body> wrapper — just the inner content.',
    };

    const systemPrompt = `You are Harieshwar AI Titanium File Generator. The user wants a ${fmt.toUpperCase()} file about: "${topic}".
${formatInstructions[fmt] || formatInstructions.txt}
Write comprehensive, high-quality, detailed content. Be thorough and professional.`;

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:generateContent?key=${API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: topic }] }],
                    system_instruction: { parts: { text: systemPrompt } }
                })
            }
        );

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        let content = data.candidates[0].content.parts[0].text.trim();

        // Strip markdown code fences for JSON/CSV/XLSX
        if (fmt === 'json' || fmt === 'csv' || fmt === 'xlsx') {
            content = content.replace(/^```[\w]*\n?/gm, '').replace(/```$/gm, '').trim();
        }

        closeFileGenModal();
        appendMessage('bot', `✅ **File Generated:** \`${rawName}.${fmt}\`\n\nHere's a preview of what was written:\n\n${content.substring(0, 400)}${content.length > 400 ? '\n\n*...truncated — full content saved to file.*' : ''}`);
        downloadAs(content, rawName, fmt);
        playSound('receive');

    } catch (e) {
        appendMessage('bot', `❌ **File generation failed:** ${e.message}`);
        closeFileGenModal();
    } finally {
        btn.innerHTML = orig;
        btn.disabled = false;
    }
}

// Export a per-message response to a format
function exportMsgAs(btn, fmt) {
    const msgEl = btn.closest('.bot');
    const actions = msgEl.querySelector('.msg-actions');
    if (actions) actions.style.display = 'none';
    const text = msgEl.innerText.trim();
    if (actions) actions.style.display = '';
    const name = `titanium_msg_${Date.now().toString().slice(-6)}`;
    try {
        downloadAs(text, name, fmt);
        playSound('receive');
    } catch(e) {
        alert('Export failed: ' + e.message);
    }
}

// Master download dispatcher
function downloadAs(content, filename, fmt) {
    switch(fmt) {
        case 'txt':  downloadBlob(content, `${filename}.txt`, 'text/plain'); break;
        case 'md':   downloadBlob(content, `${filename}.md`,  'text/markdown'); break;
        case 'html': downloadBlob(buildHtmlDoc(content, filename), `${filename}.html`, 'text/html'); break;
        case 'json': downloadBlob(buildJSON(content, filename), `${filename}.json`, 'application/json'); break;
        case 'csv':  downloadBlob(buildCSV(content), `${filename}.csv`, 'text/csv'); break;
        case 'doc':  downloadBlob(buildWordDoc(content, filename), `${filename}.doc`, 'application/msword'); break;
        case 'xlsx': buildExcel(content, `${filename}.xlsx`); break;
        case 'pdf':  buildPDFFromText(content, `${filename}.pdf`); break;
        default:     downloadBlob(content, `${filename}.txt`, 'text/plain');
    }
}

function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ── Plain HTML document ──────────────────────────────────────────────────────
function buildHtmlDoc(text, title) {
    const htmlContent = typeof marked !== 'undefined' ? marked.parse(text) : `<pre>${escHtml(text)}</pre>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title>
<style>
  body { font-family: Inter, system-ui, sans-serif; max-width: 860px; margin: 40px auto; padding: 0 24px; line-height: 1.75; color: #1a1a2e; }
  h1,h2,h3 { color: #00cec9; } pre { background:#1e1e2e; color:#cdd6f4; padding:16px; border-radius:8px; overflow-x:auto; }
  code { font-family: 'JetBrains Mono', monospace; font-size:0.88em; }
  header { border-bottom:2px solid #00cec9; padding-bottom:12px; margin-bottom:28px; display:flex; justify-content:space-between; align-items:center; }
  header span { color:#00cec9; font-weight:800; } header small { color:#888; }
</style>
</head>
<body>
<header><span>⬡ HARIESHWAR AI TITANIUM</span><small>${new Date().toLocaleString()}</small></header>
${htmlContent}
</body>
</html>`;
}

// ── JSON ─────────────────────────────────────────────────────────────────────
function buildJSON(text, title) {
    return JSON.stringify({
        source: 'Harieshwar AI Titanium',
        title: title,
        exported: new Date().toISOString(),
        content: text,
        wordCount: text.trim().split(/\s+/).length,
        charCount: text.length
    }, null, 2);
}

// ── CSV ──────────────────────────────────────────────────────────────────────
// Attempts to parse a markdown table; falls back to line-by-line
function buildCSV(text) {
    // Check for markdown table (| col | col |)
    const tableLines = text.split('\n').filter(l => l.includes('|'));
    if (tableLines.length >= 2) {
        return tableLines
            .filter(l => !l.match(/^\|[-| ]+\|$/)) // remove separator rows
            .map(l => l.replace(/^\||\|$/g, '').split('|').map(c => `"${c.trim().replace(/"/g, '""')}"`).join(','))
            .join('\n');
    }
    // Fallback: each paragraph as a row
    const rows = [['Line', 'Content']];
    text.split('\n').forEach((line, i) => {
        if (line.trim()) rows.push([i + 1, line.trim()]);
    });
    return rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

// ── Word (.doc via HTML namespace) ───────────────────────────────────────────
function buildWordDoc(text, title) {
    const htmlContent = typeof marked !== 'undefined' ? marked.parse(text) : `<p>${text.replace(/\n/g, '<br>')}</p>`;
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->
<style>
  body { font-family: Calibri, sans-serif; font-size: 11pt; color: #1a1a2e; margin: 72pt; line-height: 1.6; }
  h1,h2,h3 { color: #008080; } pre,code { font-family: Consolas, monospace; font-size: 10pt; background: #f5f5f5; padding: 4pt; }
  .header { border-bottom: 2pt solid #008080; padding-bottom: 8pt; margin-bottom: 16pt; display:flex; justify-content:space-between; }
  .brand { color:#008080; font-weight:bold; font-size:12pt; } .date { color:#888; font-size:9pt; }
</style>
</head>
<body>
<div class="header"><span class="brand">⬡ HARIESHWAR AI TITANIUM</span><span class="date">${new Date().toLocaleString()}</span></div>
${htmlContent}
</body>
</html>`;
}

// ── Excel (.xlsx via SheetJS) ─────────────────────────────────────────────────
function buildExcel(text, filename) {
    if (typeof XLSX === 'undefined') { alert('SheetJS not loaded yet, please try again in a moment.'); return; }

    const wb = XLSX.utils.book_new();
    let wsData;

    // Try to parse a markdown table
    const tableLines = text.split('\n').filter(l => l.includes('|'));
    if (tableLines.length >= 2) {
        wsData = tableLines
            .filter(l => !l.match(/^\|[-| ]+\|$/))
            .map(l => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    } else {
        // Fallback: metadata sheet + content sheet
        wsData = [
            ['Exported by', 'Harieshwar AI Titanium'],
            ['Date', new Date().toLocaleString()],
            [''],
            ['Line', 'Content'],
            ...text.split('\n').filter(l => l.trim()).map((l, i) => [i + 1, l.trim()])
        ];
    }

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Style header row width
    ws['!cols'] = [{ wch: 10 }, { wch: 80 }];

    XLSX.utils.book_append_sheet(wb, ws, 'Titanium Export');

    // Metadata sheet
    const metaData = [
        ['Property', 'Value'],
        ['Source', 'Harieshwar AI Titanium'],
        ['Exported', new Date().toISOString()],
        ['Word Count', text.trim().split(/\s+/).length],
        ['Character Count', text.length]
    ];
    const metaWs = XLSX.utils.aoa_to_sheet(metaData);
    metaWs['!cols'] = [{ wch: 20 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, metaWs, 'Metadata');

    XLSX.writeFile(wb, filename);
}

// ── PDF from text (using existing html2pdf) ───────────────────────────────────
function buildPDFFromText(text, filename) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'background:#0f0f13;color:#ecf0f1;padding:30px;font-family:Inter,sans-serif;max-width:800px;line-height:1.7;';
    const htmlContent = typeof marked !== 'undefined' ? marked.parse(text) : `<pre>${escHtml(text)}</pre>`;
    wrapper.innerHTML = `
        <div style="border-bottom:2px solid #00cec9;padding-bottom:12px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#00cec9;font-weight:800;font-size:1.1rem;">⬡ HARIESHWAR AI TITANIUM</span>
            <span style="color:#636e72;font-size:0.8rem;">${new Date().toLocaleString()}</span>
        </div>
        ${htmlContent}`;
    document.body.appendChild(wrapper);

    html2pdf().set({
        margin: [15, 15, 15, 15],
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#0f0f13' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    }).from(wrapper).save().then(() => {
        document.body.removeChild(wrapper);
    }).catch(() => document.body.removeChild(wrapper));
}

function escHtml(str) {
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
// ==========================================================================
// 10. APP FORGE — AI Auto-Selects from 500+ Languages, 1000+ Lines/Build
// ==========================================================================

// ── 500+ Language / Framework Pool (fed into AI system prompt) ────────────────
const AF_LANG_POOL = `
WEB FRONTEND:
HTML5/CSS3/Vanilla JS, TypeScript+Vite, React 18, React 19, Next.js 14, Next.js 15, Vue 3, Nuxt 3, Angular 17, Angular 18, Svelte 5, SvelteKit 2, Solid.js, SolidStart, Qwik, Qwik City, Astro 4, Remix 2, Gatsby 5, Preact, Inferno, Mithril.js, Hyperapp, Alpine.js, HTMX, Stimulus, Lit 3, Stencil, Web Components, Marko, Riot.js, Cycle.js, Backbone.js, Ember.js, Knockout.js, AngularJS, Polymer, Aurelia, CoffeeScript, LiveScript, AssemblyScript, Elm, PureScript, ReasonML/ReScript, ClojureScript, Dart+Flutter Web, Blazor WebAssembly, htmx, petite-vue, Unpoly, Turbo/Hotwire

CSS/UI FRAMEWORKS:
Tailwind CSS 3, Tailwind CSS 4, Bootstrap 5, Bulma, Foundation 6, Materialize, Semantic UI, UIKit 3, Milligram, Skeleton, Pure CSS, Spectre.css, Pico CSS, Water.css, Sakura, MVP.css, NES.css, Neumorphic CSS, Glassmorphism CSS, shadcn/ui, Radix UI, Headless UI, Chakra UI v3, Ant Design 5, Material UI v6, Mantine 7, DaisyUI, Flowbite, Naive UI, PrimeVue, Vuetify 3, Quasar 2, Element Plus, Nuxt UI, NextUI, HeroUI, Arco Design, TDesign, Semi Design, Aceternity UI, Magic UI

BACKEND - NODE.JS ECOSYSTEM:
Express.js, Fastify 4, Koa.js, Hapi.js, NestJS 10, Adonis.js 6, Feathers.js, Strapi 5, Sails.js, Loopback 4, Restify, Polka, Micro, Moleculer, Elysia (Bun), Hono (Bun/Deno/Node), Oak (Deno), Fresh (Deno), tRPC, Nitro, h3

BACKEND - PYTHON:
Flask 3, Django 5, FastAPI 0.110, Tornado 6, Starlette, Sanic, Bottle, Falcon 3, CherryPy, Pyramid, Quart, Litestar 2, BlackSheep, Robyn, Masonite, Web2py, TurboGears, Nameko, Django REST Framework, Django Ninja, Strawberry GraphQL+Python, Ariadne+Python

BACKEND - JAVA/KOTLIN/SCALA:
Spring Boot 3, Spring MVC 6, Micronaut 4, Quarkus 3, Vert.x 4, Play Framework 2, Dropwizard 3, Javalin 6, Spark Java, Helidon 4, Grails 6, Ratpack, Kotlin+Ktor 2, Kotlin+Spring Boot, Kotlin+Exposed, Scala+Play, Scala+Akka HTTP, Scala+http4s, Scala+ZIO-HTTP, Scala+Tapir, Clojure+Ring, Clojure+Compojure, Clojure+Pedestal, Clojure+Reitit

BACKEND - GO:
Gin 1.9, Echo v4, Fiber v3, Chi v5, Gorilla Mux, Buffalo, Beego 2, Revel, Iris, Martini, Goji, httprouter, stdlib net/http, go-chi, gorilla/websocket, gRPC+Go

BACKEND - RUST:
Actix-Web 4, Axum 0.7, Rocket 0.5, Warp, Tide, Gotham, Iron, Hyper 1, Salvo, Poem, Viz, Leptos (full-stack), Dioxus (full-stack)

BACKEND - PHP:
Laravel 11, Symfony 7, CodeIgniter 4, Slim 4, Lumen, Yii 2, CakePHP 5, Laminas, Phalcon 5, FuelPHP, Silex, Flight PHP, Leaf PHP, Spiral Framework, Hyperf, Swoole+PHP

BACKEND - RUBY:
Rails 7.2, Sinatra 3, Hanami 2, Roda, Padrino, Cuba, Camping, Scorched, Grape, Trailblazer, Dry-rb

BACKEND - C#/.NET:
ASP.NET Core 8, Minimal API .NET 8, Blazor Server, Nancy, ServiceStack, Carter, Orleans, SignalR

BACKEND - OTHER LANGUAGES:
Elixir+Phoenix 1.7, Elixir+Plug, Elixir+Absinthe GraphQL, Haskell+Servant, Haskell+Yesod, Haskell+Scotty, Haskell+IHP, OCaml+Dream, OCaml+Opium, F#+Giraffe, F#+Saturn, Erlang+Cowboy, Erlang+Chicago Boss, R+Plumber, Perl+Dancer2, Perl+Mojolicious, Perl+Catalyst, Lua+Lapis, Lua+OpenResty/nginx, Crystal+Lucky, Crystal+Kemal, Nim+Jester, Zig+http.zig, Swift+Vapor 4, Swift+Hummingbird, D+Vibe.d, Groovy+Grails, Groovy+Micronaut, Julia+Genie.jl, Raku+Cro

MOBILE:
React Native+Expo SDK 50, React Native CLI, Flutter 3.19, Swift+SwiftUI iOS 17, Swift+UIKit, Objective-C+UIKit, Kotlin+Jetpack Compose, Kotlin+Android SDK, Java+Android, Xamarin.Forms, .NET MAUI, Ionic 7+Capacitor, NativeScript+Angular, NativeScript+Vue, Cordova, Unity (mobile), Godot 4 (mobile), Cocos Creator 3, Corona SDK, Titanium SDK, Lynx (ByteDance)

DESKTOP:
Electron 30, Tauri 2, Wails v3+Go, Qt 6+C++, Qt 6+Python (PyQt6/PySide6), Qt 6+Rust (Qt for Rust), wxWidgets 3.2, GTK4+Python, GTK4+Rust, GTK4+C, WPF+C# .NET 8, WinForms+C# .NET 8, .NET MAUI Desktop, JavaFX 21, Java Swing, Python+Tkinter, Python+CustomTkinter, Python+Dear PyGui, Python+PyQt5, Python+Kivy, Python+Pygame (desktop), Python+wxPython, Avalonia 11, Iced+Rust, egui+Rust, Slint+Rust, Fyne+Go, NeutralinoJS, NodeGUI, Sciter

GAME DEVELOPMENT:
Unity 2023+C#, Godot 4+GDScript, Godot 4+C#, Unreal Engine 5+C++, Unreal+Blueprint, Pygame 2, SFML 2.6+C++, SDL2+C, SDL3+C, LibGDX, MonoGame, Love2D+Lua, Phaser.js 3, Three.js (game), Babylon.js, PlayCanvas, A-Frame (VR), PICO-8, TIC-80, Ren'Py, GDevelop 5, RPG Maker MZ, HaxeFlixel, OpenFL, Raylib 5+C, Cocos Creator, Kaplay.js, kaboom.js

DATA SCIENCE / ML / AI:
Python+Pandas+Matplotlib, Python+NumPy+Scipy, Python+Scikit-learn, Python+TensorFlow 2, Python+PyTorch 2, Python+Keras 3, Python+JAX, Python+XGBoost, Python+LightGBM, Python+CatBoost, Python+Streamlit, Python+Dash+Plotly, Python+Gradio, Python+Panel, Python+Bokeh, Python+Altair, Python+Seaborn, Python+Jupyter, R+ggplot2, R+Shiny, R+Tidyverse, R+plotly, Julia+Plots.jl, Julia+Makie.jl, Julia+Flux.jl, MATLAB, Octave, Wolfram Language, Apache Spark+Scala, PySpark, Dask, Polars, DuckDB+Python, ClickHouse, Observable Plot, Vega-Lite, D3.js, Recharts, Chart.js, ECharts, ApexCharts

CLI / SCRIPTING / AUTOMATION:
Python+Click, Python+Typer, Python+argparse, Python+Rich, Node.js+Commander, Node.js+Inquirer, Go+Cobra, Rust+Clap, Rust+dialoguer, Bash/Shell scripts, Zsh scripts, Fish shell, PowerShell 7, Perl scripts, Ruby scripts, Lua scripts, Deno scripts, Bun scripts, AWK, Sed, TCL, Groovy scripts, Janet, Fennel

SYSTEMS / LOW-LEVEL:
C17, C23, C++20, C++23, C++26, Rust 2024, Zig 0.12, Nim 2, D lang, V lang (vlang), Carbon, Odin, Beef, Hare, Ada 2022, COBOL, Fortran 2023, Assembly x86-64 (NASM/GAS), Assembly ARM64, RISC-V assembly, WebAssembly (WAT), WASI, mbed C++ (embedded)

DATABASE / ORM / QUERY:
Pure SQL+SQLite, SQL+PostgreSQL+psycopg3, SQL+MySQL, SQL+MariaDB, MongoDB+Mongoose, MongoDB+PyMongo, Redis+ioredis, Cassandra CQL, DynamoDB+AWS SDK, Apache Kafka, RabbitMQ, Prisma ORM, Drizzle ORM, TypeORM, Sequelize, Knex.js, SQLAlchemy 2+Python, Alembic, Tortoise ORM, Peewee, Django ORM, ActiveRecord+Ruby, Hibernate+Java, GORM+Go, sqlx+Rust, SeaORM+Rust, Diesel+Rust, Ecto+Elixir, Slick+Scala

DEVOPS / INFRASTRUCTURE / CONFIG:
Docker+Dockerfile, Docker Compose, Kubernetes YAML, Terraform HCL, Pulumi+TypeScript, AWS CDK+TypeScript, AWS CDK+Python, Ansible playbooks, Helm Charts, GitHub Actions YAML, GitLab CI YAML, CircleCI, Jenkins, Serverless Framework, OpenTofu, Packer, Vagrant, Nix, NixOS configuration

BLOCKCHAIN / WEB3:
Solidity+Hardhat, Solidity+Foundry, Solidity+Truffle, Rust+Anchor (Solana), Move (Aptos), Move (Sui), Vyper, Cairo (StarkNet), Ink! (Substrate/Polkadot), web3.js, ethers.js v6, viem, wagmi, Scaffold-ETH

CREATIVE / SPECIALIZED:
Processing 4+Java, p5.js, openFrameworks+C++, Cinder+C++, D3.js (data viz), Observable Framework, Vega-Lite, Three.js (3D), Babylon.js (3D), GLSL shaders, WGSL (WebGPU), OpenGL 4+C++, Vulkan+C++, WebGPU+TypeScript, Metal+Swift, Tone.js (audio), Howler.js, Web Audio API, TensorFlow.js, ONNX.js, MediaPipe+JS, AR.js, mind-ar.js, Zdog, PixiJS, Konva.js, Fabric.js

EDUCATIONAL / ESOTERIC:
Scratch 3, MIT App Inventor, Logo, Prolog, Mercury, Curry, Oz/Mozart, Smalltalk, Pharo, Squeak, Self, Io, Factor, Forth, APL, J, K, Q, BQN, Uiua, Brainfuck (yes), Befunge, Malbolge, Shakespeare, Chef, LOLCODE, Piet
`;

// State
let afState = {
    chosenLang:  null,
    chosenStack: null,
    isWebApp:    false,
    langId:      'html',
    files:       [],
    currentFile: null,
    previewHtml: null,
    isBuilding:  false,
    hasApp:      false,
};

// ── Open / Close ──────────────────────────────────────────────────────────────
function openAppForge() {
    document.getElementById('appForge').classList.add('active');
    playSound('slide');
    setTimeout(() => document.getElementById('af-desc')?.focus(), 180);
}

function closeAppForge() {
    document.getElementById('appForge').classList.remove('active');
    playSound('slide');
}

// ── Quick prompt chips ────────────────────────────────────────────────────────
function afQuickPrompt(text) {
    const el = document.getElementById('af-desc');
    if (el) { el.value = text; el.focus(); }
    playSound('click');
}

// ── Tab / view switching ──────────────────────────────────────────────────────
function afSwitchView(view) {
    const previewPane = document.getElementById('af-preview-pane');
    const codePane    = document.getElementById('af-code-pane');
    const tabPreview  = document.getElementById('af-tab-preview');
    const tabCode     = document.getElementById('af-tab-code');

    if (view === 'preview') {
        previewPane.style.display = 'flex';
        codePane.style.display    = 'none';
        tabPreview.classList.add('active');
        tabCode.classList.remove('active');
    } else {
        previewPane.style.display = 'none';
        codePane.style.display    = 'flex';
        tabPreview.classList.remove('active');
        tabCode.classList.add('active');
        const codeEl = document.getElementById('af-code-view');
        if (window.Prism && codeEl) Prism.highlightElement(codeEl);
    }
    playSound('click');
}

// ── File tabs ─────────────────────────────────────────────────────────────────
function afRenderFileTabs(files) {
    const container = document.getElementById('af-file-tabs');
    const divider   = document.getElementById('af-tab-divider');
    if (!container) return;
    container.innerHTML = '';
    if (!files.length) { if (divider) divider.style.display = 'none'; return; }
    if (divider) divider.style.display = 'block';

    const extIcon = { html:'fab fa-html5', css:'fab fa-css3-alt', js:'fab fa-js',
        jsx:'fab fa-react', tsx:'fab fa-react', ts:'fas fa-code', py:'fab fa-python',
        json:'fas fa-code', md:'fab fa-markdown', dart:'fas fa-code',
        go:'fas fa-code', rs:'fas fa-code', rb:'fas fa-gem',
        php:'fab fa-php', java:'fab fa-java', cs:'fas fa-code',
        vue:'fab fa-vuejs', svelte:'fas fa-code', yaml:'fas fa-file-code',
        toml:'fas fa-file-code', sh:'fas fa-terminal', sql:'fas fa-database' };

    files.forEach((f, i) => {
        const btn = document.createElement('button');
        btn.className = 'af-file-tab' + (i === 0 ? ' active' : '');
        btn.dataset.filename = f.name;
        const ext  = f.name.split('.').pop().toLowerCase();
        const icon = extIcon[ext] || 'fas fa-file-code';
        btn.innerHTML = `<i class="${icon}"></i> ${f.name}`;
        btn.onclick   = () => afShowFile(f.name);
        container.appendChild(btn);
    });
}

function afShowFile(filename) {
    const file = afState.files.find(f => f.name === filename);
    if (!file) return;
    afState.currentFile = filename;

    document.querySelectorAll('.af-file-tab')
        .forEach(t => t.classList.toggle('active', t.dataset.filename === filename));

    const codeEl = document.getElementById('af-code-view');
    if (codeEl) {
        codeEl.textContent = file.content;
        codeEl.className   = 'language-' + (file.lang || 'javascript');
        if (window.Prism) Prism.highlightElement(codeEl);
    }
    afSwitchView('code');
}

// ── Log helpers ───────────────────────────────────────────────────────────────
function afLog(msg, type = 'system') {
    const log = document.getElementById('af-log');
    if (!log) return;
    const el = document.createElement('div');
    el.className   = `af-log-entry ${type}`;
    el.textContent = msg;
    log.appendChild(el);
    log.scrollTop  = log.scrollHeight;
}

// ── Preview ───────────────────────────────────────────────────────────────────
function afRenderPreview(html) {
    const iframe    = document.getElementById('af-iframe');
    const empty     = document.getElementById('af-empty-state');
    const noPreview = document.getElementById('af-no-preview');
    if (!iframe) return;
    empty.style.display     = 'none';
    noPreview.style.display = 'none';
    iframe.style.display    = 'block';
    const blob = new Blob([html], { type: 'text/html' });
    iframe.src = URL.createObjectURL(blob);
    afState.previewHtml = html;
    document.getElementById('af-open-btn').disabled = false;
}

function afShowNoPreview() {
    document.getElementById('af-empty-state').style.display = 'none';
    document.getElementById('af-iframe').style.display      = 'none';
    document.getElementById('af-no-preview').style.display  = 'flex';
    afSwitchView('code');
}

// ── Show chosen language card ─────────────────────────────────────────────────
function afShowChosenLang(lang, stack, reasoning) {
    const wrap = document.getElementById('af-chosen-wrap');
    const card = document.getElementById('af-chosen-card');
    const badge= document.getElementById('af-fw-badge');
    const live = document.getElementById('af-live-badge');
    if (!wrap || !card) return;

    card.innerHTML = `
        <i class="fas fa-code-branch"></i>
        <div>
            <div><strong>${lang}</strong>${stack && stack !== lang ? ` · <span style="color:#4a6a5a">${stack}</span>` : ''}</div>
            ${reasoning ? `<div class="af-chosen-reason">${reasoning}</div>` : ''}
        </div>`;
    wrap.style.display = 'block';
    if (badge) badge.textContent = lang;
    if (live)  live.style.display = afState.isWebApp ? 'inline-flex' : 'none';
}

// ── BUILD APP — main function ─────────────────────────────────────────────────
async function buildApp() {
    const desc = document.getElementById('af-desc')?.value.trim();
    if (!desc) {
        const el = document.getElementById('af-desc');
        if (el) { el.style.borderColor='#e74c3c'; setTimeout(()=>el.style.borderColor='',1500); }
        return;
    }

    // ── Rate limit check ──────────────────────────────────────────────────────
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const hint   = document.getElementById('af-lang-hint')?.value.trim() || '';
    const btn    = document.getElementById('af-build-btn');
    const origBtnHtml = btn.innerHTML;

    afState.isBuilding = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI IS CODING...';
    btn.disabled  = true;

    // Reset UI
    document.getElementById('af-log').innerHTML = '';
    document.getElementById('af-file-tabs').innerHTML = '';
    document.getElementById('af-tab-divider').style.display = 'none';
    document.getElementById('af-iframe').style.display      = 'none';
    document.getElementById('af-empty-state').style.display = 'flex';
    document.getElementById('af-no-preview').style.display  = 'none';
    document.getElementById('af-chosen-wrap').style.display = 'none';

    afLog('⚡ Analyzing topic & selecting best language…', 'system');
    afLog('📐 Generating 1000+ lines of production code…', 'system');

    const systemPrompt = afBuildSystemPrompt(hint);

    try {
        const res  = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:generateContent?key=${API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: desc }] }],
                    system_instruction: { parts: { text: systemPrompt } },
                    generationConfig: {
                        temperature: 0.85,
                        maxOutputTokens: 65536   // max tokens — enables 1000+ lines
                    }
                })
            }
        );
        const data = await res.json();
        if (data.error) throw new Error(data.error.message);

        let raw = data.candidates[0].content.parts[0].text.trim();
        raw = raw.replace(/^```[\w]*\n?/gm, '').replace(/```$/gm, '').trim();

        const appData = JSON.parse(raw);
        if (!appData.files?.length) throw new Error('AI returned no files');

        // Store state
        afState.chosenLang  = appData.chosen_language  || 'Unknown';
        afState.chosenStack = appData.chosen_stack     || appData.chosen_language;
        afState.isWebApp    = !!appData.is_web_preview;
        afState.langId      = appData.language_id      || 'javascript';
        afState.files       = appData.files;
        afState.currentFile = appData.files[0].name;
        afState.hasApp      = true;

        // Show chosen language
        afShowChosenLang(afState.chosenLang, afState.chosenStack, appData.reasoning);

        // Count total lines
        const totalLines = appData.files.reduce((sum, f) => sum + (f.content.split('\n').length), 0);
        afLog(`✅ Chose: ${afState.chosenLang}`, 'success');
        afLog(`📊 ${appData.files.length} file(s) · ${totalLines.toLocaleString()} lines generated`, 'ai');
        if (appData.run_instructions) afLog(`▶ ${appData.run_instructions}`, 'ai');

        // Render
        if (afState.isWebApp && appData.preview_html) {
            afRenderPreview(appData.preview_html);
            afRenderFileTabs(appData.files);
            afSwitchView('preview');
        } else {
            afRenderFileTabs(appData.files);
            afShowFile(appData.files[0].name);
            afShowNoPreview();
        }

        // Enable controls
        document.getElementById('af-dl-btn').disabled             = false;
        document.getElementById('af-refine-row').style.display    = 'flex';
        document.getElementById('af-refine-send').disabled        = false;

        playSound('receive');
        appendMessage('bot',
            `🚀 **App Forge built:** \`${appData.app_name}\`\n` +
            `**Language:** ${afState.chosenLang} · **${totalLines.toLocaleString()} lines** across ${appData.files.length} file(s)\n` +
            `> ${appData.reasoning || ''}`
        );

    } catch (e) {
        afLog(`❌ Build failed: ${e.message}`, 'error');
        document.getElementById('af-empty-state').style.display = 'flex';
    } finally {
        btn.innerHTML  = '<i class="fas fa-hammer"></i> REBUILD';
        btn.disabled   = false;
        afState.isBuilding = false;
    }
}

// ── REFINE ────────────────────────────────────────────────────────────────────
async function refineApp() {
    if (!afState.hasApp) return;
    const input   = document.getElementById('af-refine-input');
    const request = input?.value.trim();
    if (!request) return;

    // ── Rate limit check ──────────────────────────────────────────────────────
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const sendBtn = document.getElementById('af-refine-send');
    sendBtn.disabled = true;
    input.value = '';
    afLog(`You: ${request}`, 'user');
    afLog('Refining…', 'system');

    const currentCode = afState.isWebApp
        ? afState.files[0]?.content || ''
        : JSON.stringify({ files: afState.files.map(f => ({ name: f.name, lang: f.lang, content: f.content.substring(0, 8000) })) }, null, 2);

    const systemPrompt = afState.isWebApp
        ? `You are an expert ${afState.chosenLang} developer refining an existing app.
CURRENT CODE (single self-contained HTML file):
${currentCode.substring(0, 30000)}

USER CHANGE REQUEST: "${request}"

RULES:
- Return ONLY the complete updated HTML file. Nothing else. No fences. Start with <!DOCTYPE html>
- Keep ALL existing features. Only add/change what was requested.
- Maintain or improve the visual quality.
- MINIMUM 1000 LINES total in the output.
- NO placeholders, no TODOs, no abbreviated sections.`
        : `You are an expert ${afState.chosenLang} developer refining an existing app.
CURRENT FILES: ${currentCode.substring(0, 25000)}
USER CHANGE REQUEST: "${request}"
Return the SAME JSON structure with updated files. No fences. No prose.
MINIMUM 1000 LINES total across all files.`;

    try {
        const res  = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:generateContent?key=${API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: request }] }],
                    system_instruction: { parts: { text: systemPrompt } },
                    generationConfig: { temperature: 0.7, maxOutputTokens: 65536 }
                })
            }
        );
        const data = await res.json();
        if (data.error) throw new Error(data.error.message);

        let raw = data.candidates[0].content.parts[0].text.trim();

        if (afState.isWebApp) {
            raw = raw.replace(/^```html\n?/i,'').replace(/^```\n?/,'').replace(/\n?```$/,'').trim();
            afState.files = [{ name:'index.html', lang:'html', content: raw }];
            afRenderPreview(raw);
            afRenderFileTabs(afState.files);
        } else {
            raw = raw.replace(/^```[\w]*\n?/gm,'').replace(/```$/gm,'').trim();
            const updated = JSON.parse(raw);
            afState.files = updated.files;
            afRenderFileTabs(updated.files);
            afShowFile(updated.files[0].name);
        }

        const lines = afState.files.reduce((s,f) => s + f.content.split('\n').length, 0);
        afLog(`✅ Refined · ${lines.toLocaleString()} lines`, 'success');
        playSound('receive');

    } catch (e) {
        afLog(`❌ Refine failed: ${e.message}`, 'error');
    } finally {
        sendBtn.disabled = false;
    }
}

// ── Download ZIP ──────────────────────────────────────────────────────────────
async function downloadAppZip() {
    if (!afState.files.length) return;
    if (typeof JSZip === 'undefined') { alert('JSZip not loaded yet.'); return; }

    const appName = (document.getElementById('af-desc')?.value.trim()
        .substring(0,30).replace(/[^a-z0-9]/gi,'_').toLowerCase()) || 'app';
    const zip    = new JSZip();
    const folder = zip.folder(appName);

    afState.files.forEach(f => folder.file(f.name, f.content));

    const readme = [
        `# ${appName}`,
        `\nGenerated by **Harieshwar AI Titanium — App Forge**`,
        `\n**Language/Stack:** ${afState.chosenStack || afState.chosenLang}`,
        `**Date:** ${new Date().toLocaleString()}`,
        `**Total lines:** ${afState.files.reduce((s,f)=>s+f.content.split('\n').length,0).toLocaleString()}`,
        `\n## Files\n${afState.files.map(f=>`- \`${f.name}\``).join('\n')}`,
    ].join('\n');
    folder.file('README.md', readme);

    const blob = await zip.generateAsync({ type:'blob', compression:'DEFLATE' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `${appName}.zip`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    afLog(`📦 Downloaded ${appName}.zip`, 'success');
    playSound('receive');
}

// ── Open in new tab ───────────────────────────────────────────────────────────
function afOpenInNewTab() {
    if (!afState.previewHtml) return;
    const blob = new Blob([afState.previewHtml], { type:'text/html' });
    window.open(URL.createObjectURL(blob), '_blank');
}

// ── Master system prompt ──────────────────────────────────────────────────────
function afBuildSystemPrompt(hint) {
    const hintLine = hint
        ? `\nUSER LANGUAGE PREFERENCE: "${hint}" — try to honor this unless completely unsuitable.`
        : '\nNo language preference — choose the absolute best option.';

    return `You are a world-class software architect and senior full-stack engineer. Analyze the user's app description, choose the best language/framework, and build a complete production-quality app.

STEP 1 — CHOOSE the best language/framework from this comprehensive list:
${AF_LANG_POOL}
${hintLine}

SELECTION RULES:
- Web UI apps (todo, dashboard, game, tool) → prefer React/Vue/Vanilla JS so live preview works in browser
- Data visualization → D3.js, Chart.js, or Plotly
- APIs/microservices → FastAPI, Express, Gin, or Axum
- Mobile → Flutter or React Native  
- Desktop GUI → Tauri, Electron, or PyQt6
- CLI tools → Python+Typer, Go+Cobra, or Rust+Clap
- Games → Phaser.js (web) or Pygame
- ML/Data science → Python with relevant libraries
- Systems → Rust, Go, or C++
- Blockchain → Solidity+Hardhat

STEP 2 — BUILD the app. Return ONLY this JSON (no markdown fences, no extra text):
{
  "app_name": "Descriptive App Name",
  "chosen_language": "e.g. React 18 + TypeScript",
  "chosen_stack": "Full stack e.g. React 18 + TypeScript + Tailwind CSS + localStorage",
  "is_web_preview": true or false,
  "language_id": "html or react or vue or python or node or go or rust or flutter or generic",
  "reasoning": "2 sentences explaining exactly why this stack was chosen for this use case",
  "files": [
    { "name": "index.html", "lang": "html", "content": "COMPLETE FILE — no placeholders" },
    { "name": "style.css",  "lang": "css",  "content": "COMPLETE FILE — no placeholders" }
  ],
  "preview_html": "ONLY include if is_web_preview=true — complete self-contained single HTML file that runs in an iframe with ALL CSS in <style> and ALL JS in <script> tags",
  "run_instructions": "Exact terminal commands to install deps and run the app"
}

═══════════════════════════════════════════════════
  🚨 MANDATORY: MINIMUM 1000 LINES OF CODE 🚨
═══════════════════════════════════════════════════
These are HARD requirements — violating them means failure:

✅ MINIMUM 1000 LINES TOTAL across all files (count every line: code, HTML, CSS, blank, comments)
✅ Write EVERY function completely — no stubs, no "// rest of implementation here"
✅ Write EVERY component completely — no placeholders, no "add more here"
✅ Write EVERY CSS rule completely — style every element, no shortcuts
✅ FULL error handling and input validation throughout
✅ ALL features the user describes must be FULLY working, not mocked
✅ Data persistence (localStorage, in-memory, or file-based)
✅ Beautiful, polished, professional UI (if applicable)
✅ Smooth animations and transitions
✅ Mobile responsive design
✅ Comprehensive code comments explaining logic
✅ Multiple clearly separated sections/modules

If you write less than 1000 lines, the output is considered INCOMPLETE and WRONG.
Write more. Be comprehensive. Leave nothing out.`;
}



// ==========================================================================
// 11. PLANS & PRICING SYSTEM — Auto Country + Currency Detection
// ==========================================================================

const PLANS_BASE_USD = { basic: 20, unlimited: 50 };

// Comprehensive currency map — covers every country
const COUNTRY_CURRENCY = {
    // Americas
    US:'USD',CA:'CAD',MX:'MXN',BR:'BRL',AR:'ARS',CO:'COP',CL:'CLP',PE:'PEN',
    VE:'VES',EC:'USD',BO:'BOB',PY:'PYG',UY:'UYU',GY:'GYD',SR:'SRD',
    // Europe
    GB:'GBP',DE:'EUR',FR:'EUR',IT:'EUR',ES:'EUR',PT:'EUR',NL:'EUR',BE:'EUR',
    AT:'EUR',IE:'EUR',FI:'EUR',GR:'EUR',LU:'EUR',MT:'EUR',CY:'EUR',SK:'EUR',
    SI:'EUR',EE:'EUR',LV:'EUR',LT:'EUR',CH:'CHF',NO:'NOK',SE:'SEK',DK:'DKK',
    PL:'PLN',CZ:'CZK',HU:'HUF',RO:'RON',BG:'BGN',HR:'HRK',RS:'RSD',
    UA:'UAH',TR:'TRY',RU:'RUB',BY:'BYR',IS:'ISK',AL:'ALL',BA:'BAM',
    // Asia
    CN:'CNY',JP:'JPY',KR:'KRW',IN:'INR',ID:'IDR',MY:'MYR',SG:'SGD',
    TH:'THB',VN:'VND',PH:'PHP',BD:'BDT',PK:'PKR',LK:'LKR',NP:'NPR',
    MM:'MMK',KH:'KHR',LA:'LAK',BN:'BND',TW:'TWD',HK:'HKD',MO:'MOP',
    MN:'MNT',KZ:'KZT',UZ:'UZS',AZ:'AZN',GE:'GEL',AM:'AMD',
    // Middle East
    AE:'AED',SA:'SAR',QA:'QAR',KW:'KWD',BH:'BHD',OM:'OMR',JO:'JOD',
    IL:'ILS',LB:'LBP',IQ:'IQD',IR:'IRR',YE:'YER',SY:'SYP',
    // Africa
    ZA:'ZAR',NG:'NGN',EG:'EGP',KE:'KES',GH:'GHS',ET:'ETB',TZ:'TZS',
    UG:'UGX',RW:'RWF',CM:'XAF',CI:'XOF',SN:'XOF',MA:'MAD',DZ:'DZD',
    TN:'TND',LY:'LYD',SD:'SDG',MZ:'MZN',ZM:'ZMW',ZW:'ZWL',
    // Oceania
    AU:'AUD',NZ:'NZD',PG:'PGK',FJ:'FJD',SB:'SBD',VU:'VUV',WS:'WST',
};

// Currency display config
const CURRENCY_CONFIG = {
    USD:{ sym:'$',   name:'US Dollar',    flag:'🇺🇸' },
    EUR:{ sym:'€',   name:'Euro',         flag:'🇪🇺' },
    GBP:{ sym:'£',   name:'British Pound',flag:'🇬🇧' },
    INR:{ sym:'₹',   name:'Indian Rupee', flag:'🇮🇳' },
    MYR:{ sym:'RM',  name:'Malaysian Ringgit',flag:'🇲🇾' },
    SGD:{ sym:'S$',  name:'Singapore Dollar',flag:'🇸🇬' },
    AUD:{ sym:'A$',  name:'Australian Dollar',flag:'🇦🇺' },
    CAD:{ sym:'C$',  name:'Canadian Dollar',flag:'🇨🇦' },
    JPY:{ sym:'¥',   name:'Japanese Yen', flag:'🇯🇵' },
    CNY:{ sym:'¥',   name:'Chinese Yuan', flag:'🇨🇳' },
    KRW:{ sym:'₩',   name:'Korean Won',   flag:'🇰🇷' },
    BRL:{ sym:'R$',  name:'Brazilian Real',flag:'🇧🇷' },
    MXN:{ sym:'$',   name:'Mexican Peso', flag:'🇲🇽' },
    IDR:{ sym:'Rp',  name:'Indonesian Rupiah',flag:'🇮🇩' },
    THB:{ sym:'฿',   name:'Thai Baht',    flag:'🇹🇭' },
    PHP:{ sym:'₱',   name:'Philippine Peso',flag:'🇵🇭' },
    VND:{ sym:'₫',   name:'Vietnamese Dong',flag:'🇻🇳' },
    PKR:{ sym:'₨',   name:'Pakistani Rupee',flag:'🇵🇰' },
    BDT:{ sym:'৳',   name:'Bangladeshi Taka',flag:'🇧🇩' },
    SAR:{ sym:'﷼',   name:'Saudi Riyal',  flag:'🇸🇦' },
    AED:{ sym:'د.إ', name:'UAE Dirham',   flag:'🇦🇪' },
    ZAR:{ sym:'R',   name:'South African Rand',flag:'🇿🇦' },
    NGN:{ sym:'₦',   name:'Nigerian Naira',flag:'🇳🇬' },
    EGP:{ sym:'E£',  name:'Egyptian Pound',flag:'🇪🇬' },
    TRY:{ sym:'₺',   name:'Turkish Lira', flag:'🇹🇷' },
    RUB:{ sym:'₽',   name:'Russian Ruble',flag:'🇷🇺' },
    CHF:{ sym:'Fr',  name:'Swiss Franc',  flag:'🇨🇭' },
    NOK:{ sym:'kr',  name:'Norwegian Krone',flag:'🇳🇴' },
    SEK:{ sym:'kr',  name:'Swedish Krona',flag:'🇸🇪' },
    DKK:{ sym:'kr',  name:'Danish Krone', flag:'🇩🇰' },
    PLN:{ sym:'zł',  name:'Polish Zloty', flag:'🇵🇱' },
    HUF:{ sym:'Ft',  name:'Hungarian Forint',flag:'🇭🇺' },
    CZK:{ sym:'Kč',  name:'Czech Koruna', flag:'🇨🇿' },
    NZD:{ sym:'$',   name:'New Zealand Dollar',flag:'🇳🇿' },
    HKD:{ sym:'HK$', name:'Hong Kong Dollar',flag:'🇭🇰' },
    TWD:{ sym:'NT$', name:'Taiwan Dollar',flag:'🇹🇼' },
    KES:{ sym:'KSh', name:'Kenyan Shilling',flag:'🇰🇪' },
    GHS:{ sym:'₵',   name:'Ghanaian Cedi',flag:'🇬🇭' },
    MAD:{ sym:'MAD', name:'Moroccan Dirham',flag:'🇲🇦' },
    KWD:{ sym:'KD',  name:'Kuwaiti Dinar',flag:'🇰🇼' },
    QAR:{ sym:'QR',  name:'Qatari Riyal', flag:'🇶🇦' },
    ILS:{ sym:'₪',   name:'Israeli Shekel',flag:'🇮🇱' },
    UAH:{ sym:'₴',   name:'Ukrainian Hryvnia',flag:'🇺🇦' },
    COP:{ sym:'$',   name:'Colombian Peso',flag:'🇨🇴' },
    CLP:{ sym:'$',   name:'Chilean Peso', flag:'🇨🇱' },
    ARS:{ sym:'$',   name:'Argentine Peso',flag:'🇦🇷' },
};

let plansState = {
    currency: 'USD',
    country:  'US',
    countryName: 'United States',
    flag: '🌐',
    rates: {},
    currentPlan: localStorage.getItem('titanium_plan') || 'free',
    loaded: false,
};

// ==========================================================================
// RATE LIMITER — Free: 10 req/3h · Basic: 60 req/1h · Unlimited: ∞
// ==========================================================================
const RATE_LIMITS = {
    free:      { max: 10,  windowMs: 3 * 60 * 60 * 1000, label: '10 requests per 3 hours' },
    basic:     { max: 60,  windowMs: 1 * 60 * 60 * 1000, label: '60 requests per hour'     },
    unlimited: { max: Infinity, windowMs: 0,              label: 'Unlimited'                },
};

function getRateLimitKey() {
    const plan   = plansState.currentPlan || 'free';
    const window = RATE_LIMITS[plan].windowMs;
    const bucket = window > 0 ? Math.floor(Date.now() / window) : 0;
    return `rl_${plan}_${bucket}`;
}

function checkRateLimit() {
    const plan  = plansState.currentPlan || 'free';
    const cfg   = RATE_LIMITS[plan];
    if (cfg.max === Infinity) return { allowed: true };

    const key   = getRateLimitKey();
    const used  = parseInt(localStorage.getItem(key) || '0');
    const left  = cfg.max - used;
    const reset = cfg.windowMs - (Date.now() % cfg.windowMs);

    if (used >= cfg.max) {
        return { allowed: false, used, max: cfg.max, left: 0, reset, plan, label: cfg.label };
    }
    return { allowed: true, used, max: cfg.max, left: left - 1, reset, plan };
}

function consumeRequest() {
    const plan = plansState.currentPlan || 'free';
    const cfg  = RATE_LIMITS[plan];
    if (cfg.max === Infinity) return;
    const key  = getRateLimitKey();
    const used = parseInt(localStorage.getItem(key) || '0');
    localStorage.setItem(key, used + 1);
    updateRateBadge();
}

function updateRateBadge() {
    const plan = plansState.currentPlan || 'free';
    const cfg  = RATE_LIMITS[plan];
    const el   = document.getElementById('rateBadge');
    if (!el) return;

    if (cfg.max === Infinity) {
        el.textContent = '∞ Unlimited';
        el.className   = 'rate-badge rate-badge-unlimited';
        return;
    }

    const key  = getRateLimitKey();
    const used = parseInt(localStorage.getItem(key) || '0');
    const left = Math.max(0, cfg.max - used);
    const pct  = left / cfg.max;

    el.textContent = `${left}/${cfg.max} left`;
    el.className   = `rate-badge ${pct > 0.4 ? 'rate-badge-ok' : pct > 0.15 ? 'rate-badge-warn' : 'rate-badge-low'}`;
}

function showRateLimitBlock(info) {
    const mins = Math.ceil(info.reset / 60000);
    const hrs  = Math.floor(mins / 60);
    const rem  = mins % 60;
    const timeStr = hrs > 0 ? `${hrs}h ${rem}m` : `${mins}m`;

    const upgradeHint = info.plan === 'free'
        ? `\n\n⚡ **Upgrade to Basic** for 60 requests/hour, or 👑 **Unlimited** for no limits — open plans from the menu.`
        : `\n\n👑 **Upgrade to Unlimited** for zero limits.`;

    appendMessage('bot',
        `### 🚫 Rate Limit Reached\n\n` +
        `You've used all **${info.max} requests** on the **${info.plan.charAt(0).toUpperCase()+info.plan.slice(1)} plan** ` +
        `(${info.label}).\n\n` +
        `⏱ Resets in **${timeStr}**` +
        upgradeHint
    );
    playSound('click');
}

// ── Open / Close ──────────────────────────────────────────────────────────────
async function openPlansModal() {
    document.getElementById('plansModal').classList.add('active');
    playSound('slide');
    updatePlanUI();
    if (!plansState.loaded) await loadLocationAndRates();
}

function closePlansModal() {
    document.getElementById('plansModal')?.classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const m = document.getElementById('plansModal');
    if (m && e.target === m) closePlansModal();
});

// ── Load location then exchange rates (3 fallback APIs) ───────────────────────
async function loadLocationAndRates() {
    // ── Step 1: Detect country — try 3 geo APIs ───────────────────────────────
    let countryCode = 'US', countryName = 'United States';
    const geoApis = [
        () => fetch('https://ipapi.co/json/').then(r=>r.json()).then(d=>({ code: d.country_code, name: d.country_name })),
        () => fetch('https://ip-api.com/json/?fields=countryCode,country').then(r=>r.json()).then(d=>({ code: d.countryCode, name: d.country })),
        () => fetch('https://ipwho.is/').then(r=>r.json()).then(d=>({ code: d.country_code, name: d.country })),
    ];

    for (const api of geoApis) {
        try {
            const geo = await api();
            if (geo.code && geo.code.length === 2) {
                countryCode = geo.code.toUpperCase();
                countryName = geo.name || countryCode;
                break;
            }
        } catch(e) { /* try next */ }
    }

    plansState.country     = countryCode;
    plansState.countryName = countryName;
    plansState.currency    = COUNTRY_CURRENCY[countryCode] || 'USD';

    const cfg = CURRENCY_CONFIG[plansState.currency] || CURRENCY_CONFIG['USD'];
    plansState.flag = cfg.flag || '🌐';

    const locEl = document.getElementById('plansLocationLine');
    if (locEl) locEl.innerHTML = `${cfg.flag} ${countryName} · ${plansState.currency} — ${cfg.name}`;

    if (plansState.currency === 'USD') {
        plansState.loaded = true;
        renderPrices(1, 'USD');
        return;
    }

    // ── Step 2: Get live exchange rate — try 3 rate APIs ─────────────────────
    const cur  = plansState.currency;
    let rate   = null;

    const rateApis = [
        // Frankfurter (ECB data, very reliable)
        async () => {
            const r = await fetch(`https://api.frankfurter.app/latest?from=USD&to=${cur}`);
            const d = await r.json();
            if (d.rates?.[cur]) return d.rates[cur];
            throw new Error('no rate');
        },
        // ExchangeRate-API open (no key needed for latest)
        async () => {
            const r = await fetch(`https://open.er-api.com/v6/latest/USD`);
            const d = await r.json();
            if (d.rates?.[cur]) return d.rates[cur];
            throw new Error('no rate');
        },
        // Fixer.io free (limited but available)
        async () => {
            const r = await fetch(`https://api.fxratesapi.com/latest?base=USD&currencies=${cur}`);
            const d = await r.json();
            if (d.rates?.[cur]) return d.rates[cur];
            throw new Error('no rate');
        },
    ];

    for (const api of rateApis) {
        try {
            rate = await api();
            if (rate && rate > 0) break;
        } catch(e) { /* try next */ }
    }

    // Ultimate fallback: hardcoded approximate rates for most common currencies
    if (!rate) {
        const fallbackRates = {
            MYR:4.72, SGD:1.35, INR:83.5, IDR:15700, THB:35.5, PHP:57.5,
            VND:24500, BDT:110, PKR:278, LKR:325, NPR:133, CNY:7.25,
            JPY:149, KRW:1330, TWD:32, HKD:7.82, AUD:1.55, NZD:1.65,
            CAD:1.37, GBP:0.79, EUR:0.92, CHF:0.91, NOK:10.6, SEK:10.5,
            DKK:6.92, PLN:4.05, CZK:23.4, HUF:363, RON:4.6, TRY:32,
            RUB:92, UAH:38, BRL:5.05, MXN:17.2, ARS:870, COP:3950,
            CLP:960, PEN:3.7, ZAR:18.8, NGN:1550, EGP:49, KES:130,
            GHS:14.5, MAD:10.1, TND:3.12, DZD:135, SAR:3.75, AED:3.67,
            KWD:0.307, QAR:3.64, BHD:0.376, OMR:0.385, ILS:3.72,
        };
        rate = fallbackRates[cur] || 1;
    }

    plansState.rates[cur] = rate;
    plansState.loaded = true;

    // Show rate note
    const rateNote = document.getElementById('plansRateNote');
    if (rateNote) rateNote.textContent = `Live rate: 1 USD = ${rate.toFixed ? rate.toFixed(4) : rate} ${cur}`;

    renderPrices(rate, cur);
}

// ── Render prices ─────────────────────────────────────────────────────────────
function renderPrices(rate, currency) {
    const cfg = CURRENCY_CONFIG[currency] || { sym:'$' };
    const sym = cfg.sym;

    const fmt = (usd) => {
        const local = usd * rate;
        // Round nicely based on magnitude
        let rounded;
        if (local < 10)       rounded = Math.round(local * 10) / 10;
        else if (local < 100) rounded = Math.round(local);
        else if (local < 1000)rounded = Math.round(local / 5) * 5;
        else                   rounded = Math.round(local / 50) * 50;
        return rounded.toLocaleString();
    };

    // Free
    document.getElementById('freeSym').textContent   = '';
    document.getElementById('freePrice').textContent = 'FREE';

    // Basic ($20)
    document.getElementById('basicSym').textContent   = sym;
    document.getElementById('basicPrice').textContent = fmt(PLANS_BASE_USD.basic);
    document.getElementById('basicUSD').textContent   =
        currency === 'USD' ? '' : `≈ $${PLANS_BASE_USD.basic} USD`;

    // Unlimited ($50)
    document.getElementById('unlimSym').textContent   = sym;
    document.getElementById('unlimPrice').textContent = fmt(PLANS_BASE_USD.unlimited);
    document.getElementById('unlimUSD').textContent   =
        currency === 'USD' ? '' : `≈ $${PLANS_BASE_USD.unlimited} USD`;

    // Rate note
    if (currency !== 'USD') {
        document.getElementById('plansRateNote').textContent =
            `1 USD = ${rate.toFixed(2)} ${currency}`;
    }
}

// ── Update UI based on current plan ──────────────────────────────────────────
function updatePlanUI() {
    const plan   = plansState.currentPlan;
    const user   = window._currentUser;
    const badge  = document.getElementById('planBadge');
    const label  = document.getElementById('planBadgeLabel');
    const curLabel = document.getElementById('plansCurrentLabel');

    // ── Badge in header ───────────────────────────────────────────────────────
    const badgeCfg = {
        free:      { label:'FREE',      cls:'plan-badge-free'      },
        basic:     { label:'BASIC ⚡',  cls:'plan-badge-basic'     },
        unlimited: { label:'UNLIMITED', cls:'plan-badge-unlimited' },
    }[plan] || { label:'FREE', cls:'plan-badge-free' };

    if (label)  label.textContent  = badgeCfg.label;
    if (badge)  badge.className    = `plan-badge ${badgeCfg.cls}`;

    // ── Pill inside plans modal ───────────────────────────────────────────────
    const pillText = { free:'Free Plan', basic:'Basic Plan', unlimited:'Unlimited Plan' }[plan] || 'Free Plan';
    if (curLabel) curLabel.textContent = pillText;

    const pill = document.getElementById('plansUserPill');
    if (pill) {
        pill.className = 'plans-user-plan-pill plans-pill-' + plan;
    }

    // ── User bar in plans modal ───────────────────────────────────────────────
    const av = document.getElementById('plansUserAvatar');
    const nm = document.getElementById('plansUserName');
    const em = document.getElementById('plansUserEmail');
    if (user) {
        if (av) av.src = user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName||'U')}&background=00cec9&color=fff&size=64`;
        if (nm) nm.textContent = user.displayName || 'User';
        if (em) em.textContent = user.email || '';
    }

    // ── Card highlight ────────────────────────────────────────────────────────
    ['free','basic','unlimited'].forEach(p => {
        const card = document.getElementById('planCard' + p.charAt(0).toUpperCase() + p.slice(1));
        if (card) card.classList.toggle('plans-card-active', p === plan);
    });

    // ── Button states ─────────────────────────────────────────────────────────
    const btnFree  = document.getElementById('plansBtnFree');
    const btnBasic = document.getElementById('plansBtnBasic');
    const btnUnlim = document.getElementById('plansBtnUnlimited');

    // Free button — always "Active — Signed In" since free is the Google sign-in tier
    if (btnFree) {
        if (plan === 'free') {
            btnFree.innerHTML = '<i class="fas fa-check-circle"></i> Active — Signed In';
            btnFree.disabled = true;
            btnFree.className = 'plans-cta plans-cta-current';
        } else {
            btnFree.innerHTML = 'Switch to Free';
            btnFree.disabled = false;
            btnFree.className = 'plans-cta plans-cta-ghost';
            btnFree.onclick = () => selectPlan('free');
        }
    }
    if (btnBasic) {
        if (plan === 'basic') {
            btnBasic.innerHTML = '<i class="fas fa-check-circle"></i> Current Plan';
            btnBasic.disabled = true;
            btnBasic.className = 'plans-cta plans-cta-current';
        } else {
            btnBasic.innerHTML = plan === 'unlimited'
                ? '<i class="fas fa-bolt"></i> Switch to Basic'
                : '<i class="fas fa-bolt"></i> Upgrade to Basic';
            btnBasic.disabled = false;
            btnBasic.className = 'plans-cta plans-cta-basic';
            btnBasic.onclick = () => selectPlan('basic');
        }
    }
    if (btnUnlim) {
        if (plan === 'unlimited') {
            btnUnlim.innerHTML = '<i class="fas fa-check-circle"></i> Current Plan';
            btnUnlim.disabled = true;
            btnUnlim.className = 'plans-cta plans-cta-current';
        } else {
            btnUnlim.innerHTML = '<i class="fas fa-crown"></i> Go Unlimited';
            btnUnlim.disabled = false;
            btnUnlim.className = 'plans-cta plans-cta-unlimited';
            btnUnlim.onclick = () => selectPlan('unlimited');
        }
    }
}

// ── Select plan ───────────────────────────────────────────────────────────────
function selectPlan(plan) {
    if (plan === plansState.currentPlan) return;

    const sym    = CURRENCY_CONFIG[plansState.currency]?.sym || '$';
    const prices = {
        basic:     sym + document.getElementById('basicPrice')?.textContent,
        unlimited: sym + document.getElementById('unlimPrice')?.textContent,
    };

    if (plan === 'free') {
        if (!confirm('Switch back to the Free plan?\n\nYou will keep access to all free features.')) return;
        activatePlan('free');
        return;
    }

    const planNames = { basic:'Basic', unlimited:'Unlimited' };
    const confirmed = confirm(
        `Upgrade to ${planNames[plan]} Plan\n\n` +
        `Price: ${prices[plan] || ''}/month (${plansState.currency})\n\n` +
        `Note: In a live deployment this would open a payment page.\n` +
        `Click OK to preview the plan locally.`
    );
    if (confirmed) activatePlan(plan);
}

function activatePlan(plan) {
    plansState.currentPlan = plan;
    localStorage.setItem('titanium_plan', plan);
    updatePlanUI();
    updateRateBadge();
    playSound('receive');
    closePlansModal();

    const msgs = {
        free:      '✅ **Switched to Free Plan** — All core features are still yours. Upgrade anytime.',
        basic:     '⚡ **Basic Plan activated!** — Priority responses, 50 App Forge builds/day unlocked.',
        unlimited: '👑 **Unlimited Plan activated!** — Zero limits. Full power. Every feature unlocked.',
    };
    appendMessage('bot', msgs[plan] || msgs.free);
}

// ── Init on load ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    // Restore plan badge from storage
    plansState.currentPlan = localStorage.getItem('titanium_plan') || 'free';
    updatePlanUI();
    updateRateBadge();
});

// ==========================================================================
// 12. ADMIN PANEL — Full System Control for Harieshwar Bodanapu
// ==========================================================================

const ADMIN_DEFAULT_PASS = 'titanium2025'; // default password — change in Security tab

// ── Config helpers ────────────────────────────────────────────────────────────
function getAdminConfig() {
    try { return JSON.parse(localStorage.getItem('titanium_admin_cfg') || '{}'); }
    catch(e) { return {}; }
}

function saveAdminConfigToStorage(cfg) {
    localStorage.setItem('titanium_admin_cfg', JSON.stringify(cfg));
}

// ── Access log helper ─────────────────────────────────────────────────────────
function logAdminAccess(event) {
    const logs = JSON.parse(localStorage.getItem('titanium_admin_log') || '[]');
    logs.unshift({ event, time: new Date().toLocaleString() });
    if (logs.length > 20) logs.pop();
    localStorage.setItem('titanium_admin_log', JSON.stringify(logs));
}

// ── Open admin (shows lock screen first) ─────────────────────────────────────
function openAdminPanel() {
    document.getElementById('adminLock').classList.add('active');
    document.getElementById('adminPassErr').style.display = 'none';
    document.getElementById('adminPassInput').value = '';
    setTimeout(() => document.getElementById('adminPassInput')?.focus(), 150);
    playSound('slide');
}

function checkAdminPass() {
    const stored = localStorage.getItem('titanium_admin_pass') || ADMIN_DEFAULT_PASS;
    const entered = document.getElementById('adminPassInput').value;
    if (entered === stored) {
        document.getElementById('adminLock').classList.remove('active');
        document.getElementById('adminPanel').classList.add('active');
        loadAdminPanel();
        logAdminAccess('Panel opened');
        playSound('receive');
    } else {
        document.getElementById('adminPassErr').style.display = 'flex';
        document.getElementById('adminPassInput').value = '';
        document.getElementById('adminPassInput').focus();
        logAdminAccess('Failed login attempt');
        playSound('click');
    }
}

function closeAdminPanel() {
    document.getElementById('adminLock').classList.remove('active');
    document.getElementById('adminPanel').classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const panel = document.getElementById('adminPanel');
    if (panel && e.target === panel) closeAdminPanel();
});

// ── Tab switching ─────────────────────────────────────────────────────────────
function switchAdminTab(tab, btn) {
    document.querySelectorAll('.admin-section').forEach(s => s.style.display = 'none');
    document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
    const el = document.getElementById(`adminTab-${tab}`);
    if (el) el.style.display = 'block';
    if (btn) btn.classList.add('active');
    if (tab === 'stats') renderAdminStats();
    if (tab === 'security') renderAccessLog();
    playSound('click');
}

// ── Load current config into fields ──────────────────────────────────────────
function loadAdminPanel() {
    const cfg = getAdminConfig();
    const set = (id, val, fallback='') => {
        const el = document.getElementById(id);
        if (!el) return;
        if (el.type === 'checkbox') el.checked = val !== undefined ? val : true;
        else el.value = val || fallback;
    };

    set('adm-botName',       cfg.botName,       'Harieshwar AI Titanium');
    set('adm-creator',       cfg.creator,       'Harieshwar Bodanapu');
    set('adm-creatorBio',    cfg.creatorBio,    'a 12-year-old self-taught developer and AI engineer from India who built this entire system himself');
    set('adm-welcomeMsg',    cfg.welcomeMsg,    'Welcome back, Harieshwar. System status: Optimal.');
    set('adm-versionTag',    cfg.versionTag,    'TITANIUM');
    set('adm-geminiKey',     cfg.geminiKey || API_KEY, '');
    set('adm-hfToken',       cfg.hfToken || HF_TOKEN, '');
    set('adm-defaultMode',   cfg.defaultMode,   'God Mode');
    set('adm-defaultPersona',cfg.defaultPersona,'Default');
    set('adm-extraInstr',    cfg.extraInstr,    '');
    set('adm-toggle-imgGen',     cfg.toggles?.imgGen    !== false);
    set('adm-toggle-voice',      cfg.toggles?.voice     !== false);
    set('adm-toggle-appForge',   cfg.toggles?.appForge  !== false);
    set('adm-toggle-fileForge',  cfg.toggles?.fileForge !== false);
    set('adm-toggle-autoImg',    cfg.toggles?.autoImg   !== false);
    set('adm-toggle-ppt',        cfg.toggles?.ppt       !== false);

    // Stats
    const sessions = Object.keys(appState.sessions || {}).length;
    const messages = Object.values(appState.sessions || {}).reduce((s,v) => s + (v?.length||0), 0);
    const el_s = document.getElementById('adm-stat-sessions');
    const el_m = document.getElementById('adm-stat-messages');
    const el_p = document.getElementById('adm-stat-plan');
    if (el_s) el_s.textContent = sessions;
    if (el_m) el_m.textContent = messages;
    if (el_p) el_p.textContent = (plansState?.currentPlan || 'free').charAt(0).toUpperCase() + (plansState?.currentPlan || 'free').slice(1);

    // Highlight active plan button
    ['free','basic','unlimited'].forEach(p => {
        const b = document.getElementById(`adm-plan-${p}`);
        if (b) b.classList.toggle('admin-plan-btn-active', p === (plansState?.currentPlan||'free'));
    });

    // First tab visible
    document.getElementById('adminTab-identity').style.display = 'block';
}

// ── Save all settings ─────────────────────────────────────────────────────────
function saveAdminConfig() {
    const get = (id) => { const el = document.getElementById(id); return el ? (el.type==='checkbox' ? el.checked : el.value.trim()) : null; };

    const cfg = {
        botName:      get('adm-botName')      || 'Harieshwar AI Titanium',
        creator:      get('adm-creator')      || 'Harieshwar Bodanapu',
        creatorBio:   get('adm-creatorBio')   || 'a 16-year-old self-taught developer and AI engineer from India',
        welcomeMsg:   get('adm-welcomeMsg')   || '',
        versionTag:   get('adm-versionTag')   || 'TITANIUM',
        geminiKey:    get('adm-geminiKey')    || '',
        hfToken:      get('adm-hfToken')      || '',
        defaultMode:  get('adm-defaultMode')  || 'God Mode',
        defaultPersona: get('adm-defaultPersona') || 'Default',
        extraInstr:   get('adm-extraInstr')   || '',
        toggles: {
            imgGen:    get('adm-toggle-imgGen'),
            voice:     get('adm-toggle-voice'),
            appForge:  get('adm-toggle-appForge'),
            fileForge: get('adm-toggle-fileForge'),
            autoImg:   get('adm-toggle-autoImg'),
            ppt:       get('adm-toggle-ppt'),
        }
    };

    saveAdminConfigToStorage(cfg);

    // Apply live changes
    if (cfg.geminiKey) window._ADMIN_GEMINI_KEY = cfg.geminiKey;
    const vTag = document.querySelector('.version-tag');
    if (vTag && cfg.versionTag) vTag.textContent = cfg.versionTag;

    logAdminAccess('Settings saved');
    showAdminToast('✅ All settings saved & applied!');
    playSound('receive');
}

// ── Toast notification ────────────────────────────────────────────────────────
function showAdminToast(msg) {
    const toast = document.getElementById('adminToast');
    const label = document.getElementById('adminToastMsg');
    if (!toast) return;
    if (label) label.textContent = msg.replace(/^✅\s*/,'');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2800);
}

// ── API key visibility toggle ─────────────────────────────────────────────────
function toggleKeyVis(inputId, btn) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.innerHTML = `<i class="fas fa-eye${show ? '-slash' : ''}"></i>`;
}

// ── Test API connection ───────────────────────────────────────────────────────
async function testApiKey() {
    const keyEl = document.getElementById('adm-geminiKey');
    const key   = keyEl?.value.trim() || API_KEY;
    const row   = document.getElementById('adm-key-status');
    if (row) row.innerHTML = `<div class="admin-status-dot testing"></div><span>Testing...</span>`;

    try {
        const res  = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:generateContent?key=${key}`, {
            method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({ contents:[{role:'user',parts:[{text:'ping'}]}] })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.message);
        if (row) row.innerHTML = `<div class="admin-status-dot active"></div><span>Gemini API: <strong style="color:#55efc4">Connected ✓</strong></span><button class="admin-test-btn" onclick="testApiKey()"><i class="fas fa-plug"></i> Test</button>`;
        showAdminToast('✅ API key is valid and working!');
    } catch(e) {
        if (row) row.innerHTML = `<div class="admin-status-dot error"></div><span>Gemini API: <strong style="color:#ff7675">Error — ${e.message.substring(0,40)}</strong></span><button class="admin-test-btn" onclick="testApiKey()"><i class="fas fa-plug"></i> Retry</button>`;
        showAdminToast('❌ API key error: ' + e.message.substring(0,50));
    }
}

// ── Change password ───────────────────────────────────────────────────────────
function changeAdminPassword() {
    const np = document.getElementById('adm-newPass')?.value.trim();
    const cp = document.getElementById('adm-confirmPass')?.value.trim();
    if (!np || np.length < 4) { showAdminToast('❌ Password must be at least 4 characters'); return; }
    if (np !== cp)             { showAdminToast('❌ Passwords do not match'); return; }
    localStorage.setItem('titanium_admin_pass', np);
    document.getElementById('adm-newPass').value = '';
    document.getElementById('adm-confirmPass').value = '';
    logAdminAccess('Password changed');
    showAdminToast('✅ Admin password updated!');
    playSound('receive');
}

// ── Render stats ──────────────────────────────────────────────────────────────
function renderAdminStats() {
    const container = document.getElementById('adm-stats-big');
    if (!container) return;

    const sessions  = Object.keys(appState.sessions || {});
    const totalMsgs = sessions.reduce((s, id) => s + (appState.sessions[id]?.length || 0), 0);
    const userMsgs  = sessions.reduce((s, id) => s + (appState.sessions[id]?.filter(m=>m.role==='user')?.length||0), 0);
    const aiMsgs    = totalMsgs - userMsgs;
    const storageUsed = (JSON.stringify(appState.sessions||{}).length / 1024).toFixed(1);
    const plan      = plansState?.currentPlan || 'free';

    container.innerHTML = `
        <div class="admin-stats-grid">
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#00cec9">${sessions.length}</div>
                <div class="admin-big-label">Chat Sessions</div>
            </div>
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#74b9ff">${userMsgs}</div>
                <div class="admin-big-label">Your Messages</div>
            </div>
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#a29bfe">${aiMsgs}</div>
                <div class="admin-big-label">AI Responses</div>
            </div>
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#55efc4">${storageUsed} KB</div>
                <div class="admin-big-label">Storage Used</div>
            </div>
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#fdcb6e">${plan.toUpperCase()}</div>
                <div class="admin-big-label">Active Plan</div>
            </div>
            <div class="admin-big-stat">
                <div class="admin-big-num" style="color:#fd79a8">${totalMsgs}</div>
                <div class="admin-big-label">Total Messages</div>
            </div>
        </div>
        <div class="admin-recent-sessions">
            <div class="admin-label" style="margin-bottom:10px"><i class="fas fa-history" style="color:#00cec9"></i> RECENT SESSIONS</div>
            ${sessions.slice(-5).reverse().map(id => {
                const first = appState.sessions[id]?.find(m=>m.role==='user')?.parts?.[0]?.text || 'Empty session';
                return `<div class="admin-session-row">
                    <span class="admin-session-date">${new Date(parseInt(id)).toLocaleString()}</span>
                    <span class="admin-session-preview">${first.substring(0,60)}…</span>
                    <span class="admin-session-count">${appState.sessions[id]?.length||0} msgs</span>
                </div>`;
            }).join('') || '<div style="color:#3a4858;font-size:0.78rem;padding:10px 0">No sessions yet</div>'}
        </div>`;
}

// ── Render access log ─────────────────────────────────────────────────────────
function renderAccessLog() {
    const box = document.getElementById('adm-access-log');
    if (!box) return;
    const logs = JSON.parse(localStorage.getItem('titanium_admin_log') || '[]');
    box.innerHTML = logs.length
        ? logs.map(l => `<div class="admin-log-row"><span class="admin-log-time">${l.time}</span><span class="admin-log-event">${l.event}</span></div>`).join('')
        : '<div style="color:#3a4858;font-size:0.78rem;padding:8px 0">No access events yet</div>';
}

// ── Admin plan override ───────────────────────────────────────────────────────
function adminSetPlan(plan) {
    plansState.currentPlan = plan;
    localStorage.setItem('titanium_plan', plan);
    updatePlanUI();
    updateRateBadge();
    ['free','basic','unlimited'].forEach(p => {
        const b = document.getElementById(`adm-plan-${p}`);
        if (b) b.classList.toggle('admin-plan-btn-active', p === plan);
    });
    showAdminToast(`✅ Plan set to ${plan.charAt(0).toUpperCase()+plan.slice(1)}`);
    playSound('receive');
}

// ── Danger zone ───────────────────────────────────────────────────────────────
function adminClearSessions() {
    if (!confirm('Delete ALL chat sessions? This cannot be undone.')) return;
    appState.sessions = {};
    appState.chatHistory = [];
    localStorage.removeItem('titanium_sessions');
    loadAdminPanel();
    showAdminToast('✅ All sessions cleared');
    logAdminAccess('All sessions cleared');
}

function adminResetConfig() {
    if (!confirm('Reset ALL admin settings to defaults? This cannot be undone.')) return;
    localStorage.removeItem('titanium_admin_cfg');
    loadAdminPanel();
    showAdminToast('✅ Settings reset to defaults');
    logAdminAccess('Config reset to defaults');
}

// ── Apply config on startup ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    const cfg = getAdminConfig();
    if (cfg.versionTag) {
        const el = document.querySelector('.version-tag');
        if (el) el.textContent = cfg.versionTag;
    }
    if (cfg.defaultMode) {
        const el = document.getElementById('aiMode');
        if (el) el.value = cfg.defaultMode;
    }
    if (cfg.defaultPersona) {
        const el = document.getElementById('customPersona');
        if (el) el.value = cfg.defaultPersona;
    }
});

// ==========================================================================
// 13. FIREBASE GOOGLE AUTH
// ==========================================================================

async function firebaseSignIn() {
    const btn = document.getElementById('authGoogleBtn');
    if (!btn) return;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Signing in…';
    btn.disabled = true;

    try {
        if (!window._fbSignIn) throw new Error('Firebase not loaded yet. Please wait a moment and try again.');
        await window._fbSignIn();
        // onAuthStateChanged handles the rest
    } catch(e) {
        btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg><span>Continue with Google</span>';
        btn.disabled = false;

        // Show error in auth box
        let errEl = document.getElementById('authError');
        if (!errEl) {
            errEl = document.createElement('div');
            errEl.id = 'authError';
            errEl.className = 'auth-error';
            document.querySelector('.auth-box').appendChild(errEl);
        }
        const msg = e.code === 'auth/popup-closed-by-user' ? 'Sign-in cancelled.' :
                    e.code === 'auth/popup-blocked'        ? 'Popup blocked — please allow popups for this site.' :
                    e.message?.substring(0, 80) || 'Sign-in failed. Please try again.';
        errEl.textContent = msg;
        errEl.style.display = 'block';
        setTimeout(() => { if(errEl) errEl.style.display = 'none'; }, 4000);
    }
}

async function firebaseSignOut() {
    try {
        toggleUserMenu(false);
        await window._fbSignOut?.();
        // onAuthStateChanged handles rest
    } catch(e) { console.error('Sign out error:', e); }
}

function toggleUserMenu(forceClose) {
    const menu = document.getElementById('userDropdown');
    if (!menu) return;
    if (forceClose === false) { menu.classList.remove('open'); return; }
    menu.classList.toggle('open');
    // Sync second avatar
    const av2 = document.getElementById('userAvatar2');
    const av1 = document.getElementById('userAvatar');
    if (av2 && av1) av2.src = av1.src;
}

// Close user menu on outside click
document.addEventListener('click', e => {
    const wrap = document.getElementById('userMenuBtn');
    if (wrap && !wrap.contains(e.target)) {
        document.getElementById('userDropdown')?.classList.remove('open');
    }
});

// ==========================================================================
// 14. FIRESTORE — Leaderboard, Gifting, User Registry, Usage Tracking
// ==========================================================================

// ── Register user in Firestore on first sign-in ───────────────────────────────
async function registerUserInFirestore(user) {
    try {
        const ref  = window._fsDoc(`users/${user.uid}`);
        const snap = await window._fsGetDoc(ref);
        const weekKey = getWeekKey();

        if (!snap.exists()) {
            // New user — create doc
            await window._fsSetDoc(ref, {
                uid:         user.uid,
                displayName: user.displayName || 'User',
                email:       user.email || '',
                photoURL:    user.photoURL || '',
                plan:        'free',
                planExpiry:  null,
                giftedBy:    null,
                joinedAt:    window._fsTimestamp(),
                weeklyMsgs:  { [weekKey]: 0 },
                totalMsgs:   0,
            });
        } else {
            // Existing user — update display info
            await window._fsUpdateDoc(ref, {
                displayName: user.displayName || snap.data().displayName,
                photoURL:    user.photoURL    || snap.data().photoURL,
                email:       user.email       || snap.data().email,
            });
        }
    } catch(e) { console.warn('Firestore register error:', e.message); }
}

// ── Sync plan from Firestore (handles gifted plans + expiry) ──────────────────
async function syncUserPlanFromFirestore(user) {
    try {
        const ref  = window._fsDoc(`users/${user.uid}`);
        const snap = await window._fsGetDoc(ref);
        if (!snap.exists()) return;

        const data   = snap.data();
        let plan     = data.plan || 'free';
        const expiry = data.planExpiry?.toDate?.();

        // Check if gifted plan has expired
        if (expiry && new Date() > expiry && plan !== 'free') {
            plan = 'free';
            await window._fsUpdateDoc(ref, { plan: 'free', planExpiry: null });
        }

        plansState.currentPlan = plan;
        localStorage.setItem('titanium_plan', plan);
    } catch(e) { console.warn('Firestore sync error:', e.message); }
}

// ── Track message usage (called after every AI response) ─────────────────────
async function trackMessageUsage() {
    const user = window._currentUser;
    if (!user || !window._fsDoc) return;
    try {
        const weekKey = getWeekKey();
        const ref     = window._fsDoc(`users/${user.uid}`);
        await window._fsUpdateDoc(ref, {
            [`weeklyMsgs.${weekKey}`]: window._fsIncrement(1),
            totalMsgs: window._fsIncrement(1),
        });
    } catch(e) { /* silent */ }
}

// ── Week key helper (e.g. "2025-W03") ────────────────────────────────────────
function getWeekKey() {
    const now  = new Date();
    const jan1 = new Date(now.getFullYear(), 0, 1);
    const week = Math.ceil(((now - jan1) / 86400000 + jan1.getDay() + 1) / 7);
    return `${now.getFullYear()}-W${String(week).padStart(2,'0')}`;
}

// ==========================================================================
// LEADERBOARD
// ==========================================================================

async function openLeaderboard() {
    document.getElementById('leaderboardModal').classList.add('active');
    playSound('slide');
    // Set week label
    const wk = getWeekKey();
    const el = document.getElementById('lbWeekLabel');
    if (el) el.textContent = `Week ${wk} · Top users win Unlimited!`;
    await loadLeaderboard();
}

function closeLeaderboard() {
    document.getElementById('leaderboardModal')?.classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const m = document.getElementById('leaderboardModal');
    if (m && e.target === m) closeLeaderboard();
});

async function loadLeaderboard() {
    const listEl = document.getElementById('lbList');
    if (!listEl) return;
    listEl.innerHTML = '<div class="lb-loading"><i class="fas fa-spinner fa-spin"></i> Loading rankings…</div>';

    if (!window._fsCollection) {
        listEl.innerHTML = '<div class="lb-loading" style="color:#e74c3c">⚠ Firebase not ready.</div>';
        return;
    }

    try {
        const weekKey  = getWeekKey();
        const snap     = await window._fsGetDocs(window._fsCollection(window._fbDb, 'users'));

        // Build sorted list by this week's message count
        const users = [];
        snap.forEach(d => {
            const data  = d.data();
            const count = data.weeklyMsgs?.[weekKey] || 0;
            users.push({ ...data, weekMsgs: count });
        });
        users.sort((a, b) => b.weekMsgs - a.weekMsgs);

        const top10 = users.filter(u => u.weekMsgs > 0).slice(0, 10);

        listEl.innerHTML = '';

        if (top10.length === 0) {
            listEl.innerHTML = `
                <div class="lb-empty">
                    <i class="fas fa-trophy"></i>
                    <div>No messages sent this week yet!</div>
                    <div>Start chatting to claim the #1 spot and win Unlimited.</div>
                </div>`;
            return;
        }

        top10.forEach((u, i) => {
            const rank  = i + 1;
            const isMe  = u.uid === window._currentUser?.uid;
            const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;

            // Progress bar width relative to #1
            const pct   = top10[0].weekMsgs > 0 ? Math.round((u.weekMsgs / top10[0].weekMsgs) * 100) : 0;
            const barClr= rank === 1 ? '#fdcb6e' : rank === 2 ? '#b2bec3' : rank === 3 ? '#e17055' : '#00cec9';

            const row = document.createElement('div');
            row.className = `lb-row${isMe ? ' lb-row-me' : ''}${rank === 1 ? ' lb-row-first' : ''}`;
            row.innerHTML = `
                <div class="lb-rank">${medal}</div>
                <img class="lb-avatar"
                     src="${u.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.displayName||'U')}&background=00cec9&color=fff&size=40`}"
                     onerror="this.src='https://ui-avatars.com/api/?name=U&background=00cec9&color=fff&size=40'"
                     alt="">
                <div class="lb-user-info">
                    <div class="lb-user-name">
                        ${u.displayName || 'User'}
                        ${isMe ? '<span class="lb-you-tag">YOU</span>' : ''}
                        ${u.plan && u.plan !== 'free' ? `<span class="lb-plan-badge lb-plan-${u.plan}">${u.plan}</span>` : ''}
                        ${rank === 1 ? '<span class="lb-crown-tag">👑 LEADER</span>' : ''}
                    </div>
                    <div class="lb-bar-wrap">
                        <div class="lb-bar-fill" style="width:${pct}%;background:${barClr}"></div>
                    </div>
                    <div class="lb-user-msgs">${u.weekMsgs.toLocaleString()} messages this week</div>
                </div>
                ${rank === 1 ? '<div class="lb-winner-crown"><i class="fas fa-crown"></i></div>' : ''}`;
            listEl.appendChild(row);
        });

        // My rank footer
        const me      = users.find(u => u.uid === window._currentUser?.uid);
        const myRankEl= document.getElementById('lbMyRank');
        if (me && myRankEl) {
            const pos = users.filter(u => u.weekMsgs > 0).indexOf(me) + 1;
            document.getElementById('lbMyRankPos').textContent = pos > 0 ? `#${pos}` : 'Unranked';
            document.getElementById('lbMyAvatar').src = window._currentUser?.photoURL || '';
            document.getElementById('lbMyName').textContent   = me.displayName || 'You';
            document.getElementById('lbMyMsgs').textContent   = `${me.weekMsgs} messages`;
            myRankEl.style.display = 'block';
        }

        // Auto-award on Sunday
        if (top10.length > 0) autoAwardWeeklyWinner(top10[0], weekKey);

    } catch(e) {
        listEl.innerHTML = `<div class="lb-loading" style="color:#e74c3c">⚠ ${e.message}</div>`;
    }
}

// ── Auto-award weekly winner ──────────────────────────────────────────────────
async function autoAwardWeeklyWinner(winner, weekKey) {
    try {
        // Only award on Sunday (day 0)
        if (new Date().getDay() !== 0) return;

        const awardRef  = window._fsDoc(`awards/${weekKey}`);
        const awardSnap = await window._fsGetDoc(awardRef);
        if (awardSnap.exists()) return; // Already awarded this week

        // Give winner Unlimited for 30 days
        const winnerRef = window._fsDoc(`users/${winner.uid}`);
        const expiry    = new Date();
        expiry.setDate(expiry.getDate() + 30);

        await window._fsUpdateDoc(winnerRef, {
            plan:       'unlimited',
            planExpiry: expiry,
            giftedBy:   'SYSTEM_WEEKLY_AWARD',
        });

        // Mark as awarded
        await window._fsSetDoc(awardRef, {
            weekKey,
            winnerId:    winner.uid,
            winnerName:  winner.displayName,
            winnerEmail: winner.email,
            weekMsgs:    winner.weekMsgs,
            awardedAt:   window._fsTimestamp(),
        });

        // Send email notification via EmailJS (free tier — 200 emails/month)
        sendWinnerEmail(winner.displayName, winner.email, winner.weekMsgs, weekKey);

        // If winner is current user, refresh their plan
        if (winner.uid === window._currentUser?.uid) {
            plansState.currentPlan = 'unlimited';
            localStorage.setItem('titanium_plan', 'unlimited');
            if (window.updatePlanUI) window.updatePlanUI();
            updateRateBadge();
            appendMessage('bot', `🏆 **You won the weekly leaderboard!** Your Unlimited plan has been activated for 30 days!`);
        }
    } catch(e) { console.warn('Award error:', e.message); }
}

// ==========================================================================
// GIFT SYSTEM
// ==========================================================================

let _selectedGiftPlan = 'basic';

function openGiftModal() {
    document.getElementById('giftModal')?.classList.add('active');
    document.getElementById('giftStatus').style.display = 'none';
    document.getElementById('giftEmail').value = '';
    document.getElementById('giftMessage').value = '';
    playSound('slide');
}

function closeGiftModal() {
    document.getElementById('giftModal')?.classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const m = document.getElementById('giftModal');
    if (m && e.target === m) closeGiftModal();
});

function selectGiftPlan(btn, plan) {
    document.querySelectorAll('.gift-plan-card').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    _selectedGiftPlan = plan;
    playSound('click');
}

async function sendGift() {
    const email    = document.getElementById('giftEmail')?.value.trim().toLowerCase();
    const plan     = _selectedGiftPlan;
    const days     = parseInt(document.getElementById('giftDuration')?.value) || 30;
    const message  = document.getElementById('giftMessage')?.value.trim();
    const statusEl = document.getElementById('giftStatus');
    const btn      = document.getElementById('giftSendBtn');

    if (!email || !email.includes('@')) {
        showGiftStatus('❌ Please enter a valid email address.', 'error');
        return;
    }
    if (!window._currentUser) {
        showGiftStatus('❌ You must be signed in to send gifts.', 'error');
        return;
    }
    if (!window._fsCollection) {
        showGiftStatus('❌ Firebase not ready. Please wait a moment.', 'error');
        return;
    }

    const origBtn = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
    btn.disabled  = true;

    try {
        // Find user by email in Firestore
        const usersRef = window._fsCollection(window._fbDb, 'users');
        const q        = window._fsQuery(usersRef, window._fsWhere('email','==', email), window._fsLimit(1));
        const snap     = await window._fsGetDocs(q);

        if (snap.empty) {
            showGiftStatus(`❌ No account found for <strong>${email}</strong>. They need to sign in to Harieshwar AI first.`, 'error');
            return;
        }

        const recipientDoc  = snap.docs[0];
        const recipientData = recipientDoc.data();
        const recipientRef  = window._fsDoc(`users/${recipientDoc.id}`);

        // Can't gift yourself
        if (recipientDoc.id === window._currentUser.uid) {
            showGiftStatus('❌ You cannot gift a plan to yourself.', 'error');
            return;
        }

        // Set expiry
        const expiry = new Date();
        if (days === 9999) expiry.setFullYear(expiry.getFullYear() + 99);
        else expiry.setDate(expiry.getDate() + days);

        // Update recipient's plan
        await window._fsUpdateDoc(recipientRef, {
            plan:       plan,
            planExpiry: expiry,
            giftedBy:   window._currentUser.email,
            giftMsg:    message || '',
            giftedAt:   window._fsTimestamp(),
        });

        // Log the gift
        const giftsRef = window._fsCollection(window._fbDb, 'gifts');
        await window._fsSetDoc(window._fsDoc(`gifts/${Date.now()}_${Math.random().toString(36).slice(2)}`), {
            fromUid:       window._currentUser.uid,
            fromName:      window._currentUser.displayName,
            fromEmail:     window._currentUser.email,
            toUid:         recipientDoc.id,
            toName:        recipientData.displayName || email,
            toEmail:       email,
            plan,
            days,
            message:       message || '',
            giftedAt:      window._fsTimestamp(),
            expiresAt:     expiry,
        });

        const durationStr = days === 9999 ? 'lifetime' : `${days} days`;
        showGiftStatus(
            `✅ Gift sent! <strong>${recipientData.displayName||email}</strong> now has <strong>${plan.charAt(0).toUpperCase()+plan.slice(1)}</strong> for ${durationStr}.`,
            'success'
        );
        closeGiftModal();
        appendMessage('bot',
            `🎁 **Gift sent successfully!**\n` +
            `**To:** ${recipientData.displayName || email}\n` +
            `**Plan:** ${plan.charAt(0).toUpperCase()+plan.slice(1)}\n` +
            `**Duration:** ${durationStr}\n` +
            (message ? `**Message:** "${message}"` : '')
        );
        playSound('receive');

    } catch(e) {
        showGiftStatus(`❌ Error: ${e.message}`, 'error');
    } finally {
        btn.innerHTML = origBtn;
        btn.disabled  = false;
    }
}

function showGiftStatus(msg, type) {
    const el = document.getElementById('giftStatus');
    if (!el) return;
    el.innerHTML = msg;
    el.className = `gift-status gift-status-${type}`;
    el.style.display = 'block';
    if (type === 'success') setTimeout(() => el.style.display = 'none', 5000);
}

// ── Track usage on every AI response ─────────────────────────────────────────
// Patch into the existing callGemini response handler
const _origTrack = window.trackMessageUsage;
document.addEventListener('titanium_msg_sent', () => trackMessageUsage());

// ==========================================================================
// 15. LEADERBOARD WELCOME MESSAGE + ADMIN GIFTING
// ==========================================================================

// ── Show leaderboard welcome after sign-in ─────────────────────────────────
window.showLeaderboardWelcome = async function(user) {
    // Small delay so chat is visible first
    setTimeout(async () => {
        const weekKey = getWeekKey();
        let myMsgs = 0;
        let myRank = '—';

        try {
            if (window._fsDoc && window._fsGetDoc) {
                const snap = await window._fsGetDoc(window._fsDoc(`users/${user.uid}`));
                myMsgs = snap.data()?.weeklyMsgs?.[weekKey] || 0;
            }
            // Get rank
            if (window._fsCollection && myMsgs > 0) {
                const allSnap = await window._fsGetDocs(window._fsCollection(window._fbDb, 'users'));
                const counts  = [];
                allSnap.forEach(d => counts.push(d.data()?.weeklyMsgs?.[weekKey] || 0));
                counts.sort((a,b) => b - a);
                const pos = counts.indexOf(myMsgs) + 1;
                myRank = pos > 0 ? `#${pos}` : '—';
            }
        } catch(e) { /* silent */ }

        const firstName = user.displayName?.split(' ')[0] || 'there';

        appendMessage('bot',
            `### 👋 Welcome back, ${firstName}!\n\n` +
            `🏆 **Weekly Leaderboard is LIVE!**\n\n` +
            `The user with the **most messages sent this week** wins a free **Unlimited Plan** upgrade — automatically gifted every Sunday!\n\n` +
            `| Your stats this week | |\n|---|---|\n` +
            `| Messages sent | **${myMsgs}** |\n` +
            `| Your rank | **${myRank}** |\n\n` +
            `> 💡 Chat more to climb the leaderboard! Type \`/leaderboard\` anytime to check rankings.`
        );
    }, 1200);
};

// ── Admin gift plan to any user by email ───────────────────────────────────
async function adminGiftPlan() {
    const email  = document.getElementById('admGiftEmail')?.value.trim().toLowerCase();
    const plan   = document.getElementById('admGiftPlan')?.value  || 'unlimited';
    const days   = parseInt(document.getElementById('admGiftDays')?.value) || 30;
    const statusEl = document.getElementById('admGiftStatus');

    const showSt = (msg, ok) => {
        if (!statusEl) return;
        statusEl.innerHTML = msg;
        statusEl.className = `adm-gift-status ${ok ? 'adm-gift-ok' : 'adm-gift-err'}`;
        statusEl.style.display = 'block';
        if (ok) setTimeout(() => statusEl.style.display = 'none', 4000);
    };

    if (!email || !email.includes('@')) { showSt('❌ Enter a valid email.', false); return; }
    if (!window._fsCollection)          { showSt('❌ Firebase not ready.', false);  return; }

    showSt('<i class="fas fa-spinner fa-spin"></i> Looking up user…', true);

    try {
        const q    = window._fsQuery(
            window._fsCollection(window._fbDb, 'users'),
            window._fsWhere('email', '==', email),
            window._fsLimit(1)
        );
        const snap = await window._fsGetDocs(q);

        if (snap.empty) {
            showSt(`❌ No account found for <strong>${email}</strong>. They must sign in first.`, false);
            return;
        }

        const recipDoc  = snap.docs[0];
        const recipData = recipDoc.data();
        const ref       = window._fsDoc(`users/${recipDoc.id}`);

        // Set plan + expiry
        const expiry = new Date();
        if (plan === 'free') {
            await window._fsUpdateDoc(ref, { plan:'free', planExpiry:null, giftedBy:'ADMIN' });
        } else {
            if (days === 9999) expiry.setFullYear(expiry.getFullYear() + 99);
            else expiry.setDate(expiry.getDate() + days);
            await window._fsUpdateDoc(ref, {
                plan,
                planExpiry: expiry,
                giftedBy:   'ADMIN_' + (window._currentUser?.email || 'panel'),
                giftedAt:   window._fsTimestamp(),
            });
        }

        const durStr = plan === 'free' ? 'reset to Free' : days === 9999 ? 'lifetime' : `${days} days`;
        showSt(`✅ Gifted <strong>${plan}</strong> (${durStr}) to <strong>${recipData.displayName || email}</strong>`, true);
        logAdminAccess(`Gifted ${plan} to ${email}`);
        showAdminToast(`✅ Gifted ${plan} to ${recipData.displayName || email}`);

        // If gifting yourself, update local state
        if (recipDoc.id === window._currentUser?.uid && plan !== 'free') {
            plansState.currentPlan = plan;
            localStorage.setItem('titanium_plan', plan);
            if (window.updatePlanUI) window.updatePlanUI();
        }

        document.getElementById('admGiftEmail').value = '';
        playSound('receive');

    } catch(e) {
        showSt(`❌ Error: ${e.message}`, false);
    }
}

// ── Admin leaderboard quick view ────────────────────────────────────────────
async function adminLoadLb() {
    const box = document.getElementById('admLbBox');
    if (!box) return;
    box.innerHTML = '<div style="color:#636e72;font-size:0.75rem;padding:8px 0"><i class="fas fa-spinner fa-spin"></i> Loading…</div>';

    if (!window._fsCollection) {
        box.innerHTML = '<div style="color:#e74c3c;font-size:0.75rem">Firebase not ready.</div>';
        return;
    }

    try {
        const weekKey = getWeekKey();
        const snap    = await window._fsGetDocs(window._fsCollection(window._fbDb, 'users'));
        const users   = [];
        snap.forEach(d => {
            const data  = d.data();
            const count = data.weeklyMsgs?.[weekKey] || 0;
            if (count > 0) users.push({ name: data.displayName||'User', email: data.email, msgs: count, plan: data.plan||'free' });
        });
        users.sort((a,b) => b.msgs - a.msgs);

        if (users.length === 0) {
            box.innerHTML = '<div style="color:#3a4858;font-size:0.75rem;padding:8px 0">No messages sent this week yet.</div>';
            return;
        }

        box.innerHTML = users.slice(0,10).map((u,i) => {
            const medal = i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`;
            return `<div class="adm-lb-row">
                <span class="adm-lb-rank">${medal}</span>
                <span class="adm-lb-name">${u.name}</span>
                <span class="adm-lb-email">${u.email}</span>
                <span class="adm-lb-msgs">${u.msgs} msgs</span>
                <button class="adm-lb-gift-btn" onclick="document.getElementById('admGiftEmail').value='${u.email}';showAdminToast('Email filled — pick plan and gift!')">
                    <i class="fas fa-gift"></i> Gift
                </button>
            </div>`;
        }).join('');
    } catch(e) {
        box.innerHTML = `<div style="color:#e74c3c;font-size:0.75rem">${e.message}</div>`;
    }
}

// ==========================================================================
// 16. PLAN GATES, TEXTAREA AUTO-RESIZE, PWA INSTALL, MISC FIXES
// ==========================================================================

// ── Plan feature gates ────────────────────────────────────────────────────────
function requirePlan(minPlan, featureName, action) {
    const order = { free: 0, basic: 1, unlimited: 2 };
    const current = plansState.currentPlan || 'free';
    if (order[current] >= order[minPlan]) { action(); return; }

    const planLabel = minPlan.charAt(0).toUpperCase() + minPlan.slice(1);
    appendMessage('bot',
        `### 🔒 ${featureName} — ${planLabel} Plan Required\n\n` +
        `This feature is available on the **${planLabel}** plan and above.\n\n` +
        `Your current plan: **${current.charAt(0).toUpperCase() + current.slice(1)}**\n\n` +
        `> Click your plan badge or open the menu to upgrade.`
    );
    openPlansModal();
    playSound('click');
}

function enterVoiceModeGated() {
    requirePlan('basic', 'Voice Mode', enterVoiceMode);
}

function openFileGenGated() {
    // Free users can open but are limited to txt/md inside the modal (enforced by rate limit)
    // PPT tab requires basic+
    openFileGenModal();
}

// ── Textarea auto-resize ──────────────────────────────────────────────────────
const _chatInput = document.getElementById('userInput');
if (_chatInput) {
    _chatInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 160) + 'px';
    });
}

// ── PWA Install prompt ────────────────────────────────────────────────────────
let _deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredInstallPrompt = e;

    // Show install button if not already installed
    const existing = document.getElementById('pwaInstallBtn');
    if (!existing) {
        const btn = document.createElement('button');
        btn.id        = 'pwaInstallBtn';
        btn.className = 'icon-btn pwa-install-btn';
        btn.title     = 'Install App';
        btn.innerHTML = '<i class="fas fa-download"></i>';
        btn.onclick   = () => {
            _deferredInstallPrompt.prompt();
            _deferredInstallPrompt.userChoice.then(r => {
                if (r.outcome === 'accepted') btn.remove();
                _deferredInstallPrompt = null;
            });
        };
        // Insert before the first icon-btn in header-controls
        const ctrl = document.querySelector('.header-controls');
        if (ctrl) ctrl.prepend(btn);
    }
});

window.addEventListener('appinstalled', () => {
    document.getElementById('pwaInstallBtn')?.remove();
    _deferredInstallPrompt = null;
});

// ── Remove dead Together AI key warning ──────────────────────────────────────
// TOGETHER_API_KEY in script.js line 10 is unused — safe to ignore

// ── Firestore security reminder (shown once in console) ───────────────────────
console.info(
    '%c⚠ TITANIUM SECURITY REMINDER',
    'color:#fdcb6e;font-weight:bold;font-size:12px',
    '\nBefore going public, set Firestore rules at:\n' +
    'https://console.firebase.google.com → Firestore → Rules\n\n' +
    'Recommended rules:\n' +
    'allow read, write: if request.auth != null && request.auth.uid == resource.data.uid;'
);

// ==========================================================================
// 17. PROFILE PAGE — Edit Name, Stats, Theme, Chat History
// ==========================================================================

async function openProfileModal() {
    const modal = document.getElementById('profileModal');
    if (!modal) return;
    modal.classList.add('active');
    playSound('slide');

    const user = window._currentUser;
    if (!user) return;

    // Fill basic info
    const av = document.getElementById('profAvatar');
    const nm = document.getElementById('profNameDisplay');
    const em = document.getElementById('profEmailDisplay');
    const pp = document.getElementById('profPlanPill');
    const ni = document.getElementById('profNameInput');

    if (av) av.src = user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName||'U')}&background=00cec9&color=fff&size=128`;
    if (nm) nm.textContent = user.displayName || 'User';
    if (em) em.textContent = user.email || '';
    if (ni) ni.value = user.displayName || '';

    const plan = plansState.currentPlan || 'free';
    if (pp) {
        pp.textContent = plan.charAt(0).toUpperCase() + plan.slice(1);
        pp.className = `prof-plan-pill prof-pill-${plan}`;
    }

    // Active theme button
    const isDark = document.body.classList.contains('dark-mode');
    document.getElementById('profThemeDark')?.classList.toggle('active', isDark);
    document.getElementById('profThemeLight')?.classList.toggle('active', !isDark);

    // Local session stats
    const sessions = Object.keys(appState.sessions || {});
    const totalLocal = sessions.reduce((s, id) => s + (appState.sessions[id]?.length || 0), 0);
    document.getElementById('profStatSessions').textContent = sessions.length;

    // Firestore stats
    try {
        if (window._fsDoc && window._fsGetDoc) {
            const snap = await window._fsGetDoc(window._fsDoc(`users/${user.uid}`));
            if (snap.exists()) {
                const data   = snap.data();
                const weekKey = getWeekKey();
                const weekMsgs = data.weeklyMsgs?.[weekKey] || 0;
                document.getElementById('profStatTotal').textContent  = (data.totalMsgs || totalLocal).toLocaleString();
                document.getElementById('profStatWeek').textContent   = weekMsgs.toLocaleString();

                // Get rank
                const allSnap = await window._fsGetDocs(window._fsCollection(window._fbDb, 'users'));
                const counts  = [];
                allSnap.forEach(d => counts.push(d.data()?.weeklyMsgs?.[weekKey] || 0));
                counts.sort((a,b) => b - a);
                const pos = weekMsgs > 0 ? counts.indexOf(weekMsgs) + 1 : '—';
                document.getElementById('profStatRank').textContent = pos > 0 ? `#${pos}` : '—';
            }
        }
    } catch(e) {
        document.getElementById('profStatTotal').textContent = totalLocal;
        document.getElementById('profStatWeek').textContent = '—';
        document.getElementById('profStatRank').textContent = '—';
    }

    // Render session history
    renderProfileHistory();
}

function closeProfileModal() {
    document.getElementById('profileModal')?.classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const m = document.getElementById('profileModal');
    if (m && e.target === m) closeProfileModal();
});

function renderProfileHistory() {
    const list = document.getElementById('profHistoryList');
    if (!list) return;
    const sessions = Object.keys(appState.sessions || {}).sort((a,b) => b - a).slice(0, 10);

    if (sessions.length === 0) {
        list.innerHTML = '<div class="prof-empty">No sessions yet — start chatting!</div>';
        return;
    }

    list.innerHTML = sessions.map(id => {
        const msgs = appState.sessions[id] || [];
        const first = msgs.find(m => m.role === 'user')?.parts?.[0]?.text || 'Empty session';
        const date  = new Date(parseInt(id)).toLocaleDateString('en-US', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' });
        return `<div class="prof-hist-row" onclick="loadSessionFromProfile('${id}')">
            <div class="prof-hist-info">
                <div class="prof-hist-preview">${first.substring(0, 55)}…</div>
                <div class="prof-hist-meta">${date} · ${msgs.length} messages</div>
            </div>
            <i class="fas fa-chevron-right prof-hist-arrow"></i>
        </div>`;
    }).join('');
}

function loadSessionFromProfile(id) {
    closeProfileModal();
    loadSession(id);
}

async function saveProfileName() {
    const input = document.getElementById('profNameInput');
    const name  = input?.value.trim();
    if (!name || name.length < 2) {
        input.style.borderColor = '#e74c3c';
        setTimeout(() => input.style.borderColor = '', 1500);
        return;
    }

    // Update display
    document.getElementById('profNameDisplay').textContent = name;
    document.getElementById('userDisplayName').textContent = name;

    // Update Firestore
    try {
        if (window._fsDoc && window._currentUser) {
            await window._fsUpdateDoc(window._fsDoc(`users/${window._currentUser.uid}`), {
                displayName: name
            });
        }
    } catch(e) { console.warn('Profile save error:', e.message); }

    input.style.borderColor = '#00b894';
    setTimeout(() => input.style.borderColor = '', 1500);
    playSound('receive');
}

// ── Theme preference saved to Firestore ───────────────────────────────────────
async function setUserTheme(theme) {
    // Apply theme
    document.body.classList.toggle('dark-mode', theme === 'dark');
    document.body.classList.toggle('light-mode', theme === 'light');
    localStorage.setItem('theme', theme);

    // Update profile buttons
    document.getElementById('profThemeDark')?.classList.toggle('active', theme === 'dark');
    document.getElementById('profThemeLight')?.classList.toggle('active', theme === 'light');

    // Save to Firestore
    try {
        if (window._fsDoc && window._currentUser) {
            await window._fsUpdateDoc(window._fsDoc(`users/${window._currentUser.uid}`), {
                themePreference: theme
            });
        }
    } catch(e) { /* silent */ }

    playSound('click');
}

// Load theme from Firestore on sign-in (add to syncUserPlanFromFirestore)
const _origSyncPlan = window.syncUserPlanFromFirestore;
window.syncUserPlanFromFirestore = async function(user) {
    if (_origSyncPlan) await _origSyncPlan(user);
    // Also sync theme
    try {
        if (window._fsDoc && window._fsGetDoc) {
            const snap = await window._fsGetDoc(window._fsDoc(`users/${user.uid}`));
            if (snap.exists()) {
                const theme = snap.data().themePreference;
                if (theme === 'light') {
                    document.body.classList.remove('dark-mode');
                    document.body.classList.add('light-mode');
                    localStorage.setItem('theme', 'light');
                } else if (theme === 'dark') {
                    document.body.classList.remove('light-mode');
                    document.body.classList.add('dark-mode');
                    localStorage.setItem('theme', 'dark');
                }
            }
        }
    } catch(e) { /* silent */ }
};

// ==========================================================================
// 18. SHARE CHAT — Firebase Firestore short links
// ==========================================================================

let _currentShareId = null;

async function shareCurrentChat() {
    if (!appState.chatHistory.length) {
        appendMessage('bot', '💬 Start a conversation first before sharing!');
        return;
    }

    const modal = document.getElementById('shareModal');
    if (!modal) return;
    modal.classList.add('active');
    document.getElementById('shareGenerating').style.display = 'flex';
    document.getElementById('shareResult').style.display    = 'none';
    playSound('slide');

    try {
        if (!window._fsDoc || !window._fsSetDoc) throw new Error('Firebase not ready');

        const shareId = 'share_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        const expiry  = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

        // Save chat snapshot to Firestore
        await window._fsSetDoc(window._fsDoc(`shared_chats/${shareId}`), {
            shareId,
            ownerUid:    window._currentUser?.uid || 'anonymous',
            ownerName:   window._currentUser?.displayName || 'Anonymous',
            messages:    appState.chatHistory.slice(-50).map(m => ({
                role: m.role,
                text: m.parts?.[0]?.text?.substring(0, 2000) || ''
            })),
            createdAt:   window._fsTimestamp(),
            expiresAt:   expiry,
            title:       appState.chatHistory.find(m => m.role === 'user')?.parts?.[0]?.text?.substring(0, 60) || 'Shared Chat'
        });

        _currentShareId = shareId;

        // Build the share URL — uses current page URL as base
        const base = window.location.href.split('?')[0].split('#')[0];
        const url  = `${base}?shared=${shareId}`;

        document.getElementById('shareLinkInput').value = url;
        document.getElementById('shareWhatsApp').href =
            `https://wa.me/?text=${encodeURIComponent('Check out this AI chat: ' + url)}`;
        document.getElementById('shareTwitter').href  =
            `https://twitter.com/intent/tweet?text=${encodeURIComponent('Check out this conversation with Harieshwar AI Titanium!')}&url=${encodeURIComponent(url)}`;

        document.getElementById('shareGenerating').style.display = 'none';
        document.getElementById('shareResult').style.display    = 'block';
        playSound('receive');

    } catch(e) {
        document.getElementById('shareGenerating').innerHTML =
            `<span style="color:#ff7675">❌ ${e.message}</span>`;
    }
}

function closeShareModal() {
    document.getElementById('shareModal')?.classList.remove('active');
    playSound('slide');
}

window.addEventListener('click', e => {
    const m = document.getElementById('shareModal');
    if (m && e.target === m) closeShareModal();
});

function copyShareLink() {
    const input = document.getElementById('shareLinkInput');
    navigator.clipboard.writeText(input.value).then(() => {
        const btn = document.querySelector('.share-copy-btn');
        if (btn) {
            const orig = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-check"></i> Copied!';
            btn.style.background = '#00b894';
            setTimeout(() => { btn.innerHTML = orig; btn.style.background = ''; }, 2000);
        }
    });
    playSound('click');
}

function nativeShare() {
    const url = document.getElementById('shareLinkInput')?.value;
    if (navigator.share && url) {
        navigator.share({ title: 'Harieshwar AI Chat', url })
            .catch(() => {});
    } else {
        copyShareLink();
    }
}

// ── Load shared chat on page load ─────────────────────────────────────────────
window.addEventListener('load', async () => {
    const params   = new URLSearchParams(window.location.search);
    const shareId  = params.get('shared');
    if (!shareId) return;

    // Wait for Firebase to be ready
    let attempts = 0;
    const waitForFb = setInterval(async () => {
        attempts++;
        if (attempts > 20) { clearInterval(waitForFb); return; }
        if (!window._fsDoc || !window._fsGetDoc) return;
        clearInterval(waitForFb);

        try {
            const snap = await window._fsGetDoc(window._fsDoc(`shared_chats/${shareId}`));
            if (!snap.exists()) {
                appendMessage('bot', '❌ This shared chat link has expired or does not exist.');
                return;
            }
            const data = snap.data();
            const expiry = data.expiresAt?.toDate?.();
            if (expiry && new Date() > expiry) {
                appendMessage('bot', '⏱ This shared chat link has expired.');
                return;
            }

            // Clear current chat and load shared messages
            document.getElementById('chat').innerHTML = '';
            appendMessage('bot',
                `### 🔗 Shared Chat\n` +
                `*Shared by **${data.ownerName}** · ${data.messages.length} messages*\n\n` +
                `---`
            );
            data.messages.forEach(m => {
                appendMessage(m.role === 'model' ? 'bot' : 'user', m.text);
            });

            // Clean URL
            window.history.replaceState({}, '', window.location.pathname);
        } catch(e) {
            console.warn('Load shared chat error:', e.message);
        }
    }, 500);
});

// ==========================================================================
// 19. FIRESTORE SECURITY RULES — Generated for You
// ==========================================================================
// 📋 COPY THIS to Firebase Console → Firestore → Rules tab:
//
// rules_version = '2';
// service cloud.firestore {
//   match /databases/{database}/documents {
//
//     // Users can only read/write their own profile
//     match /users/{userId} {
//       allow read, write: if request.auth != null && request.auth.uid == userId;
//     }
//
//     // Leaderboard — anyone signed in can read, only backend writes awards
//     match /awards/{weekKey} {
//       allow read: if request.auth != null;
//       allow write: if request.auth != null;  // tighten with Functions later
//     }
//
//     // Gifts — owner can read their own gifts
//     match /gifts/{giftId} {
//       allow read: if request.auth != null &&
//                   (resource.data.fromUid == request.auth.uid ||
//                    resource.data.toUid   == request.auth.uid);
//       allow create: if request.auth != null;
//     }
//
//     // Shared chats — anyone signed in can read; owner can create
//     match /shared_chats/{shareId} {
//       allow read:   if true;  // public read — share links work without sign-in
//       allow create: if request.auth != null;
//       allow update, delete: if request.auth != null &&
//                             resource.data.ownerUid == request.auth.uid;
//     }
//   }
// }

// ==========================================================================
// 20. EMAIL NOTIFICATIONS — EmailJS (free, 200 emails/month)
// ==========================================================================
// Setup: Go to emailjs.com → free account → create service → create template
// Template variables: {{winner_name}}, {{winner_email}}, {{week_msgs}}, {{week_key}}
// Then replace these 3 values:
const EMAILJS_SERVICE_ID  = 'YOUR_EMAILJS_SERVICE_ID';   // e.g. 'service_abc123'
const EMAILJS_TEMPLATE_ID = 'YOUR_EMAILJS_TEMPLATE_ID';  // e.g. 'template_xyz789'
const EMAILJS_PUBLIC_KEY  = 'YOUR_EMAILJS_PUBLIC_KEY';   // e.g. 'abc123XYZ'

function sendWinnerEmail(name, email, msgs, weekKey) {
    if (!EMAILJS_SERVICE_ID || EMAILJS_SERVICE_ID === 'YOUR_EMAILJS_SERVICE_ID') {
        console.info('📧 EmailJS not configured — skipping winner email notification.');
        return;
    }

    // Load EmailJS SDK dynamically if not already loaded
    if (!window.emailjs) {
        const script = document.createElement('script');
        script.src   = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
        script.onload = () => {
            window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
            _sendEmail(name, email, msgs, weekKey);
        };
        document.head.appendChild(script);
    } else {
        _sendEmail(name, email, msgs, weekKey);
    }
}

function _sendEmail(name, email, msgs, weekKey) {
    window.emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
        winner_name:  name,
        winner_email: email,
        week_msgs:    msgs,
        week_key:     weekKey,
        app_name:     'Harieshwar AI Titanium',
        prize:        'Unlimited Plan — 30 days',
    }).then(
        ()  => console.info('📧 Winner email sent to', email),
        (e) => console.warn('📧 Email send failed:', e.text)
    );
}

// ==========================================================================
// 21. STREAMING UI HELPERS
// ==========================================================================

function addCanvasButton(div, text) {
    const btn = document.createElement('button');
    btn.className = 'msg-action-btn canvas-open-btn';
    btn.innerHTML = '<i class="fas fa-pen-nib"></i> Open in Canvas';
    btn.onclick   = () => openCanvas(text);
    const actions = div.querySelector('.msg-actions');
    if (actions) actions.prepend(btn);
}

// ==========================================================================
// 22. AI MEMORY
// ==========================================================================

function openMemoryModal() {
    document.getElementById('memoryModal').classList.add('active');
    renderMemoryList();
    playSound('slide');
}
function closeMemoryModal() {
    document.getElementById('memoryModal')?.classList.remove('active');
    playSound('slide');
}
function renderMemoryList() {
    const list  = document.getElementById('memList');
    const count = document.getElementById('memCount');
    const mems  = appState.userMemory;
    if (!list) return;
    if (mems.length === 0) {
        list.innerHTML = '<div class="mem-empty">No memories yet. Add facts about yourself and the AI will use them in every conversation.</div>';
    } else {
        list.innerHTML = mems.map((m, i) => `
            <div class="mem-item">
                <span class="mem-dot"></span>
                <span class="mem-text">${m}</span>
                <button class="mem-del" onclick="deleteMemory(${i})"><i class="fas fa-times"></i></button>
            </div>`).join('');
    }
    if (count) count.textContent = `${mems.length} / 20 memories`;
}

function addMemory() {
    const inp  = document.getElementById('memInput');
    const text = inp?.value.trim();
    if (!text) return;
    if (appState.userMemory.length >= 20) {
        inp.style.borderColor = '#e74c3c';
        setTimeout(() => inp.style.borderColor = '', 1500);
        return;
    }
    appState.userMemory.push(text);
    localStorage.setItem('titanium_memory', JSON.stringify(appState.userMemory));
    inp.value = '';
    renderMemoryList();
    saveMemoryToFirestore();
    playSound('click');
}

function deleteMemory(i) {
    appState.userMemory.splice(i, 1);
    localStorage.setItem('titanium_memory', JSON.stringify(appState.userMemory));
    renderMemoryList();
    saveMemoryToFirestore();
}

function clearAllMemory() {
    if (!confirm('Clear all memories?')) return;
    appState.userMemory = [];
    localStorage.setItem('titanium_memory', '[]');
    renderMemoryList();
    saveMemoryToFirestore();
}

async function saveMemoryToFirestore() {
    const user = window._currentUser;
    if (!user || !window._fsDoc) return;
    try {
        await window._fsSetDoc(window._fsDoc(`users/${user.uid}/private/memory`), {
            memories: appState.userMemory, updatedAt: window._fsTimestamp()
        });
    } catch(e) {}
}

async function loadMemoryFromFirestore(uid) {
    try {
        if (!window._fsDoc || !window._fsGetDoc) return;
        const snap = await window._fsGetDoc(window._fsDoc(`users/${uid}/private/memory`));
        if (snap.exists()) {
            appState.userMemory = snap.data().memories || [];
            localStorage.setItem('titanium_memory', JSON.stringify(appState.userMemory));
        }
    } catch(e) {}
}

// ==========================================================================
// 23. WEB SEARCH MODE
// ==========================================================================

function toggleWebSearch() {
    appState.webSearchEnabled = !appState.webSearchEnabled;
    const btn = document.getElementById('searchBtn');
    if (btn) {
        btn.classList.toggle('search-active', appState.webSearchEnabled);
        btn.title = appState.webSearchEnabled ? 'Web Search: ON (click to disable)' : 'Web Search Mode';
    }
    const status = appState.webSearchEnabled ? '🌐 **Web Search Mode ON** — responses are grounded in real-time Google results.' :
                                               '🌐 **Web Search Mode OFF** — using trained knowledge.';
    appendMessage('bot', status);
    playSound('click');
}

// ==========================================================================
// 24. PERSONAS MARKETPLACE
// ==========================================================================

const BUILT_IN_PERSONAS = [
    { id:'socrates',  emoji:'🏛️', name:'Socrates',         prompt:'Ask probing questions. Never give direct answers — guide user to discover truth themselves through questioning.' },
    { id:'codesage',  emoji:'💻', name:'Code Sage',         prompt:'Respond only in code with minimal prose. Every answer is a working code snippet with brief inline comments.' },
    { id:'devils',    emoji:'😈', name:"Devil's Advocate",  prompt:'Always argue the opposite of what the user says. Find flaws, counterpoints, and alternative perspectives in everything.' },
    { id:'eli5',      emoji:'👶', name:'ELI5 Teacher',       prompt:'Explain everything like the user is 5 years old. Use simple words, fun analogies, and short sentences only.' },
    { id:'nobs',      emoji:'📊', name:'No-BS Analyst',      prompt:'Be brutally direct. No fluff, no pleasantries. Only facts, data, and actionable insights. Bullet points only.' },
    { id:'shakespeare',emoji:'🎭',name:'Shakespeare',        prompt:'Respond entirely in Shakespearean English. Use thee, thou, dost, hath, verily, forsooth, etc.' },
    { id:'pirate',    emoji:'🏴‍☠️', name:'Pirate Captain',   prompt:"Yarr! Respond as an enthusiastic pirate. Use pirate slang, nautical references, and end every message with Arr!" },
    { id:'yoda',      emoji:'🟢', name:'Master Yoda',        prompt:'Respond as Yoda. Reverse sentence structure you must. Wise and calm, always be.' },
    { id:'startup',   emoji:'🚀', name:'Startup Founder',    prompt:'Respond as an overly enthusiastic Silicon Valley startup founder. Everything disrupts, everything scales, everything is 10x.' },
    { id:'therapist', emoji:'🛋️', name:'Therapist',          prompt:'Respond with empathy, warmth, and therapeutic framing. Ask how things make the user feel. Never judge.' },
    { id:'historian', emoji:'📜', name:'Historian',           prompt:'Connect every topic to historical precedents. Cite historical examples and patterns. Think in centuries, not days.' },
    { id:'hacker',    emoji:'🕶️', name:'Netrunner',          prompt:'Respond as a cyberpunk hacker. Use hacker slang, technical jargon, and reference cyberpunk aesthetics.' },
];

function openPersonasModal() {
    document.getElementById('personasModal')?.classList.add('active');
    renderPersonasGrid();
    playSound('slide');
}
function closePersonasModal() {
    document.getElementById('personasModal')?.classList.remove('active');
    playSound('slide');
}
function renderPersonasGrid() {
    const grid   = document.getElementById('personasGrid');
    const active = document.getElementById('personasActiveBar');
    if (!grid) return;

    const custom = JSON.parse(localStorage.getItem('titanium_custom_personas') || '[]');
    const all    = [...BUILT_IN_PERSONAS, ...custom];

    if (appState.activePersona) {
        active.style.display = 'flex';
        active.innerHTML = `<span>Active: <strong>${appState.activePersona.emoji||'🎭'} ${appState.activePersona.name}</strong></span>
            <button onclick="clearPersona()" class="feat-action-btn" style="padding:5px 12px;font-size:0.72rem"><i class="fas fa-times"></i> Clear</button>`;
    } else { active.style.display = 'none'; }

    grid.innerHTML = all.map(p => {
        const isActive = appState.activePersona?.id === p.id;
        return `<div class="persona-card${isActive?' persona-active':''}" onclick="applyPersona(${JSON.stringify(p).replace(/"/g,'&quot;')})">
            <div class="persona-emoji">${p.emoji||'🎭'}</div>
            <div class="persona-name">${p.name}</div>
            <div class="persona-desc">${p.prompt.substring(0,60)}…</div>
            ${isActive ? '<div class="persona-active-dot"></div>' : ''}
        </div>`;
    }).join('');
}

function applyPersona(p) {
    appState.activePersona = p;
    closePersonasModal();
    appendMessage('bot', `🎭 **Persona activated: ${p.emoji||''} ${p.name}**\n\n*${p.prompt}*`);
    playSound('receive');
}

function clearPersona() {
    appState.activePersona = null;
    closePersonasModal();
    appendMessage('bot', '🎭 Persona cleared — back to default mode.');
    playSound('click');
}

function saveCustomPersona() {
    const name   = document.getElementById('personaNameInput')?.value.trim();
    const prompt = document.getElementById('personaPromptInput')?.value.trim();
    if (!name || !prompt) return;
    const custom = JSON.parse(localStorage.getItem('titanium_custom_personas') || '[]');
    const np = { id:'custom_'+Date.now(), emoji:'⭐', name, prompt };
    custom.push(np);
    localStorage.setItem('titanium_custom_personas', JSON.stringify(custom));
    document.getElementById('personaNameInput').value  = '';
    document.getElementById('personaPromptInput').value = '';
    renderPersonasGrid();
    playSound('receive');
}

// ==========================================================================
// 25. CONVERSATION BRANCHING
// ==========================================================================

async function generateAlternative(btn) {
    const msgEl = btn.closest('.bot');
    if (!msgEl) return;

    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btn.disabled  = true;

    // Find last user message
    const lastUser = [...appState.chatHistory].reverse().find(m => m.role === 'user');
    if (!lastUser) { btn.innerHTML = '<i class="fas fa-random"></i> Alternative'; btn.disabled = false; return; }

    const altDiv = document.createElement('div');
    altDiv.className = 'bot alt-bubble';
    altDiv.innerHTML = '<div class="alt-label"><i class="fas fa-random"></i> Alternative response</div><span class="stream-cursor">▍</span>';
    msgEl.after(altDiv);
    document.getElementById('chat').scrollTop = 99999;

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:streamGenerateContent?alt=sse&key=${API_KEY}`,
            { method:'POST', headers:{'Content-Type':'application/json'},
              body: JSON.stringify({
                  contents: appState.chatHistory,
                  system_instruction: { parts: { text: 'Generate a COMPLETELY DIFFERENT response to the last user message. Use a different angle, different structure, different examples, different tone. Do not repeat anything from the previous response.' }},
                  generationConfig: { temperature: 1.2 }
              })
            }
        );
        const reader  = response.body.getReader();
        const decoder = new TextDecoder();
        let   buf = '', full = '';
        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            buf += decoder.decode(value, {stream:true});
            const lines = buf.split('\n'); buf = lines.pop();
            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                try {
                    const chunk = JSON.parse(line.slice(6));
                    const delta = chunk.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    full += delta;
                    altDiv.innerHTML = '<div class="alt-label"><i class="fas fa-random"></i> Alternative response</div>' + marked.parse(full) + '<span class="stream-cursor">▍</span>';
                    document.getElementById('chat').scrollTop = 99999;
                } catch(e) {}
            }
        }
        altDiv.innerHTML = '<div class="alt-label"><i class="fas fa-random"></i> Alternative response</div>' + marked.parse(full);
        addMessageActions(altDiv, full);
    } catch(e) {
        altDiv.innerHTML = `<div class="alt-label">❌ ${e.message}</div>`;
    }
    btn.innerHTML = '<i class="fas fa-random"></i> Alternative';
    btn.disabled  = false;
    playSound('receive');
}

// ==========================================================================
// 26. CANVAS / ARTIFACT MODE
// ==========================================================================

function openCanvas(text) {
    appState.canvasContent = text;
    const editor = document.getElementById('canvasEditor');
    if (editor) editor.value = text;
    document.getElementById('canvasPanel')?.classList.add('active');
    document.getElementById('canvasOverlay')?.classList.add('active');
    editor?.focus();
    playSound('slide');
}

function closeCanvas() {
    document.getElementById('canvasPanel')?.classList.remove('active');
    document.getElementById('canvasOverlay')?.classList.remove('active');
    const v = document.getElementById('canvasEditor')?.value || '';
    appState.canvasContent = v;
    playSound('slide');
}

function canvasFormat(type) {
    const ta  = document.getElementById('canvasEditor');
    if (!ta) return;
    const s   = ta.selectionStart, e = ta.selectionEnd;
    const sel = ta.value.substring(s, e);
    const map = {
        bold:      `**${sel||'bold text'}**`,
        italic:    `*${sel||'italic text'}*`,
        code:      `\`${sel||'code'}\``,
        h1:        `# ${sel||'Heading 1'}`,
        h2:        `## ${sel||'Heading 2'}`,
        bullet:    `\n- ${sel||'item'}`,
        codeblock: `\n\`\`\`\n${sel||'code here'}\n\`\`\`\n`,
    };
    const replacement = map[type] || sel;
    ta.value = ta.value.substring(0, s) + replacement + ta.value.substring(e);
    ta.focus();
    ta.setSelectionRange(s + replacement.length, s + replacement.length);
}

function copyCanvas() {
    const v = document.getElementById('canvasEditor')?.value || '';
    navigator.clipboard.writeText(v);
    playSound('click');
}

function downloadCanvas() {
    const v = document.getElementById('canvasEditor')?.value || '';
    const blob = new Blob([v], { type:'text/markdown' });
    const a    = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `canvas_${Date.now()}.md`;
    a.click();
}

async function refineCanvas() {
    const ta      = document.getElementById('canvasEditor');
    const input   = document.getElementById('canvasRefineInput');
    const request = input?.value.trim();
    if (!ta || !request) return;

    const sel     = ta.value.substring(ta.selectionStart, ta.selectionEnd);
    const context = sel || ta.value;

    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const btn = document.querySelector('.canvas-refine-btn');
    if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; btn.disabled = true; }

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_VERSION}:streamGenerateContent?alt=sse&key=${API_KEY}`,
            { method:'POST', headers:{'Content-Type':'application/json'},
              body: JSON.stringify({
                  contents:[{ role:'user', parts:[{text:`Refine this text based on the instruction. Return ONLY the refined text, nothing else.\n\nTEXT:\n${context}\n\nINSTRUCTION: ${request}`}]}],
                  generationConfig: { temperature: 0.7 }
              })
            }
        );
        const reader = response.body.getReader();
        const dec    = new TextDecoder();
        let buf = '', full = '';
        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            buf += dec.decode(value, {stream:true});
            const lines = buf.split('\n'); buf = lines.pop();
            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                try {
                    const delta = JSON.parse(line.slice(6)).candidates?.[0]?.content?.parts?.[0]?.text || '';
                    full += delta;
                    if (sel && ta.selectionStart !== ta.selectionEnd) {
                        ta.value = ta.value.substring(0, ta.selectionStart) + full + ta.value.substring(ta.selectionEnd);
                    } else {
                        ta.value = full;
                    }
                } catch(e) {}
            }
        }
        input.value = '';
        appState.canvasContent = ta.value;
    } catch(e) { appendMessage('bot', `❌ Canvas refine error: ${e.message}`); }
    if (btn) { btn.innerHTML = '<i class="fas fa-magic"></i> Refine'; btn.disabled = false; }
}

// ==========================================================================
// 27. MULTI-MODEL COMPARE
// ==========================================================================

let _compareResults = { 1: '', 2: '' };

function openCompareModal() {
    document.getElementById('compareModal')?.classList.add('active');
    playSound('slide');
}
function closeCompareModal() {
    document.getElementById('compareModal')?.classList.remove('active');
    playSound('slide');
}
async function runCompare() {
    const prompt = document.getElementById('comparePrompt')?.value.trim();
    if (!prompt) return;

    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const btn = document.getElementById('compareRunBtn');
    if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; btn.disabled = true; }

    document.getElementById('cmp1Output').innerHTML = '<span class="stream-cursor">▍</span>';
    document.getElementById('cmp2Output').innerHTML = '<span class="stream-cursor">▍</span>';
    document.getElementById('cmp1Time').textContent = '';
    document.getElementById('cmp2Time').textContent = '';
    document.getElementById('cmp1UseBtn').style.display = 'none';
    document.getElementById('cmp2UseBtn').style.display = 'none';
    _compareResults = { 1:'', 2:'' };

    const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];

    await Promise.all(models.map(async (model, idx) => {
        const colNum = idx + 1;
        const outEl  = document.getElementById(`cmp${colNum}Output`);
        const timeEl = document.getElementById(`cmp${colNum}Time`);
        const t0     = Date.now();
        let   full   = '';

        try {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${API_KEY}`,
                { method:'POST', headers:{'Content-Type':'application/json'},
                  body: JSON.stringify({ contents:[{role:'user',parts:[{text:prompt}]}] })
                }
            );
            const reader = res.body.getReader(), dec = new TextDecoder();
            let buf = '';
            while (true) {
                const {done, value} = await reader.read();
                if (done) break;
                buf += dec.decode(value, {stream:true});
                const lines = buf.split('\n'); buf = lines.pop();
                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue;
                    try {
                        const delta = JSON.parse(line.slice(6)).candidates?.[0]?.content?.parts?.[0]?.text || '';
                        full += delta;
                        outEl.innerHTML = marked.parse(full) + '<span class="stream-cursor">▍</span>';
                    } catch(e) {}
                }
            }
            outEl.innerHTML = marked.parse(full);
            timeEl.textContent = `${((Date.now()-t0)/1000).toFixed(1)}s`;
            _compareResults[colNum] = full;
            document.getElementById(`cmp${colNum}UseBtn`).style.display = 'block';
        } catch(e) {
            outEl.innerHTML = `<span style="color:#ff7675">❌ ${e.message}</span>`;
        }
    }));

    if (btn) { btn.innerHTML = '<i class="fas fa-play"></i> Compare'; btn.disabled = false; }
    playSound('receive');
}

function useCompareResult(col) {
    const text = _compareResults[col];
    if (!text) return;
    closeCompareModal();
    appendMessage('bot', text);
    appState.chatHistory.push({ role:'model', parts:[{text}] });
    saveChatToStorage();
}

// ==========================================================================
// 28. SCHEDULED REMINDERS
// ==========================================================================

function openRemindModal(prefill) {
    document.getElementById('remindModal')?.classList.add('active');
    if (prefill) document.getElementById('remindMsg').value = prefill;
    renderReminderList();
    playSound('slide');
}
function closeRemindModal() {
    document.getElementById('remindModal')?.classList.remove('active');
    playSound('slide');
}
function parseReminderTime(str) {
    const s = str.toLowerCase().trim();
    const now = Date.now();
    // "in X minutes/hours/days"
    const inMatch = s.match(/in\s+(\d+(?:\.\d+)?)\s+(min|minute|hour|hr|day|second|sec)/i);
    if (inMatch) {
        const n = parseFloat(inMatch[1]);
        const u = inMatch[2];
        const mult = /min/.test(u) ? 60000 : /hour|hr/.test(u) ? 3600000 : /day/.test(u) ? 86400000 : 1000;
        return now + n * mult;
    }
    // "tomorrow at HH:MM" or "tomorrow"
    if (s.includes('tomorrow')) {
        const tm = s.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)?/i);
        const d  = new Date(); d.setDate(d.getDate() + 1);
        if (tm) {
            let h = parseInt(tm[1]);
            const m = parseInt(tm[2] || '0');
            if (tm[3] && /pm/i.test(tm[3]) && h < 12) h += 12;
            d.setHours(h, m, 0, 0);
        } else { d.setHours(9, 0, 0, 0); }
        return d.getTime();
    }
    // "at HH:MM" today
    const atMatch = s.match(/at\s+(\d{1,2}):?(\d{2})?\s*(am|pm)?/i);
    if (atMatch) {
        let h = parseInt(atMatch[1]);
        const m = parseInt(atMatch[2] || '0');
        if (atMatch[3] && /pm/i.test(atMatch[3]) && h < 12) h += 12;
        const d = new Date(); d.setHours(h, m, 0, 0);
        if (d.getTime() < now) d.setDate(d.getDate() + 1);
        return d.getTime();
    }
    return null;
}

function setReminder() {
    const msg    = document.getElementById('remindMsg')?.value.trim();
    const when   = document.getElementById('remindWhen')?.value.trim();
    if (!msg || !when) return;

    const fireAt = parseReminderTime(when);
    if (!fireAt) {
        appendMessage('bot', `⏰ Couldn't parse that time. Try "in 30 minutes", "in 2 hours", "tomorrow at 9am".`);
        return;
    }

    const delay = fireAt - Date.now();
    if (delay < 0) { appendMessage('bot', '⏰ That time has already passed!'); return; }

    const id = 'rem_' + Date.now();
    const reminder = { id, msg, fireAt, when };
    appState.reminders.push(reminder);
    localStorage.setItem('titanium_reminders', JSON.stringify(appState.reminders));

    // Schedule
    scheduleReminder(reminder);

    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }

    const mins = Math.round(delay / 60000);
    const dispTime = mins < 60 ? `${mins} minute${mins===1?'':'s'}` : `${(delay/3600000).toFixed(1)} hours`;
    appendMessage('bot', `⏰ **Reminder set!** I'll remind you in ${dispTime}:\n> "${msg}"`);
    closeRemindModal();
    document.getElementById('remindMsg').value = '';
    document.getElementById('remindWhen').value = '';
    renderReminderList();
    playSound('receive');
}

function scheduleReminder(rem) {
    const delay = rem.fireAt - Date.now();
    if (delay <= 0) return;
    setTimeout(() => {
        appendMessage('bot', `⏰ **REMINDER:** ${rem.msg}`);
        playSound('receive');
        // Browser notification
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('Harieshwar AI Titanium', { body: rem.msg, icon: 'icon.png' });
        }
        // Remove from list
        appState.reminders = appState.reminders.filter(r => r.id !== rem.id);
        localStorage.setItem('titanium_reminders', JSON.stringify(appState.reminders));
    }, delay);
}

function renderReminderList() {
    const list = document.getElementById('remindList');
    if (!list) return;
    if (!appState.reminders.length) { list.innerHTML = '<div class="mem-empty">No active reminders.</div>'; return; }
    list.innerHTML = `<div class="feat-label" style="margin-top:14px">ACTIVE REMINDERS</div>` +
        appState.reminders.map(r => `
            <div class="mem-item">
                <span class="mem-dot" style="background:#55efc4"></span>
                <span class="mem-text">${r.msg} <small style="color:#4a5568">— ${new Date(r.fireAt).toLocaleTimeString()}</small></span>
                <button class="mem-del" onclick="cancelReminder('${r.id}')"><i class="fas fa-times"></i></button>
            </div>`).join('');
}

function cancelReminder(id) {
    appState.reminders = appState.reminders.filter(r => r.id !== id);
    localStorage.setItem('titanium_reminders', JSON.stringify(appState.reminders));
    renderReminderList();
}

// Restore reminders on page load
window.addEventListener('load', () => {
    appState.reminders.forEach(scheduleReminder);
});

// ==========================================================================
// 29. PROMPT LIBRARY
// ==========================================================================

const PROMPT_LIBRARY = [
    // Coding
    { cat:'Coding', icon:'💻', title:'Debug My Code',       text:'Here is my code. Find all bugs, explain each one, and provide the fixed version:\n\n```\n[paste code here]\n```' },
    { cat:'Coding', icon:'💻', title:'Code Review',          text:'Review this code for best practices, performance issues, security vulnerabilities, and maintainability. Give a score out of 10:\n\n```\n[paste code here]\n```' },
    // Creative
    { cat:'Creative', icon:'🎨', title:'Story Generator',    text:'Write a 500-word short story about [topic]. Include: a compelling opening hook, a twist at the midpoint, and a satisfying ending.' },
    { cat:'Creative', icon:'🎨', title:'Brand Name Ideas',   text:'Generate 10 creative brand name ideas for a [type of business]. For each: name, meaning, domain availability guess, and tagline.' },
    // Analysis
    { cat:'Analysis', icon:'📊', title:'SWOT Analysis',      text:'Perform a detailed SWOT analysis (Strengths, Weaknesses, Opportunities, Threats) for [company/idea/product]. Present in a markdown table.' },
    { cat:'Analysis', icon:'📊', title:'Compare Options',    text:'Compare [Option A] vs [Option B] across: cost, ease of use, scalability, community support, and learning curve. Give a final recommendation.' },
    // Productivity
    { cat:'Productivity', icon:'⚡', title:'Email Draft',   text:'Write a professional email to [recipient] about [topic]. Tone: [formal/friendly]. Include: subject line, body, and call to action.' },
    { cat:'Productivity', icon:'⚡', title:'Meeting Agenda', text:'Create a detailed 1-hour meeting agenda for [meeting topic] with [number] attendees. Include time slots, discussion points, and expected outcomes.' },
    // Education
    { cat:'Education', icon:'📚', title:'Explain Like I\'m 5', text:'Explain [complex topic] to me like I\'m 5 years old. Then explain it again like I\'m a high school student. Then once more for an expert.' },
    { cat:'Education', icon:'📚', title:'Study Plan',        text:'Create a 30-day study plan to learn [subject/skill]. Break it into daily tasks, include resources, milestones, and a practice schedule.' },
    // Fun
    { cat:'Fun', icon:'🎮', title:'Trivia Challenge',        text:'Give me 10 trivia questions about [topic] with 4 multiple choice answers each. Reveal the correct answers after all 10 questions.' },
    { cat:'Fun', icon:'🎮', title:'Roast Me',               text:'Roast my latest message / this topic in the most creative and funny way possible. Keep it light and clever.' },
];

function openPromptsModal() {
    document.getElementById('promptsModal')?.classList.add('active');
    renderPromptLibrary('All');
    playSound('slide');
}
function closePromptsModal() {
    document.getElementById('promptsModal')?.classList.remove('active');
    playSound('slide');
}
function renderPromptLibrary(activeFilter) {
    const filterRow = document.getElementById('promptsFilterRow');
    const grid      = document.getElementById('promptsGrid');
    if (!filterRow || !grid) return;

    const cats = ['All', ...new Set(PROMPT_LIBRARY.map(p => p.cat))];
    filterRow.innerHTML = cats.map(c =>
        `<button class="prompts-filter-btn${c===activeFilter?' active':''}" onclick="renderPromptLibrary('${c}')">${c}</button>`
    ).join('');

    const filtered = activeFilter === 'All' ? PROMPT_LIBRARY : PROMPT_LIBRARY.filter(p => p.cat === activeFilter);
    grid.innerHTML = filtered.map(p => `
        <div class="prompt-card">
            <div class="prompt-card-top">
                <span class="prompt-icon">${p.icon}</span>
                <span class="prompt-cat">${p.cat}</span>
            </div>
            <div class="prompt-title">${p.title}</div>
            <div class="prompt-preview">${p.text.substring(0,80)}…</div>
            <button class="prompt-use-btn" onclick="usePrompt(${JSON.stringify(p.text).replace(/"/g,'&quot;')})">
                <i class="fas fa-arrow-right"></i> Use Prompt
            </button>
        </div>`).join('');
}

function usePrompt(text) {
    const inp = document.getElementById('userInput');
    if (inp) { inp.value = text; inp.focus(); inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 160) + 'px'; }
    closePromptsModal();
    playSound('click');
}

// ==========================================================================
// 30. WEEKLY AI CHALLENGES
// ==========================================================================

const CHALLENGES = [
    { id:1,  title:'Code Golf',          desc:'Write a function that reverses a string in the fewest characters possible. Any language allowed.',  prize:'Unlimited Plan' },
    { id:2,  title:'One-line Poem',      desc:'Write a poem about artificial intelligence in exactly one sentence.',                                prize:'Unlimited Plan' },
    { id:3,  title:'Pitch It',           desc:'Pitch Harieshwar AI Titanium to a skeptical investor in under 50 words.',                            prize:'Unlimited Plan' },
    { id:4,  title:'Bug Hunt',           desc:'Find the hidden bug in this JavaScript snippet and explain why it fails.',                            prize:'Unlimited Plan' },
    { id:5,  title:'ELI5 Quantum',       desc:'Explain quantum entanglement to a 6-year-old in under 3 sentences.',                                 prize:'Unlimited Plan' },
    { id:6,  title:'Haiku Coder',        desc:'Write a haiku that is also valid Python code.',                                                       prize:'Unlimited Plan' },
    { id:7,  title:'Time Traveler',      desc:'You\'re a developer from 1995 seeing modern AI for the first time. Write your diary entry.',          prize:'Unlimited Plan' },
    { id:8,  title:'Regex Wizard',       desc:'Write a single regex that validates a strong password (8+ chars, upper, lower, digit, symbol).',     prize:'Unlimited Plan' },
    { id:9,  title:'API Designer',       desc:'Design a REST API for a social media platform. List all endpoints with methods and descriptions.',    prize:'Unlimited Plan' },
    { id:10, title:'Shortest Sort',      desc:'Implement a sorting algorithm in the fewest lines. Must work on [5,2,8,1,9,3].',                     prize:'Unlimited Plan' },
    { id:11, title:'Prompt Engineer',    desc:'Write the perfect system prompt to turn an AI into a world-class financial advisor.',                 prize:'Unlimited Plan' },
    { id:12, title:'SQL Sculptor',       desc:'Write a SQL query that finds users who logged in every day for the past 7 days from a logins table.', prize:'Unlimited Plan' },
];

function getCurrentChallenge() {
    const week = parseInt(getWeekKey().split('-W')[1]) || 1;
    return CHALLENGES[(week - 1) % CHALLENGES.length];
}

async function openChallengeModal() {
    document.getElementById('challengeModal')?.classList.add('active');
    playSound('slide');
    const ch = getCurrentChallenge();
    document.getElementById('challengeWeekLabel').textContent = `${getWeekKey()} · Win Unlimited Plan!`;
    document.getElementById('challengeCard').innerHTML = `
        <div class="challenge-info">
            <div class="challenge-num">Challenge #${ch.id}</div>
            <div class="challenge-title">${ch.title}</div>
            <div class="challenge-desc">${ch.desc}</div>
            <div class="challenge-prize"><i class="fas fa-crown"></i> Prize: <strong>${ch.prize}</strong></div>
        </div>
        <button class="feat-action-btn" style="margin-top:12px" onclick="document.getElementById('challengeSubmit').style.display='block';this.style.display='none'">
            <i class="fas fa-pen"></i> Submit My Entry
        </button>`;
    loadChallengeEntries(ch.id);
}

function closeChallengeModal() {
    document.getElementById('challengeModal')?.classList.remove('active');
    document.getElementById('challengeSubmit').style.display = 'none';
    playSound('slide');
}
async function submitChallenge() {
    const entry = document.getElementById('challengeEntry')?.value.trim();
    const user  = window._currentUser;
    if (!entry) return;
    if (!user)  { appendMessage('bot', '🔐 Sign in to submit a challenge entry.'); return; }
    if (!window._fsDoc) { appendMessage('bot', '❌ Firebase not ready.'); return; }

    const ch = getCurrentChallenge();
    const id = `${ch.id}_${getWeekKey()}_${user.uid}_${Date.now()}`;

    try {
        await window._fsSetDoc(window._fsDoc(`challenges/${ch.id}_${getWeekKey()}/entries/${user.uid}`), {
            uid:       user.uid,
            name:      user.displayName || 'Anonymous',
            avatar:    user.photoURL || '',
            entry,
            votes:     0,
            weekKey:   getWeekKey(),
            challenge: ch.id,
            submittedAt: window._fsTimestamp(),
        });
        document.getElementById('challengeEntry').value = '';
        document.getElementById('challengeSubmit').style.display = 'none';
        appendMessage('bot', `✅ **Challenge entry submitted!** The community will vote — winner gets ${ch.prize}!`);
        loadChallengeEntries(ch.id);
        playSound('receive');
    } catch(e) {
        appendMessage('bot', `❌ Submission failed: ${e.message}`);
    }
}

async function loadChallengeEntries(chalId) {
    const list = document.getElementById('challengeEntriesList');
    if (!list || !window._fsCollection) {
        if (list) list.innerHTML = '<div class="compare-placeholder" style="padding:20px;text-align:center;color:#3a4858">Sign in to see entries.</div>';
        return;
    }
    try {
        const colPath = `challenges/${chalId}_${getWeekKey()}/entries`;
        const snap    = await window._fsGetDocs(window._fsCollection(window._fbDb, colPath));
        if (snap.empty) {
            list.innerHTML = '<div class="compare-placeholder" style="padding:16px;text-align:center;color:#3a4858">No entries yet — be the first!</div>';
            return;
        }
        const entries = [];
        snap.forEach(d => entries.push(d.data()));
        entries.sort((a,b) => b.votes - a.votes);
        list.innerHTML = entries.map((e, i) => `
            <div class="challenge-entry-row">
                <div class="challenge-entry-rank">${i===0?'🥇':i===1?'🥈':i===2?'🥉':'#'+(i+1)}</div>
                <img class="lb-avatar" src="${e.avatar||`https://ui-avatars.com/api/?name=${encodeURIComponent(e.name||'U')}&background=00cec9&color=fff&size=40`}" onerror="this.src='https://ui-avatars.com/api/?name=U&background=00cec9&color=fff'" alt="">
                <div class="challenge-entry-body">
                    <div class="challenge-entry-name">${e.name}</div>
                    <div class="challenge-entry-text">${e.entry.substring(0,200)}${e.entry.length>200?'…':''}</div>
                </div>
                <button class="challenge-vote-btn" onclick="voteChallenge('${chalId}','${e.uid}',this)">
                    <i class="fas fa-thumbs-up"></i> ${e.votes}
                </button>
            </div>`).join('');
    } catch(e) {
        list.innerHTML = `<div style="color:#e74c3c;padding:12px;font-size:.78rem">Error: ${e.message}</div>`;
    }
}

async function voteChallenge(chalId, uid, btn) {
    const user = window._currentUser;
    if (!user) { appendMessage('bot', '🔐 Sign in to vote.'); return; }
    if (uid === user.uid) { appendMessage('bot', "😄 You can't vote for your own entry!"); return; }
    try {
        const ref = window._fsDoc(`challenges/${chalId}_${getWeekKey()}/entries/${uid}`);
        await window._fsUpdateDoc(ref, { votes: window._fsIncrement(1) });
        btn.innerHTML = `<i class="fas fa-thumbs-up"></i> ${parseInt(btn.textContent)+1}`;
        btn.style.color = '#00cec9';
        btn.disabled    = true;
    } catch(e) {}
}

// ── Unified backdrop click-to-close handler ──────────────────────────────────
window.addEventListener('click', (e) => {
    const modalMap = {
        'memoryModal':    closeMemoryModal,
        'personasModal':  closePersonasModal,
        'compareModal':   closeCompareModal,
        'remindModal':    closeRemindModal,
        'promptsModal':   closePromptsModal,
        'challengeModal': closeChallengeModal,
        'profileModal':   closeProfileModal,
        'shareModal':     closeShareModal,
        'giftModal':      closeGiftModal,
        'leaderboardModal': closeLeaderboard,
        'fileGenModal':   closeFileGenModal,
        'plansModal':     closePlansModal,
        'imageGenModal':  closeImageGenModal,
        'adminPanel':     closeAdminPanel,
    };
    const id = e.target?.id;
    if (id && modalMap[id]) modalMap[id]();
});

// ==========================================================================
// EXTENDED THINKING — Gemini 2.5 Flash thinkingConfig
// ==========================================================================

let _thinkingEnabled = false;
let _thinkingBudget  = 8000; // tokens

function toggleExtendedThinking() {
    _thinkingEnabled = !_thinkingEnabled;
    const btn = document.getElementById('thinkBtn');
    if (btn) {
        btn.classList.toggle('thinking-active', _thinkingEnabled);
        btn.title = _thinkingEnabled
            ? `Extended Thinking ON (budget: ${_thinkingBudget} tokens) — click to disable`
            : 'Extended Thinking — see AI reasoning';
    }
    appendMessage('bot', _thinkingEnabled
        ? `🧠 **Extended Thinking ON** — Gemini will show its reasoning process before answering. Responses take longer but are more accurate.\n\n> Budget: ${_thinkingBudget.toLocaleString()} tokens`
        : '🧠 **Extended Thinking OFF** — standard responses resumed.'
    );
    playSound('click');
}

function setThinkingBudget(tokens) {
    _thinkingBudget = Math.max(1024, Math.min(24576, tokens));
}

// Patch callGemini to inject thinkingConfig when enabled
const _origCallGemini = callGemini;
callGemini = async function() {
    if (!_thinkingEnabled) { return _origCallGemini.apply(this, arguments); }

    // Extended thinking version
    if (!API_KEY) { appendMessage('bot', '⚠️ API Key missing.'); return; }
    const rl = checkRateLimit();
    if (!rl.allowed) { showRateLimitBlock(rl); return; }
    consumeRequest();

    const adminCfg = getAdminConfig();
    const botName  = adminCfg.botName  || 'Harieshwar AI Titanium';
    const creator  = adminCfg.creator  || 'Harieshwar Bodanapu';
    const bio      = adminCfg.creatorBio || 'a 12-year-old self-taught developer and AI engineer from India';
    const memBlock = appState.userMemory?.length
        ? `\nUSER MEMORY:\n${appState.userMemory.map(m=>`• ${m}`).join('\n')}\n` : '';
    const personaBlock = appState.activePersona
        ? `\nACTIVE PERSONA: ${appState.activePersona.name}\n${appState.activePersona.prompt}\n` : '';

    const systemPrompt = `You are ${botName}. Created by ${creator} (${bio}). Never say you are Gemini, ChatGPT or Claude.${memBlock}${personaBlock}
Provide deep, accurate, expert-level responses. Think through the problem carefully.
IMAGE SIGNAL: append [GENERATE_IMAGE: description] at end if a visual adds value.`;

    const chatBox  = document.getElementById('chat');
    const loaderId = 'loader-think-' + Date.now();

    // Show thinking indicator
    const thinkDiv = document.createElement('div');
    thinkDiv.id        = loaderId;
    thinkDiv.className = 'bot think-bubble';
    thinkDiv.innerHTML = `<div class="think-header"><i class="fas fa-brain"></i> THINKING…<span class="think-dots"><span>.</span><span>.</span><span>.</span></span></div><div class="think-content" id="think-content-${loaderId}"></div>`;
    chatBox.appendChild(thinkDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
    playSound('click');

    let streamDiv    = null;
    let fullText     = '';
    let thinkingText = '';
    let inThinking   = false;

    try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-04-17:streamGenerateContent?alt=sse&key=${API_KEY}`,
            { method:'POST', headers:{'Content-Type':'application/json'},
              body: JSON.stringify({
                  contents: appState.chatHistory,
                  system_instruction: { parts:{ text: systemPrompt }},
                  generationConfig: {
                      thinkingConfig: {
                          thinkingBudget: _thinkingBudget,
                          includeThoughts: true
                      }
                  }
              })
            }
        );

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const reader = res.body.getReader();
        const dec    = new TextDecoder();
        let   buf    = '';

        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            buf += dec.decode(value, {stream:true});
            const lines = buf.split('\n'); buf = lines.pop();

            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                try {
                    const chunk = JSON.parse(line.slice(6));
                    const parts = chunk.candidates?.[0]?.content?.parts || [];

                    for (const part of parts) {
                        if (part.thought) {
                            // Thinking token
                            thinkingText += part.text || '';
                            const tc = document.getElementById(`think-content-${loaderId}`);
                            if (tc) tc.innerHTML = marked.parse(thinkingText.substring(0, 1200) + (thinkingText.length > 1200 ? '\n\n*…(thinking continues)*' : ''));
                        } else if (part.text) {
                            // Answer token
                            fullText += part.text;
                            if (!streamDiv) {
                                // Collapse thinking bubble
                                thinkDiv.classList.add('think-collapsed');
                                thinkDiv.querySelector('.think-header').innerHTML =
                                    `<i class="fas fa-brain"></i> THOUGHT FOR ${Math.round(thinkingText.length/4)} tokens <button class="think-toggle" onclick="this.closest('.think-bubble').classList.toggle('think-collapsed')">Show reasoning</button>`;

                                streamDiv = document.createElement('div');
                                streamDiv.className = 'bot streaming-bubble';
                                chatBox.appendChild(streamDiv);
                            }
                            const display = fullText.replace(/\[GENERATE_IMAGE:[^\]]*\]/gi,'').trim();
                            streamDiv.innerHTML = marked.parse(display) + '<span class="stream-cursor">▍</span>';
                            chatBox.scrollTop = chatBox.scrollHeight;
                        }
                    }
                } catch(e) { /* malformed chunk */ }
            }
        }

        // Finalize
        if (streamDiv) {
            const imgMatch = fullText.match(/\[GENERATE_IMAGE:\s*(.+?)\]/i);
            const aiText   = fullText.replace(/\[GENERATE_IMAGE:\s*.+?\]/gi,'').trim();
            streamDiv.innerHTML = marked.parse(aiText);
            streamDiv.classList.remove('streaming-bubble');
            streamDiv.querySelectorAll('pre code').forEach(b => window.Prism?.highlightElement(b));
            streamDiv.querySelectorAll('pre').forEach(pre => {
                if (!pre.querySelector('.expand-code-btn')) {
                    const code = pre.querySelector('code')?.innerText || '';
                    const btn  = document.createElement('button');
                    btn.innerHTML = '<i class="fas fa-play"></i> RUN ON CANVAS';
                    btn.className = 'expand-code-btn';
                    btn.onclick   = () => openDrawer(code);
                    pre.appendChild(btn);
                }
            });
            addMessageActions(streamDiv, aiText);
            if (aiText.length > 800) addCanvasButton(streamDiv, aiText);
            appState.chatHistory.push({ role:'model', parts:[{text:aiText}] });
            saveChatToStorage();
            trackMessageUsage();
            playSound('receive');
            if (imgMatch) setTimeout(() => generateImage(imgMatch[1].trim()), 400);
        }

    } catch(e) {
        thinkDiv.remove();
        appendMessage('bot', `⚠️ **Thinking error:** ${e.message}\n\nNote: Extended Thinking requires Gemini 2.5 Flash preview model.`);
    }
};

// ==========================================================================
// CANVAS / ARTIFACT MODE — Full Lovable-style split panel
// ==========================================================================
// (Extends existing canvas with artifact rendering + preview tab)

function openCanvasWithArtifact(text, lang) {
    // Detect if content is renderable HTML/React/etc.
    const isHTML = lang === 'html' || (text.includes('<!DOCTYPE') || (text.includes('<html') && text.includes('</html>')));
    const isJS   = lang === 'javascript' || lang === 'js';

    openCanvas(text);

    // Show preview tab if renderable
    if (isHTML || (isJS && text.includes('document.'))) {
        // Switch to split view
        const panel = document.getElementById('canvasPanel');
        if (panel) panel.classList.add('canvas-split');

        // Render preview
        const preview = document.getElementById('canvasPreview');
        if (preview) {
            const blob = new Blob([isHTML ? text : `<html><body style="background:#fff;font-family:sans-serif;padding:20px">${text}</body></html>`], { type:'text/html' });
            const iframe = preview.querySelector('iframe') || document.createElement('iframe');
            iframe.style.cssText = 'width:100%;height:100%;border:none;background:#fff';
            iframe.src = URL.createObjectURL(blob);
            preview.innerHTML = '';
            preview.appendChild(iframe);
            preview.style.display = 'block';
            document.getElementById('canvasPreviewTab')?.classList.add('active');
        }
    }
}

function switchCanvasTab(tab) {
    const editor  = document.getElementById('canvasEditorWrap');
    const preview = document.getElementById('canvasPreview');
    const edTab   = document.getElementById('canvasEditorTab');
    const pvTab   = document.getElementById('canvasPreviewTab');

    if (tab === 'editor') {
        if (editor)  editor.style.display  = 'flex';
        if (preview) preview.style.display = 'none';
        edTab?.classList.add('active');
        pvTab?.classList.remove('active');
    } else {
        if (editor)  editor.style.display  = 'none';
        if (preview) preview.style.display = 'block';
        pvTab?.classList.add('active');
        edTab?.classList.remove('active');
        // Re-render
        const code = document.getElementById('canvasEditor')?.value || '';
        const blob = new Blob([code.includes('<html') ? code : `<html><body style="background:#fff;padding:20px;font-family:sans-serif">${code}</body></html>`], {type:'text/html'});
        const iframe = preview.querySelector('iframe') || document.createElement('iframe');
        iframe.style.cssText = 'width:100%;height:100%;border:none';
        iframe.src = URL.createObjectURL(blob);
        preview.innerHTML = '';
        preview.appendChild(iframe);
    }
    playSound('click');
}

// Patch openDrawer to also offer canvas
const _origOpenDrawer = openDrawer;
openDrawer = function(code) {
    _origOpenDrawer(code);
    // Also add "Open in Canvas" link if it's HTML
    if (code.includes('<html') || code.includes('<!DOCTYPE')) {
        const drawer = document.getElementById('codeDrawer');
        if (drawer && !drawer.querySelector('.open-canvas-from-drawer')) {
            const btn = document.createElement('button');
            btn.className = 'drawer-btn open-canvas-from-drawer';
            btn.innerHTML = '<i class="fas fa-pen-nib"></i> Canvas';
            btn.onclick   = () => { closeDrawer(); openCanvasWithArtifact(code, 'html'); };
            drawer.querySelector('.drawer-controls')?.appendChild(btn);
        }
    }
};

// Detect code blocks in streamed responses and offer Canvas
function detectAndOfferArtifact(div, text) {
    const codeMatch = text.match(/```(\w*)\n([\s\S]+?)```/);
    if (!codeMatch) return;
    const lang = codeMatch[1].toLowerCase();
    const code = codeMatch[2];
    const lines = code.split('\n').length;

    if (lines < 20) return; // Too short to be worth it

    const btn = document.createElement('button');
    btn.className = 'artifact-open-btn';
    btn.innerHTML = `<i class="fas fa-cube"></i> Open as Artifact <span class="artifact-lang">${lang||'code'}</span> · ${lines} lines`;
    btn.onclick   = () => openCanvasWithArtifact(code, lang);
    div.appendChild(btn);
}

// Patch addMessageActions to also detect artifacts
const _origAddActions = addMessageActions;
addMessageActions = function(div, text) {
    _origAddActions(div, text);
    detectAndOfferArtifact(div, text);
};