# Pastebin Read/Write Demo

## Quick Answer
**Writing:** Needs Pastebin API key (free, get from your account settings)
**Reading:** Just needs the paste URL, no key required

---

## Reading from Pastebin (No Auth Needed)

```javascript
async function readFromPastebin(pasteId) {
  const url = `https://pastebin.com/raw/${pasteId}`;
  const response = await fetch(url);
  const text = await response.text();
  return text;
}

// Usage:
const movieStats = await readFromPastebin('AbCdEfGh'); // Your paste ID
console.log(movieStats);
```

**That's it!** No keys, no auth, just a fetch.

---

## Writing to Pastebin (Requires Free API Key)

### Step 1: Get API Key
1. Go to https://pastebin.com/api/api_paste_key (must be logged in)
2. Copy your `api_dev_key` (looks like `a1b2c3d4e5f6g7h8`)
3. Store it in Dexie (like the Claude API key)

### Step 2: Write Code

```javascript
async function writeToPastebin(content, apiKey, title = 'Ruckus Stats') {
  const formData = new URLSearchParams();
  formData.append('api_dev_key', apiKey);
  formData.append('api_option', 'paste');
  formData.append('api_paste_code', content);
  formData.append('api_paste_name', title);
  formData.append('api_paste_private', '1'); // 1 = private, 0 = public
  formData.append('api_paste_expire_date', 'N'); // Never expire

  const response = await fetch('https://pastebin.com/api/post.php', {
    method: 'POST',
    body: formData
  });

  const pasteUrl = await response.text();
  // Response is just: "https://pastebin.com/AbCdEfGh"
  return pasteUrl;
}

// Usage:
const markdown = `# Movie Collection Stats\n\nTotal: 42\n...`;
const newUrl = await writeToPastebin(markdown, apiKey);
console.log('Updated paste:', newUrl);
```

### Step 3: Store the Paste ID in Dexie

After writing, extract the ID and store it:
```javascript
const pasteUrl = await writeToPastebin(markdown, apiKey);
const pasteId = pasteUrl.split('/').pop(); // "AbCdEfGh"

// Store in Dexie for future reads
await db.misc.put({
  key: 'pastebin_movie_stats',
  pasteId: pasteId,
  lastUpdated: Date.now()
});
```

---

## Full Demo (Read + Write Loop)

```javascript
async function syncMovieStats() {
  const apiKey = (await db.misc.get('settings'))?.pastebinApiKey;
  if (!apiKey) {
    console.error('No Pastebin API key in settings');
    return;
  }

  // Read current stats
  let stats = await db.misc.get('pastebin_movie_stats');
  const markdown = stats?.content || '# Movie Collection\n\nTotal: 0\n';

  // Modify (example: increment total)
  const updated = markdown.replace(/Total: (\d+)/, (match, num) => {
    return `Total: ${parseInt(num) + 1}`;
  });

  // Write back
  const pasteUrl = await writeToPastebin(updated, apiKey);
  console.log('Synced to:', pasteUrl);

  // Save metadata locally
  const pasteId = pasteUrl.split('/').pop();
  await db.misc.put({
    key: 'pastebin_movie_stats',
    pasteId: pasteId,
    content: updated,
    lastUpdated: Date.now()
  });
}

// Call it
await syncMovieStats();
```

---

## Summary

| Operation | Auth Required | Cost | Notes |
|-----------|---------------|------|-------|
| Read | ❌ No | Free | Just a URL fetch |
| Write | ✅ API key | Free | Key from account settings |
| Delete | ✅ API key | Free | Via API |
| Private pastes | ✅ API key | Free | Public pastes don't need key but can't keep private |

---

## For Your Movie Collection

1. **Create initial paste** - Manually in browser with your movie stats
2. **Get paste ID** - From the URL (e.g., `pastebin.com/AbCdEfGh` → `AbCdEfGh`)
3. **Store in Dexie** - Save paste ID + API key in settings
4. **Bot updates it** - When Claude queries movies, fetch current stats, update with new info, write back

Done! No complicated auth, no domain ownership needed.
