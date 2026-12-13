/* =========================
   診断ログ表示ボタン
   既存のOCR処理には手を加えない
   ========================= */
(() => {
    const MAX_LOGS = 40;
    const logs = [];
    let isOpen = false;

    // ボタンとログ表示欄を追加
    const clearButton = document.getElementById("clear-btn");
    if (!clearButton) return;

    const logButton = document.createElement("button");
    logButton.id = "debug-log-toggle";
    logButton.type = "button";
    logButton.textContent = "ログ";
    logButton.setAttribute("aria-expanded", "false");

    const panel = document.createElement("section");
    panel.id = "debug-log-panel";
    panel.hidden = true;
    panel.innerHTML = `
        <div id="debug-log-heading">
            <strong>診断ログ</strong>
            <button id="debug-log-clear" type="button">消去</button>
        </div>
        <pre id="debug-log-content">エラーはまだありません。</pre>
    `;

    clearButton.insertAdjacentElement("afterend", logButton);
    document.body.appendChild(panel);

    // 見た目はこのファイル内で設定（style.cssは変更不要）
    const style = document.createElement("style");
    style.textContent = `
        #debug-log-toggle {
            flex: 0 0 auto;
            min-width: 48px;
            height: 44px;
            padding: 0 10px;
            border: 0;
            border-radius: 10px;
            background: #e5e5e5;
            color: #222;
            font-size: 14px;
            font-weight: 600;
            -webkit-user-select: none;
            user-select: none;
        }
        #debug-log-toggle:active { opacity: .7; }
        #debug-log-panel {
            position: fixed;
            z-index: 99999;
            left: 10px;
            right: 10px;
            bottom: 10px;
            max-height: 42vh;
            overflow: hidden;
            box-sizing: border-box;
            padding: 10px;
            border: 1px solid #777;
            border-radius: 12px;
            background: rgba(20, 20, 20, .96);
            color: #fff;
            box-shadow: 0 3px 18px rgba(0,0,0,.35);
        }
        #debug-log-panel[hidden] { display: none !important; }
        #debug-log-heading {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 8px;
            font-size: 15px;
        }
        #debug-log-clear {
            border: 0;
            border-radius: 7px;
            padding: 5px 10px;
            background: #555;
            color: white;
            font-size: 13px;
        }
        #debug-log-content {
            margin: 0;
            max-height: calc(42vh - 55px);
            overflow: auto;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
            color: #f2f2f2;
        }
    `;
    document.head.appendChild(style);

    const content = panel.querySelector("#debug-log-content");

    function formatValue(value) {
        if (value instanceof Error) {
            return `${value.name}: ${value.message}${value.stack ? "\n" + value.stack : ""}`;
        }
        if (typeof value === "string") return value;
        try {
            return JSON.stringify(value, (key, item) => {
                if (item instanceof Error) {
                    return { name: item.name, message: item.message, stack: item.stack };
                }
                return item;
            }, 2);
        } catch (_) {
            return String(value);
        }
    }

    function addLog(level, args) {
        const time = new Date().toLocaleTimeString();
        const message = args.map(formatValue).join(" ");
        logs.push(`[${time}] ${level}: ${message}`);
        if (logs.length > MAX_LOGS) logs.shift();
        content.textContent = logs.join("\n");
        content.scrollTop = content.scrollHeight;
    }

    // 既存のconsole.errorを維持しつつ、画面にも記録
    const originalConsoleError = console.error.bind(console);
    console.error = (...args) => {
        addLog("ERROR", args);
        originalConsoleError(...args);
    };

    window.addEventListener("error", event => {
        addLog("PAGE ERROR", [event.message || event.error || "不明なエラー"]);
    });

    window.addEventListener("unhandledrejection", event => {
        addLog("PROMISE ERROR", [event.reason || "不明な非同期エラー"]);
    });

    logButton.addEventListener("click", () => {
        isOpen = !isOpen;
        panel.hidden = !isOpen;
        logButton.setAttribute("aria-expanded", String(isOpen));
        logButton.textContent = isOpen ? "閉じる" : "ログ";
    });

    panel.querySelector("#debug-log-clear").addEventListener("click", () => {
        logs.length = 0;
        content.textContent = "ログを消去しました。";
    });
})();
