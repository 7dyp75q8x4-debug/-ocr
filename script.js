/* =========================
   script.js — 診断表示追加版
   APIキー変更機能追加
   既存機能は維持
   ========================= */
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const qBtn = document.getElementById("qMode");
const aBtn = document.getElementById("aMode");
const camBtn = document.getElementById("camera-btn");
const clearBtn = document.getElementById("clear-btn");
const qResults = document.getElementById("q-results");
const aResults = document.getElementById("a-results");

let currentMode = "Q";
let stream = null;
let lastQNumbers = [];
let answerHistory = new Set();
const savedANumbers = new Map();
let visionApiKey = null;
const INTERVAL_MS = 1000;

// ================== 一時診断表示 ==================
function showVisionDebug(message) {
    let panel = document.getElementById("vision-debug-panel");

    if (!panel) {
        panel = document.createElement("pre");
        panel.id = "vision-debug-panel";
        panel.style.cssText =
            "position:fixed;left:8px;right:8px;bottom:8px;" +
            "z-index:99999;max-height:35vh;overflow:auto;" +
            "white-space:pre-wrap;word-break:break-word;" +
            "background:#fff3cd;color:#222;" +
            "border:2px solid #d39e00;border-radius:8px;" +
            "padding:10px;font:13px/1.4 monospace;";
        document.body.appendChild(panel);
    }

    panel.textContent = "Vision API 診断\n" + message;
}

// ================== APIキー ==================
async function askForApiKeyIfNeeded() {
    const params = new URLSearchParams(location.search);

    // URLに ?changeKey=1 がある場合、新しいキーに変更
    if (params.get("changeKey") === "1") {
        const key = prompt("新しいVision API Keyを入力してください");

        if (!key || !key.trim()) {
            alert("APIキーが必要です");
            return askForApiKeyIfNeeded();
        }

        visionApiKey = key.trim();
        localStorage.setItem("vision_api_key", visionApiKey);

        history.replaceState({}, "", location.pathname);

        alert("新しいAPIキーを保存しました！");
        return;
    }

    // 通常時は保存済みキーを使用
    visionApiKey = localStorage.getItem("vision_api_key");

    if (visionApiKey) return;

    const key = prompt("Vision API Key を入力してください");

    if (!key || !key.trim()) {
        alert("APIキーが必要です");
        return askForApiKeyIfNeeded();
    }

    visionApiKey = key.trim();
    localStorage.setItem("vision_api_key", visionApiKey);
}

// ================== カメラ ==================
async function startCamera() {
    try {
        if (stream) stream.getTracks().forEach(t => t.stop());

        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: "environment" },
                aspectRatio: { exact: 16 / 9 },
                width: { ideal: 1920 },
                height: { ideal: 1080 }
            },
            audio: false
        });

        video.srcObject = stream;
        await video.play().catch(()=>{});
        canvas.width = video.videoWidth || 1920;
        canvas.height = video.videoHeight || 1080;

    } catch (e) {
        alert("カメラを開始できません。Chromeの許可を確認してください");
        console.error(e);
    }
}

window.addEventListener("orientationchange", startCamera);

// ================== モード ==================
function setMode(mode) {
    currentMode = mode;
    qBtn.classList.toggle("active", mode === "Q");
    aBtn.classList.toggle("active", mode === "A");
}

qBtn.onclick = () => setMode("Q");
aBtn.onclick = () => setMode("A");

// ================== 正規化 ==================
function normalizeNumber(raw) {
    if (!raw) return "";

    const map = {
        "０":"0","１":"1","２":"2","３":"3","４":"4",
        "５":"5","６":"6","７":"7","８":"8","９":"9"
    };

    let s = String(raw);
    s = s.replace(/[\uFF10-\uFF19]/g, c => map[c] ?? c);

    return s.replace(/[^\d]/g, "");
}

// ================== Vision ==================
async function callVision(img) {
    if (!visionApiKey) return null;

    const res = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${visionApiKey}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                requests: [{
                    image: { content: img },
                    features: [{ type: "TEXT_DETECTION", maxResults: 50 }]
                }]
            })
        }
    ).catch(error => {
        console.error("[Vision API] 通信エラー:", error);

        showVisionDebug(
            "通信エラー:\n" + (error?.message || String(error))
        );

        return null;
    });

    if (!res) return null;

    const data = await res.json().catch(error => {
        console.error("[Vision API] 応答のJSON解析エラー:", {
            status: res.status,
            error
        });

        showVisionDebug(
            "HTTP " + res.status +
            "\nJSON解析エラー:\n" +
            (error?.message || String(error))
        );

        return null;
    });

    if (!data) return null;

    if (!res.ok) {
        console.error("[Vision API] HTTPエラー:", {
            status: res.status,
            statusText: res.statusText,
            error: data?.error ?? data
        });

        showVisionDebug(
            "HTTP " + res.status + " " + res.statusText +
            "\n" +
            JSON.stringify(data?.error ?? data, null, 2)
        );

    } else if (data.responses?.[0]?.error) {
        console.error("[Vision API] OCRエラー:", data.responses[0].error);

        showVisionDebug(
            "HTTP " + res.status +
            "\nOCRエラー:\n" +
            JSON.stringify(data.responses[0].error, null, 2)
        );

    } else {
        const annotations = data.responses?.[0]?.textAnnotations || [];

        showVisionDebug(
            "HTTP " + res.status + "（通信成功）\n" +
            "OCR検出テキスト数: " + annotations.length + "\n" +
            (
                annotations[0]?.description
                    ? "読み取り内容:\n" + annotations[0].description
                    : "文字は検出されませんでした"
            )
        );
    }

    return data;
}

