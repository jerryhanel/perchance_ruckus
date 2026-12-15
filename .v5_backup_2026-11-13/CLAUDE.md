**PROJECT OVERVIEW**

We are building a chat bot with animated faces (.mp4 files from a URL) as it responds with various emotions. We just swap the mp4 file that's playing. Then, after the speech passes, it should revert back to "normal".

After 5 minutes of inactivity, the face switches to a pattern of MP4 files that indicate boredom. (Blink, sleep, pause, yawn, read-paper, type-computer, video-game, etc.) I'll provide a full lis of boredom things later.

After 15 mintes of inactivity, the faces go through a "going to sleep" phase

"tired-blink... eyes-closed... wide-eyed... normal... tired-blink... yawn... tired-blink... eyes-closed... Etc"

at 18 minutes, it goes to "sleep" face and just stays until woken up.

---

**CRITICAL: HOW TO WORK WITH THIS CODEBASE**

The codebase has been refactored from a single `<script type="module">` into a structured multi-section architecture. The first file you should always look at is MasterIndex.md — this is your first tool that describes where to find what. READ THIS FILE FIRST.

This is targeted at a website known as Perchance.org. It is known for tis generators. A generator consists of two files: 
1) The GENERATOR file which is *.pcjs -- a variation of Javascript but has strict indention policies.
2) A standard HTML file as the UI layer.

Read ../perchance-scripting-reference.md for descriptions of PCJS generators like this!

Since this is 100% UI (and should never be "borrowed") we will not need ANYTHING at this time in the PCJS file.

So everything can live in the index.html. 

---

**PLATFORM CONSTRAINTS**
- Single HTML file — no bundler, no separate files, no npm!! YOu get TWO files, and CLAUDE will focus ONLY on index.hmtl. The other file (which you should ignore unless told otherwise explicitly) is the generator.pcjs in perchance-script format.
- `{import:plugin-name}` syntax for Perchance plugins only Imports GENERALLY go in the generator.pcjs file, but can be referenced in the HTML.
- `root.superFetch()` not native `fetch()` for CORS
  - It's a drop-in fetch replacement (same signature/Response object) — CORS-proxied transparently for any origin except a few whitelisted CDNs (jsdelivr, catbox.moe, huggingface `/resolve/`, raw.githubusercontent.com) which go straight through.
  - Throws `"Failed to fetch"` on HTTP 530 (Cloudflare DNS-lookup failure upstream) — treat that as a network error like a failed fetch.
  - DO NOT vendor/fork this plugin's source even if you obtain it — it's coupled to server-side infra the plugin author controls, and a local copy will silently drift out of sync. If new fetch behavior is needed, write a wrapper around `root.superFetch` instead.
- `root.aiTextPlugin()` for all AI text generation
- `root.textToImagePlugin()` for image generation
- Dexie/IndexedDB for all persistence
