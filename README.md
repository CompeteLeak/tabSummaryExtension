# Tab & Research Summarizer — Chrome Extension

Manifest V3 Chrome extension that summarizes the page you're on. It pulls the visible text out of the tab, sends it to the [tabSummaryApi](https://github.com/CompeteLeak/tabSummaryApi) backend, and shows back a **title**, a **summary**, and **key points**.

- **Chrome Web Store:** https://chrome.google.com/webstore/detail/eplmdgallkccpngebiogplfblfihkndo
- **Backend API (repo):** https://github.com/CompeteLeak/tabSummaryApi
- **Backend API (live):** https://tabsummaryapi-production.up.railway.app — health check at `/actuator/health`
- **Landing page + privacy policy (live):** https://competeleak.github.io/Webpage_Alpha_React/privacy.html

---

## How the product fits together

The product is three separate pieces in three repos. Each one ships in its own way:

| Piece | Repo | Runs on | How it ships |
|---|---|---|---|
| **Extension** (this repo) | `CompeteLeak/tabSummaryExtension` | Users' Chrome browsers | Zip it, upload by hand in the Chrome Web Store dashboard, wait for review |
| **API** | [`CompeteLeak/tabSummaryApi`](https://github.com/CompeteLeak/tabSummaryApi) | Railway (Spring Boot + PostgreSQL) | Merge to `main` → GitHub Actions CI → Railway deploys automatically |
| **Landing page** | [`CompeteLeak/Webpage_Alpha_React`](https://github.com/CompeteLeak/Webpage_Alpha_React), file `public/privacy.html` | GitHub Pages | PR merged / push to `main` → GitHub Actions (`deploy.yml`) deploys in about 2 minutes |

Payments go through **Stripe Managed Payments** (Stripe is the seller of record and handles sales tax). A purchase fires a webhook to the API, which upgrades the user to the paid tier and **emails them a personal API key** (`tsk_...`). The user pastes that key into the extension's ⚙ settings. Subscriptions started on Lemon Squeezy keep working until they're migrated; Lemon Squeezy stops processing payments on 2027-03-31.

The extension talks to only one endpoint, `POST /api/summarize`, at the production URL. That URL is hard-coded in both `popup.js` and `background.js`. To test against a local API, change both.

---

## Versions and branches

| Branch | Version | Status |
|---|---|---|
| `main` | **1.0.0** | Live in the Chrome Web Store. Restored from the zip uploaded in April 2026. |
| `onboarding-v1.1` | **1.1.0** | Adds first-run onboarding and right-click summarize. Superseded by 1.1.1. |
| `v1.1.1-links` | **1.1.1** | 1.1.0 + links to the landing page and "Find your key". Submitted for review. |
| `v1.1.2-stripe` | **1.1.2** | 1.1.1 + the Pro checkout link points to Stripe instead of Lemon Squeezy. |

**Release rule:** `main` should always match what is live in the store. Do new work on a branch, test it with Load unpacked, upload it, and merge it to `main` only once the store has approved it. Bump `"version"` in `manifest.json` for every upload. The store rejects a version number it has already seen.

---

## How it works

```
                ┌──────────── entry points ────────────┐
                │                                      │
     toolbar icon → popup.html / popup.js     right-click "Summarize this page"
                │                               → background.js  (v1.1+)
                │                                      │
                └──────► content.js (in the page) ◄────┘
                         message: GET_PAGE_CONTENT
                         returns visible text, capped at 8,000 chars
                                      │
                                      ▼
              POST https://tabsummaryapi-production.up.railway.app/api/summarize
              headers: Content-Type: application/json
                       X-Api-Key: tsk_...   (only if the user saved a key)
              body:    { "url": "<tab url>", "content": "<page text>" }
                                      │
                                      ▼
              { "title": "...", "summary": "...", "keyPoints": ["...", "..."] }
                 → shown in the popup (v1.0) or in an on-page overlay (v1.1 right-click)
```

### Files

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest: permissions, popup, content script, icons. v1.1 also registers `background.js`. |
| `content.js` | Injected into every page. Walks text nodes, skipping `script`/`style`/`svg`/`video` etc. and hidden elements. Collapses whitespace and **caps the text at 8,000 characters**. Replies to `GET_PAGE_CONTENT`. |
| `popup.html` / `popup.js` | The toolbar popup: Summarize button, result view, and the ⚙ settings panel where the user saves a Pro API key to `chrome.storage.sync` under `apiKey`. If `content.js` isn't in the tab yet (the page was open before install), it injects it with `chrome.scripting`. |
| `background.js` *(v1.1)* | Service worker. On `onInstalled` with reason `install`, it opens `onboarding.html`. It registers the right-click menu item `summarize-page`, then runs the same flow as the popup and draws the result in a fixed overlay injected into the page (`renderOverlay`, which must stay self-contained because it runs in the page). |
| `onboarding.html` *(v1.1)* | Welcome page: pin the icon, the two ways to summarize, and the free tier (20/month). |
| `icons/marketeq--research.png` | One icon used at every size. |

### API error handling (same in popup and overlay)

| Status | Meaning | What the user sees |
|---|---|---|
| `429` | Free tier monthly limit reached (20/month, counted by hashed IP for anonymous users) | Prompt to add a Pro key |
| `401` | A key was sent but it's invalid | "Invalid API key. Check your key in ⚙ settings." |
| other non-2xx | Server or API error | "API error (status). Please try again." |

### Permissions and why (reuse these for the Web Store "Privacy practices" form)

| Permission | Why |
|---|---|
| `activeTab` | Read the tab the user explicitly chose to summarize |
| `scripting` | Inject `content.js` into tabs that were open before install, and (v1.1) draw the result overlay |
| `storage` | Save the user's optional Pro API key in `chrome.storage.sync` |
| `contextMenus` *(v1.1)* | Add the right-click "Summarize this page" item |

`contextMenus` doesn't trigger a new permission warning, so existing users stay enabled when they auto-update to 1.1.0. The `<all_urls>` content script was already in 1.0.0.

---

## Testing locally

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. If the Web Store version is installed, **Remove** it so you don't have two copies.
3. Click **Load unpacked** and choose this folder, on the branch you want to test.
4. Pin the extension (puzzle-piece icon → pin).

### Test checklist (v1.1)

- [ ] **Onboarding:** the welcome tab opens right after install. **Reload doesn't re-trigger it.** Reload fires `onInstalled` with reason `update`. To see it again, **Remove** the extension and **Load unpacked** again.
- [ ] **Popup:** on a normal article, the toolbar icon → *Summarize This Page* shows a title, summary, and key points.
- [ ] **Right-click:** right-click the page → *Summarize this page*. The overlay shows "Summarizing…", then the result. ✕ closes it.
- [ ] **Tab opened before install:** right-click still works on a tab that was already open (it injects `content.js` on demand).
- [ ] **Restricted pages:** `chrome://` pages and the Web Store itself can't be scripted. The extension should fail gracefully there, not crash.
- [ ] **Pro key:** ⚙ → paste a `tsk_...` key → Save. Summaries still work. A wrong key shows the 401 message.
- [ ] **Errors:** turn off Wi-Fi and summarize. You should see the friendly error, not a frozen spinner.

### Debugging

- **Service worker (`background.js`) logs:** `chrome://extensions` → this extension → **Service worker** link → DevTools console.
- **Popup logs:** open the popup, right-click inside it → **Inspect**.
- **`content.js` / overlay:** the normal DevTools console on the page itself.
- **Is the backend up?** Open https://tabsummaryapi-production.up.railway.app/actuator/health. It should return `{"status":"UP"}`. Railway's Deploy Logs are normally almost empty because the API only logs webhooks and errors. Empty logs don't mean it's down.

---

## Releasing to the Chrome Web Store

1. Finish testing (checklist above) on the release branch.
2. Make sure `"version"` in `manifest.json` is higher than the live version.
3. **Build the zip from git**, so only tracked files go in (`.gitattributes` keeps the README and git files out):
   ```powershell
   git archive --format=zip -o ..\tabSummaryExtension-1.1.0.zip HEAD
   ```
   `manifest.json` has to sit at the **top level** of the zip, not inside a folder. `git archive` does this automatically.
4. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → this extension → **Package** → **Upload new package** → choose the zip.
5. If **Privacy practices** asks, justify any new permission (see the table above).
6. Click **Submit for review**. Review usually takes from a few hours to a few days.
7. Once approved, merge the release branch into `main` and tag it:
   ```powershell
   git checkout main
   git merge onboarding-v1.1
   git tag v1.1.0
   git push origin main --tags
   ```
8. Installed users auto-update, usually within a day.

---

## Notes for future work

- The API URL appears in two places (`popup.js`, `background.js`). If it changes, update both. They could share a `config.js`.
- **Theme:** there are two deliberate looks. The **landing page** is gothic and dramatic (ink/bone/blood red, blackletter), because it's marketing. **Inside the extension** (`onboarding.html`), the look is the opposite: warm, light and familiar (cream `#faf6ef`, terracotta accent `#c4552d`, the system font, with small pictures of the toolbar and right-click menu), because it's teaching someone how to use it. The popup and the right-click overlay still use the original purple, and moving them to the warm style is open.
- Swagger UI is turned off in the API's production profile. Use the API repo's README for endpoint docs.