// ================== 3桁抽出 ==================
function parseDigits(texts) {
    if (!Array.isArray(texts)) return [];

    const out = [];

    for (let i = 1; i < texts.length; i++) {
        const t = texts[i];
        const num = normalizeNumber(t?.description);

        if (!/^\d{3}$/.test(num)) continue;

        const v = t.boundingPoly?.vertices || [];
        const x = v[0]?.x || 0;
        const y = v[0]?.y || 0;
        const w = Math.max((v[1]?.x || x) - x, 8);
        const h = Math.max((v[2]?.y || y) - y, 8);

        out.push({ number:num, x, y, w, h });
    }

    return out;
}

// ================== キャプチャ ==================
function captureFrame() {
    const c = document.createElement("canvas");

    c.width = video.videoWidth || canvas.width;
    c.height = video.videoHeight || canvas.height;

    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);

    return c;
}

// ================== OCR ==================
async function detectFromCanvas(c) {
    const base64 = c.toDataURL("image/jpeg", 0.9).split(",")[1];
    const resp = await callVision(base64);

    return parseDigits(resp?.responses?.[0]?.textAnnotations);
}

// ================== Qモード ==================
async function runQMode() {
    if (!video.videoWidth) return;

    const frame = captureFrame();
    const list = await detectFromCanvas(frame);

    const uniq = new Map();

    list.forEach(d => {
        if (!uniq.has(d.number)) uniq.set(d.number, d);
    });

    const detected = [...uniq.values()];

    lastQNumbers = detected.map(d => d.number);

    qResults.innerHTML = "";
    aResults.innerHTML = "";

    detected.forEach(d => {
        const cut = document.createElement("canvas");

        // ===== 固定トリミング =====
        const marginLeft   = 40;
        const marginRight  = 60;
        const marginTop    = 20;
        const marginBottom = 90;
        // ==========================

        const sx = Math.max(d.x - marginLeft, 0);
        const sy = Math.max(d.y - marginTop, 0);
        const sw = d.w + marginLeft + marginRight;
        const sh = d.h + marginTop + marginBottom;

        cut.width = sw;
        cut.height = sh;

        cut.getContext("2d").drawImage(
            frame, sx, sy, sw, sh, 0, 0, sw, sh
        );

        const wrap = document.createElement("div");
        wrap.className = "quest-item";

        const img = document.createElement("img");
        img.className = "quest-thumb";
        img.src = cut.toDataURL();

        const txt = document.createElement("div");
        txt.className = "quest-text";
        txt.style.color = "red";
        txt.innerText = d.number;

        wrap.appendChild(img);
        wrap.appendChild(txt);

        qResults.appendChild(wrap);
    });

    syncAnswers();

    // ★ 元の安定化処理
    setTimeout(syncAnswers, 100);
}

// ================== Aモード ==================
async function runAMode() {
    if (!video.videoWidth) return;

    const frame = captureFrame();
    const list = await detectFromCanvas(frame);

    const uniq = new Map();

    list.forEach(d => {
        if (!uniq.has(d.number)) uniq.set(d.number, d);
    });

    const detected = [...uniq.values()];

    detected.forEach(d => {

        // ===== 固定トリミング =====
        const marginLeft   = 40;
        const marginRight  = 60;
        const marginTop    = 20;
        const marginBottom = 90;
        // ==========================

        const sx = Math.max(d.x - marginLeft, 0);
        const sy = Math.max(d.y - marginTop, 0);
        const sw = d.w + marginLeft + marginRight;
        const sh = d.h + marginTop + marginBottom;

        const cut = document.createElement("canvas");

        cut.width = sw;
        cut.height = sh;

        cut.getContext("2d").drawImage(
            frame, sx, sy, sw, sh, 0, 0, sw, sh
        );

        savedANumbers.set(d.number, cut.toDataURL());
    });

    syncAnswers();
}

// ================== 照合 ==================
function syncAnswers() {
    lastQNumbers.forEach(num => {
        if (!savedANumbers.has(num)) return;
        if (answerHistory.has(num)) return;

        answerHistory.add(num);

        const wrap = document.createElement("div");
        wrap.className = "quest-item";

        const img = document.createElement("img");
        img.className = "quest-thumb";
        img.src = savedANumbers.get(num);

        const txt = document.createElement("div");
        txt.className = "quest-text";
        txt.style.color = "black";
        txt.innerText = num;

        wrap.appendChild(img);
        wrap.appendChild(txt);

        aResults.appendChild(wrap);
    });
}

// ================== 撮影 ==================
async function captureOnce() {
    if (currentMode === "Q") return runQMode();

    return runAMode();
}

// ================== 長押し ==================
let timer = null;
let pressing = false;

function startPress(e) {
    e.preventDefault();

    if (pressing) return;

    pressing = true;
    camBtn.classList.add("pressing");

    captureOnce();

    timer = setInterval(captureOnce, INTERVAL_MS);
}

function endPress() {
    pressing = false;
    camBtn.classList.remove("pressing");

    if (timer) {
        clearInterval(timer);
        timer = null;
    }
}

camBtn.addEventListener("mousedown", startPress);
camBtn.addEventListener("touchstart", startPress, { passive:false });

document.addEventListener("mouseup", endPress);
document.addEventListener("touchend", endPress);

camBtn.addEventListener("mouseleave", endPress);

// ================== クリア ==================
clearBtn.onclick = () => {
    qResults.innerHTML = "";
    aResults.innerHTML = "";

    lastQNumbers = [];
    answerHistory.clear();
};

// ================== 初期化 ==================
window.addEventListener("load", async () => {
    await askForApiKeyIfNeeded();
    await startCamera();
    setMode("Q");
});