[English](README.md) | 繁體中文

# Simple Agent Chatbot

一款 macOS 桌面聊天應用程式，讓你在同一個對話中與多個 AI 代理互動。使用 Electron + React 建構，為每個代理啟動獨立的 CLI 子程序，支援 **Claude**、**Codex** 和 **Gemini** 三種 LLM 供應商。

每個代理都有自己的名稱、個性、頭像、供應商和模型。使用 `@name` 向特定代理發送訊息，或使用 `@all` 廣播給所有代理。代理共享完整的對話歷史，並能在彼此的回應基礎上延伸討論。

## 功能特色

- **多代理對話** — 在同一個對話中加入多個代理，各自使用不同的供應商和模型
- **三種 LLM 供應商** — Claude (Anthropic)、Codex (OpenAI) 和 Gemini (Google)，透過各自的 CLI 工具
- **即時串流** — 回應逐字串流到各代理的對話氣泡中
- **網頁搜尋** — 代理可自主搜尋網頁及擷取頁面內容
- **@mention 路由** — 用 `@name` 指定特定代理，或用 `@all` 指定所有代理
- **回覆引用** — 回覆特定代理訊息以聚焦對話
- **增量摘要** — 長對話會自動摘要，維持上下文在可控範圍內
- **對話管理** — 支援多個對話，可重新命名、刪除，歷史記錄持久保存
- **深色主題** — 靈感來自 Gemini 的深色配色方案

## 系統需求

- **macOS**（驗證流程使用 `osascript`）
- **Node.js** 18+
- **至少安裝並驗證一個 CLI 工具：**
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code) — `claude` CLI
  - [Codex CLI](https://github.com/openai/codex) — `codex` CLI
  - [Gemini CLI](https://github.com/google-gemini/gemini-cli) — `gemini` CLI

Claude 是主要供應商。若找不到 `claude`，應用程式會顯示全螢幕錯誤。Codex 和 Gemini 為選用——在代理編輯器中，無法使用的供應商會被停用，並提供「Verify」按鈕來觸發驗證。

## 安裝

```bash
# 複製並安裝
git clone https://github.com/devsemi/simple-agent-chatbot.git
cd simple-agent-chatbot
npm install
```

## 使用方式

需要同時開啟兩個終端機：

```bash
# 終端機 1 — Vite 開發伺服器（渲染程序）
npm run dev:renderer

# 終端機 2 — Electron 應用程式
npm run dev:electron
```

應用程式會開啟一個桌面視窗。建立對話、在側邊欄設定代理，即可開始聊天。

### 除錯模式

查看傳送給各 CLI 的實際系統提示詞、stdin 內容、工具使用事件和結果：

```bash
# 終端機 2 — 帶有彩色除錯日誌
npm run dev:electron-debug
```

### 正式建置

```bash
npm run build
```

## 運作原理

每則使用者訊息會為每個目標代理啟動一個全新的 CLI 子程序。應用程式建構的系統提示詞包含：

1. **注入防護** — 防止從擷取的網頁內容中注入提示詞
2. **代理指令** — 來自代理設定檔的個性/角色設定
3. **討論規則** — 多代理對話的指引
4. **摘要** — 較早對話歷史的增量摺疊摘要
5. **共享對話記錄** — 近期訊息歷史（受 token 預算限制）
6. **任務區塊** — 回覆特定訊息時的上下文

回應透過 IPC 串流回來並即時渲染。所有代理回應完畢後，應用程式會根據可設定的 token 和訊息數量閾值，評估是否需要更新摘要。

## 架構

```
electron/           # 主程序 (Node.js)
  main.js           # 應用程式生命週期、BrowserWindow
  preload.js        # IPC 橋接 (window.api)
  ipc.js            # 所有 ipcMain.handle 註冊
  storage.js        # 對話 JSON 檔案讀寫
  config.js         # 可調參數（歷史預算、摘要閾值、模型）
  claude.js         # Claude CLI 整合
  codex.js          # Codex CLI 整合
  gemini.js         # Gemini CLI 整合

src/                # 渲染程序 (React + Vite)
  App.jsx           # 根狀態管理
  theme.css         # CSS 自訂屬性（配色、字型、供應商顏色）
  components/
    Sidebar.jsx     # 對話列表 + 代理名冊
    TopBar.jsx      # 標題、代理頭像、上下文統計列
    ChatArea.jsx    # 訊息歷史 + 串流顯示
    InputBar.jsx    # 文字輸入區、@mention 自動完成、回覆引用
    AgentEditorModal.jsx  # 代理設定檔 CRUD
```

資料儲存於本機 `~/.claude-chatbot/`：
- `conversations/<uuid>.json` — 完整對話資料
- `conversations/index.json` — 側邊欄索引
- `agents.json` — 代理設定檔

## 設定

可在 `electron/config.js` 中調整的參數：

| 參數 | 預設值 | 說明 |
|---|---|---|
| `HISTORY_TOKEN_BUDGET` | 6000 | 系統提示詞中對話歷史的最大 token 數 |
| `HISTORY_MSG_MIN` | 6 | 無論預算限制，最少包含的訊息數 |
| `SUMMARY_TOKEN_THRESHOLD` | 4000 | 未摘要 token 超過此值時觸發摘要 |
| `SUMMARY_MSG_THRESHOLD` | 12 | 未摘要訊息數超過此值時觸發摘要 |
| `SUMMARY_TIMEOUT` | 30000 | 摘要生成逾時時間（毫秒） |
| `SUMMARY_PROVIDER` | `'claude'` | 摘要生成使用的供應商 |
| `SUMMARY_MODEL` | `'haiku'` | 摘要生成使用的模型 |

## 授權條款

MIT
