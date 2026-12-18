import { RUCKUS_GIST_ID } from './config.js';

// Temp PAT fetched via the access password (see tools/movie-tv.js setup_github_pat).
// Stored only in sessionStorage (+ an in-memory copy): never written to Dexie/
// localStorage, so it never appears on the Settings page (which reads db.misc
// settings). sessionStorage survives page reloads in this tab (preview reloads
// included) but is gone when the tab closes. Callers check the Settings PAT
// first, then fall back to this temp PAT. It is kept for at least an hour
// after being fetched before it may be cleared.
const TEMP_PAT_STORAGE_KEY = 'ruckus-temp-github-pat';
let tempPat = null;
let tempPatFetchedAt = null;
function persistTempPat() {
  try {
    if (tempPat) sessionStorage.setItem(TEMP_PAT_STORAGE_KEY, JSON.stringify({ pat: tempPat, fetchedAt: tempPatFetchedAt }));
    else sessionStorage.removeItem(TEMP_PAT_STORAGE_KEY);
  } catch (e) { /* storage unavailable (privacy mode): in-memory copy still works this session */ }
}
function restoreTempPat() {
  try {
    const data = JSON.parse(sessionStorage.getItem(TEMP_PAT_STORAGE_KEY) || 'null');
    if (data && data.pat) { tempPat = data.pat; tempPatFetchedAt = data.fetchedAt || null; }
  } catch (e) { /* ignore corrupt/unavailable storage */ }
}
restoreTempPat();
export function setTempPat(pat, fetchedAt = Date.now()) {
  tempPat = pat || null;
  tempPatFetchedAt = pat ? fetchedAt : null;
  persistTempPat();
}
export function getTempPat() { return tempPat; }
export function getTempPatFetchedAt() { return tempPatFetchedAt; }
export function clearTempPat() { tempPat = null; tempPatFetchedAt = null; persistTempPat(); }

export async function readFromGist(pat, fileName) {
  try {
    const response = await fetch(`https://api.github.com/gists/${RUCKUS_GIST_ID}`, {
      headers: { 'Authorization': `Bearer ${pat}` }
    });
    const gistData = await response.json();
    const file = gistData.files[fileName];
    return file ? file.content : null;
  } catch (error) {
    console.error('Error reading from gist:', error);
    return null;
  }
}

export async function writeToGist(pat, fileName, content) {
  try {
    const response = await fetch(`https://api.github.com/gists/${RUCKUS_GIST_ID}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${pat}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ files: { [fileName]: { content } } })
    });
    return response.json();
  } catch (error) {
    console.error('Error writing to gist:', error);
    return null;
  }
}
