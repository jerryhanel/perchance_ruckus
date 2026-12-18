import { state } from '../state.js';
import { db } from '../db.js';
import { addInterimMessage, withToolToasts } from '../ui.js';
import { getSystemTimeContext } from '../utils.js';
import { readFromGist, writeToGist, setTempPat, getTempPat, getTempPatFetchedAt, clearTempPat } from '../gist.js';
import { EDGE_TTS_URL } from '../config.js';

const toolDescriptions = {
  get_movie_list: {
    description: 'Get the full list of movies in the collection',
    args: '(no args)'
  },
  get_tv_list: {
    description: 'Get the full list of TV shows in the collection',
    args: '(no args)'
  },
  search_movies: {
    description: 'Search movies by title, type, or franchise (e.g. "Marvel" finds every movie in a Marvel franchise even if Marvel is not in the title). THREE search formats: (1) Simple substring: "spider man", (2) Pipe-delimited alternatives (simple strings only): "spider|spiderman|spider-man", (3) Single regex pattern only: "/spider.*man/i"',
    args: '{"query": "pick ONE format only: \\"simple search\\" OR \\"alt1|alt2|alt3\\" (strings only, no regex) OR \\"/regex.*pattern/flags\\" (single regex only, no pipes inside regex)"}'
  },
  search_tv: {
    description: 'Search TV shows by title, type, or franchise if present. THREE search formats: (1) Simple substring: "star trek", (2) Pipe-delimited alternatives (simple strings only): "star|trek|startrek", (3) Single regex pattern only: "/star.*trek/i"',
    args: '{"query": "pick ONE format only: \\"simple search\\" OR \\"alt1|alt2|alt3\\" (strings only, no regex) OR \\"/regex.*pattern/flags\\" (single regex only, no pipes inside regex)"}'
  },
  search_movies_by_rating: {
    description: 'Search movies BY RATING and randomly pick one match. Use this whenever the user asks for the most favorite / highest-rated / best movie (mode "largest"), the least favorite / lowest-rated / worst movie (mode "smallest"), or movies with a specific rating or rating range (mode "exact" with "rating", or mode "range" with "minRating"/"maxRating"). Unrated movies are ignored. When several movies match — including ties for the smallest or largest rating — ONE is picked at random and returned as "item" together with "matchCount" and the matching "rating": answer with that single movie and its rating. Do NOT guess a most/least favorite from get_movie_list or search_movies.',
    args: '{"mode": "smallest" (lowest rating = least favorite) | "largest" (highest rating = most favorite) | "exact" | "range", "rating": number (required for "exact"), "minRating": number (for "range"), "maxRating": number (for "range")}'
  },
  search_tv_by_rating: {
    description: 'Search TV shows BY RATING and randomly pick one match. Use this whenever the user asks for the most favorite / highest-rated / best TV show (mode "largest"), the least favorite / lowest-rated / worst TV show (mode "smallest"), or TV shows with a specific rating or rating range (mode "exact" with "rating", or mode "range" with "minRating"/"maxRating"). Unrated TV shows are ignored. When several TV shows match — including ties for the smallest or largest rating — ONE is picked at random and returned as "item" together with "matchCount" and the matching "rating": answer with that single TV show and its rating. Do NOT guess a most/least favorite from get_tv_list or search_tv.',
    args: '{"mode": "smallest" (lowest rating = least favorite) | "largest" (highest rating = most favorite) | "exact" | "range", "rating": number (required for "exact"), "minRating": number (for "range"), "maxRating": number (for "range")}'
  },
  add_movie: {
    description: 'Add a new movie to the collection',
    args: '{"title": string, "type": string, "franchise": string (optional), "rating": number (optional), "notes": string (optional)}'
  },
  add_tv: {
    description: 'Add a new TV show to the collection',
    args: '{"title": string, "type": string, "mostRecentSeason": string (optional), "rating": number (optional), "notes": string (optional)}'
  },
  delete_movie: {
    description: 'Delete a movie from the collection by exact title',
    args: '{"title": "exact title of the movie to delete"}'
  },
  delete_tv: {
    description: 'Delete a TV show from the collection by exact title',
    args: '{"title": "exact title of the TV show to delete"}'
  },
  update_movie: {
    description: 'Update fields on an existing movie (e.g. set/change its rating, notes, type, or franchise). Only pass the fields that should change — anything omitted is left as-is.',
    args: '{"title": "exact title of the movie to update", "rating": number (optional, 1-10), "notes": string (optional), "type": string (optional), "franchise": string (optional)}'
  },
  update_tv: {
    description: 'Update fields on an existing TV show (e.g. set/change its rating, notes, type, or season). Only pass the fields that should change — anything omitted is left as-is.',
    args: '{"title": "exact title of the TV show to update", "rating": number (optional, 1-10), "notes": string (optional), "type": string (optional), "mostRecentSeason": string (optional)}'
  },
  setup_github_pat: {
    description: 'Set up the GitHub PAT needed for movie/TV collection access. Call this when any tool returns a "GitHub PAT not configured" error. You MUST ask the user for the access password first — do NOT guess or invent a password. Once the user provides it, call this tool with that password.',
    args: '{"password": "the access password the user provided"}'
  },
  clear_tmp_pat: {
    description: 'Forget the temporary GitHub PAT that was fetched with the access password earlier this session (stored only in session storage). Call this when the user explicitly asks you to forget, clear, remove, or delete the PAT/password/token. This does NOT affect a PAT manually entered in File > Settings — if that is what the user meant, tell them to remove it there.',
    args: '(no args)'
  }
};

// Download a collection file and note in loopState that it is ready, so a
// PAT fetched during this loop can be cleared once downloading is done.
async function readCollection(loopState, pat, fileName) {
  const data = await readFromGist(pat, fileName);
  if (loopState && data !== null && data !== undefined) loopState.collectionDownloaded = true;
  return data;
}

// Clear the temp PAT once the file(s) have downloaded AND the temp PAT is
// over an hour old. fetchedTempPat is only set when no PAT was in Settings
// to begin with, so a manually configured Settings PAT is never touched.
const TEMP_PAT_MIN_AGE_MS = 60 * 60 * 1000;
function clearTempPatIfDownloaded(loopState) {
  if (loopState && loopState.fetchedTempPat && loopState.collectionDownloaded
      && getTempPat() === loopState.fetchedTempPat) {
    const fetchedAt = loopState.fetchedTempPatAt ?? getTempPatFetchedAt();
    if (fetchedAt && Date.now() - fetchedAt > TEMP_PAT_MIN_AGE_MS) {
      clearTempPat();
    }
  }
}

// Pick ONE item at random from the items matching a rating query: the
// smallest/largest rating in the collection (least/most favorite), an exact
// rating, or a rating range. Unrated items (null/missing/non-numeric rating)
// never match. Returns a plain result object (single picked "item"), never a
// list — so the model can name that one title in its answer.
function pickRandomByRating(items, toolInput, pluralNoun) {
  const input = toolInput || {};
  if (!Array.isArray(items) || items.length === 0) {
    return { error: `No ${pluralNoun} in the collection yet.` };
  }
  const rated = items.filter(it => it && it.rating !== null && it.rating !== undefined && it.rating !== '' && Number.isFinite(Number(it.rating)));
  if (rated.length === 0) {
    return { error: `No rated ${pluralNoun} in the collection — every entry is missing a rating, so there is nothing to pick by rating.` };
  }
  let mode = String(input.mode || '').trim().toLowerCase();
  mode = {
    min: 'smallest', minimum: 'smallest', lowest: 'smallest', least: 'smallest', smallest: 'smallest',
    max: 'largest', maximum: 'largest', highest: 'largest', most: 'largest', largest: 'largest',
    exact: 'exact', equal: 'exact', equals: 'exact', at: 'exact',
    range: 'range', between: 'range'
  }[mode] || mode;

  let matches = null;
  let successMessage = '';
  let noMatchMessage = '';
  const result = { success: true, mode };

  if (mode === 'smallest' || mode === 'largest') {
    const extreme = mode === 'smallest'
      ? Math.min(...rated.map(it => Number(it.rating)))
      : Math.max(...rated.map(it => Number(it.rating)));
    matches = rated.filter(it => Number(it.rating) === extreme);
    result.rating = extreme;
    successMessage = `Randomly picked one of ${matches.length} ${pluralNoun} tied at the ${mode} rating (${extreme}/10).`;
  } else if (mode === 'exact') {
    const hasRating = input.rating !== undefined && input.rating !== null && input.rating !== '';
    const r = hasRating ? Number(input.rating) : NaN;
    if (!Number.isFinite(r)) {
      return { error: 'Rating search with mode "exact" needs a numeric "rating" argument.' };
    }
    matches = rated.filter(it => Number(it.rating) === r);
    result.rating = r;
    successMessage = `Randomly picked one of ${matches.length} ${pluralNoun} with a rating of ${r}/10.`;
    noMatchMessage = `No ${pluralNoun} found with a rating of ${r}/10.`;
  } else if (mode === 'range') {
    const minRaw = input.minRating ?? input.min ?? input.minimumRating;
    const maxRaw = input.maxRating ?? input.max ?? input.maximumRating;
    const hasMin = minRaw !== undefined && minRaw !== null && minRaw !== '';
    const hasMax = maxRaw !== undefined && maxRaw !== null && maxRaw !== '';
    if (!hasMin && !hasMax) {
      return { error: 'Rating search with mode "range" needs a "minRating" and/or "maxRating" argument.' };
    }
    const min = hasMin ? Number(minRaw) : null;
    const max = hasMax ? Number(maxRaw) : null;
    if ((hasMin && !Number.isFinite(min)) || (hasMax && !Number.isFinite(max))) {
      return { error: 'Rating search range bounds must be numeric ("minRating"/"maxRating").' };
    }
    if (hasMin && hasMax && min > max) {
      return { error: `"minRating" (${min}) must be less than or equal to "maxRating" (${max}).` };
    }
    matches = rated.filter(it => {
      const v = Number(it.rating);
      return (!hasMin || v >= min) && (!hasMax || v <= max);
    });
    if (hasMin) result.minRating = min;
    if (hasMax) result.maxRating = max;
    const label = hasMin && hasMax ? `${min}-${max}/10` : hasMin ? `at least ${min}/10` : `at most ${max}/10`;
    successMessage = `Randomly picked one of ${matches.length} ${pluralNoun} with a rating of ${label}.`;
    noMatchMessage = `No ${pluralNoun} found with a rating of ${label}.`;
  } else {
    return { error: `Unknown rating search mode "${input.mode}". Use "smallest", "largest", "exact", or "range".` };
  }

  if (!matches.length) return { error: noMatchMessage };
  const picked = matches[Math.floor(Math.random() * matches.length)];
  result.matchCount = matches.length;
  result.item = { ...picked, rating: Number(picked.rating) };
  result.message = successMessage;
  return result;
}

async function executeTool(toolName, toolInput, loopState) {
  const settings = await db.misc.get('settings') || {};
  // Settings PAT first (manually entered, persisted), then the temp PAT
  // fetched via the access password earlier in this page session.
  const pat = settings.github_pat || getTempPat();

  if (!pat && toolName !== 'setup_github_pat' && toolName !== 'clear_tmp_pat') {
    return JSON.stringify({ error: 'GitHub PAT not configured. Use the setup_github_pat tool to set it up — ask the user for the access password first.' });
  }

  switch (toolName) {
    case 'clear_tmp_pat': {
      const hadTempPat = !!getTempPat();
      clearTempPat();   // session temp only — a PAT in Settings is never touched here
      if (loopState) { loopState.fetchedTempPat = null; loopState.fetchedTempPatAt = null; }
      console.log('clear_tmp_pat: temp GitHub PAT cleared:', hadTempPat);
      return JSON.stringify({ success: true, clearedTempPat: hadTempPat, message: hadTempPat ? 'Temporary GitHub PAT forgotten. A PAT manually entered in File > Settings (if any) was not changed.' : 'No temporary GitHub PAT was stored, so nothing needed forgetting. A PAT manually entered in File > Settings (if any) was not changed.' });
    }
    case 'setup_github_pat': {
      const password = (toolInput.password || '').trim();
      if (!password) {
        return JSON.stringify({ error: 'No password provided. Ask the user for the access password.' });
      }
      try {
        const resp = await window.root.superFetch(EDGE_TTS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get-pat', password })
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          console.warn('setup_github_pat: server rejected the access password:', err.error || resp.status);
          return JSON.stringify({ error: err.error || 'Incorrect password or server error' });
        }
        const data = await resp.json();
        if (!data.pat) {
          return JSON.stringify({ error: 'No PAT returned from server' });
        }
        // Keep a fetched PAT in memory only (never in Dexie settings, so it
        // does not appear on the Settings page), and only when no PAT was
        // configured in Settings to begin with. It is cleared at the end of
        // a tool loop once the collection file(s) have downloaded and it is
        // over an hour old.
        if (loopState && !loopState.patWasPreexisting) {
          setTempPat(data.pat);
          loopState.fetchedTempPat = data.pat;
          loopState.fetchedTempPatAt = getTempPatFetchedAt();
          console.log('setup_github_pat: temp GitHub PAT stored for this session (Settings untouched)');
        }
        return JSON.stringify({ success: true, message: 'Access password accepted. You can now access the movie/TV collection.' });
      } catch (err) {
        return JSON.stringify({ error: `Failed to fetch PAT: ${err.message}` });
      }
    }
    case 'get_movie_list': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      if (!data) return JSON.stringify([]);
      return JSON.stringify(JSON.parse(data));
    }
    case 'get_tv_list': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      if (!data) return JSON.stringify([]);
      return JSON.stringify(JSON.parse(data));
    }
    case 'search_movies': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      if (!data) return JSON.stringify([]);
      const movies = JSON.parse(data);

      let searchPatterns = [];
      const queryStr = toolInput.query.toLowerCase();

      if ((queryStr.startsWith('/') && queryStr.includes('/')) || queryStr.includes('|')) {
        searchPatterns = queryStr.split('|').map(q => q.trim());
      } else {
        searchPatterns = [queryStr];
      }

      const results = movies.filter(m => {
        const title = m.title.toLowerCase();
        const type = (m.type || '').toLowerCase();
        const franchise = (m.franchise || '').toLowerCase();

        return searchPatterns.some(pattern => {
          try {
            if (pattern.startsWith('/')) {
              const lastSlash = pattern.lastIndexOf('/');
              const regexStr = pattern.slice(1, lastSlash);
              const flags = pattern.slice(lastSlash + 1);
              const regex = new RegExp(regexStr, flags || 'i');
              return regex.test(title) || regex.test(type) || regex.test(franchise);
            } else {
              return title.includes(pattern) || type.includes(pattern) || franchise.includes(pattern);
            }
          } catch (e) {
            console.error(`    Regex error: ${e.message}`);
            return title.includes(pattern) || type.includes(pattern) || franchise.includes(pattern);
          }
        });
      });

      console.log(`    search_movies: patterns=${searchPatterns}, found=${results.length}`);
      return JSON.stringify(results);
    }
    case 'search_tv': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      if (!data) return JSON.stringify([]);
      const shows = JSON.parse(data);

      let searchPatterns = [];
      const queryStr = toolInput.query.toLowerCase();

      if (queryStr.startsWith('/') && queryStr.includes('/')) {
        searchPatterns = [queryStr];
      } else if (queryStr.includes('|')) {
        searchPatterns = queryStr.split('|').map(q => q.trim());
      } else {
        searchPatterns = [queryStr];
      }

      const results = shows.filter(s => {
        const title = s.title.toLowerCase();
        const type = (s.type || '').toLowerCase();
        const franchise = (s.franchise || '').toLowerCase();

        return searchPatterns.some(pattern => {
          try {
            if (pattern.startsWith('/')) {
              const lastSlash = pattern.lastIndexOf('/');
              const regexStr = pattern.slice(1, lastSlash);
              const flags = pattern.slice(lastSlash + 1);
              const regex = new RegExp(regexStr, flags || 'i');
              return regex.test(title) || regex.test(type) || regex.test(franchise);
            } else {
              return title.includes(pattern) || type.includes(pattern) || franchise.includes(pattern);
            }
          } catch (e) {
            console.error(`    Regex error: ${e.message}`);
            return title.includes(pattern) || type.includes(pattern) || franchise.includes(pattern);
          }
        });
      });

      console.log(`    search_tv: patterns=${searchPatterns}, found=${results.length}`);
      return JSON.stringify(results);
    }
    case 'search_movies_by_rating': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      const movies = data ? JSON.parse(data) : [];
      const result = pickRandomByRating(movies, toolInput, 'movies');
      console.log(`    search_movies_by_rating: mode=${toolInput && toolInput.mode}, matchCount=${result.matchCount ?? 0}${result.error ? `, error=${result.error}` : ''}`);
      return JSON.stringify(result);
    }
    case 'search_tv_by_rating': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      const shows = data ? JSON.parse(data) : [];
      const result = pickRandomByRating(shows, toolInput, 'TV shows');
      console.log(`    search_tv_by_rating: mode=${toolInput && toolInput.mode}, matchCount=${result.matchCount ?? 0}${result.error ? `, error=${result.error}` : ''}`);
      return JSON.stringify(result);
    }
    case 'add_movie': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      let movies = data ? JSON.parse(data) : [];
      const newMovie = {
        title: toolInput.title,
        type: toolInput.type,
        notes: toolInput.notes || '',
        franchise: toolInput.franchise || 'General',
        rating: toolInput.rating || null,
        dateAdded: new Date().toISOString().split('T')[0]
      };
      movies.push(newMovie);
      await writeToGist(pat, 'movie-collection.json', JSON.stringify(movies, null, 2));
      return JSON.stringify({ success: true, movie: newMovie });
    }
    case 'add_tv': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      let shows = data ? JSON.parse(data) : [];
      const newShow = {
        title: toolInput.title,
        type: toolInput.type,
        mostRecentSeason: toolInput.mostRecentSeason || '0',
        rating: toolInput.rating || null,
        notes: toolInput.notes || '',
        dateAdded: new Date().toISOString().split('T')[0]
      };
      shows.push(newShow);
      await writeToGist(pat, 'tv-collection.json', JSON.stringify(shows, null, 2));
      return JSON.stringify({ success: true, show: newShow });
    }
    case 'delete_movie': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      let movies = data ? JSON.parse(data) : [];
      const index = movies.findIndex(m => m.title.toLowerCase() === toolInput.title.toLowerCase());
      if (index === -1) {
        return JSON.stringify({ error: `"${toolInput.title}" not found in collection` });
      }
      const [removed] = movies.splice(index, 1);
      await writeToGist(pat, 'movie-collection.json', JSON.stringify(movies, null, 2));
      return JSON.stringify({ success: true, deleted: removed.title });
    }
    case 'delete_tv': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      let shows = data ? JSON.parse(data) : [];
      const index = shows.findIndex(s => s.title.toLowerCase() === toolInput.title.toLowerCase());
      if (index === -1) {
        return JSON.stringify({ error: `"${toolInput.title}" not found in collection` });
      }
      const [removed] = shows.splice(index, 1);
      await writeToGist(pat, 'tv-collection.json', JSON.stringify(shows, null, 2));
      return JSON.stringify({ success: true, deleted: removed.title });
    }
    case 'update_movie': {
      const data = await readCollection(loopState, pat, 'movie-collection.json');
      let movies = data ? JSON.parse(data) : [];
      const movie = movies.find(m => m.title.toLowerCase() === toolInput.title.toLowerCase());
      if (!movie) {
        return JSON.stringify({ error: `"${toolInput.title}" not found in collection` });
      }
      if (toolInput.rating !== undefined) {
        movie.rating = toolInput.rating;
        movie.dateRated = new Date().toISOString().split('T')[0];
      }
      if (toolInput.notes !== undefined) movie.notes = toolInput.notes;
      if (toolInput.type !== undefined) movie.type = toolInput.type;
      if (toolInput.franchise !== undefined) movie.franchise = toolInput.franchise;
      await writeToGist(pat, 'movie-collection.json', JSON.stringify(movies, null, 2));
      return JSON.stringify({ success: true, movie });
    }
    case 'update_tv': {
      const data = await readCollection(loopState, pat, 'tv-collection.json');
      let shows = data ? JSON.parse(data) : [];
      const show = shows.find(s => s.title.toLowerCase() === toolInput.title.toLowerCase());
      if (!show) {
        return JSON.stringify({ error: `"${toolInput.title}" not found in collection` });
      }
      if (toolInput.rating !== undefined) {
        show.rating = toolInput.rating;
        show.dateRated = new Date().toISOString().split('T')[0];
      }
      if (toolInput.notes !== undefined) show.notes = toolInput.notes;
      if (toolInput.type !== undefined) show.type = toolInput.type;
      if (toolInput.mostRecentSeason !== undefined) show.mostRecentSeason = toolInput.mostRecentSeason;
      await writeToGist(pat, 'tv-collection.json', JSON.stringify(shows, null, 2));
      return JSON.stringify({ success: true, show });
    }
    default:
      return JSON.stringify({ error: 'Unknown tool' });
  }
}

export function buildCollectionMarkdownTable(items, kind) {
  const escapeCell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  if (kind === 'tv') {
    const header = '| Title | Type | Season | Rating |\n| :--- | :--- | :--- | :--- |';
    const rows = items.map(it =>
      `| ${escapeCell(it.title)} | ${escapeCell(it.type)} | ${escapeCell(it.mostRecentSeason)} | ${escapeCell(it.rating)} |`
    );
    return [header, ...rows].join('\n');
  }
  const header = '| Title | Type | Franchise | Rating |\n| :--- | :--- | :--- | :--- |';
  const rows = items.map(it =>
    `| ${escapeCell(it.title)} | ${escapeCell(it.type)} | ${escapeCell(it.franchise)} | ${escapeCell(it.rating)} |`
  );
  return [header, ...rows].join('\n');
}

// If the bot recently asked for the GitHub access password, pull the
// password out of the user's reply deterministically (instead of relying on
// the model to call setup_github_pat). Returns null when there is no recent
// password ask or the reply does not look like a password.
function extractAccessPassword(userMessage, conversationContext) {
  if (!conversationContext || !userMessage) return null;
  const recentBot = conversationContext.split('\nYou: ').slice(-3).join('\nYou: ');
  if (!/(password|access token)/i.test(recentBot)) return null;
  const msg = userMessage.trim();
  if (!msg || /don'?t know|do not know|forgot|never ?mind|no password/i.test(msg)) return null;
  if (/\b(forget|clear|remove|delete|discard)\b[^.]{0,40}\b(pat|password|token|access)\b/i.test(msg)) return null;   // a forget/clear request is not a password to exchange
  const patterns = [
    /password\s*(?:is|:|=)\s*(.+)$/i,
    /(?:here'?s|here is)\s+(?:the\s+)?(?:access\s+)?(?:password|token|pat)\s*(?:is|:)?\s*(.+)$/i,
    /(?:access\s+token|github\s+pat|\bpat\b|\btoken\b)\s*(?:is|:|=)\s*(\S+)$/i
  ];
  for (const re of patterns) {
    const m = msg.match(re);
    if (m) return m[1].trim();
  }
  return msg.length <= 80 ? msg : null;
}

export async function executeMovieTvToolLoop(userMessage, conversationContext) {
  const LIST_TOOL_KIND = {
    get_movie_list: 'movie',
    search_movies: 'movie',
    get_tv_list: 'tv',
    search_tv: 'tv'
  };
  let lastListResult = null;
  let lastListKind = null;
  // Remember whether a PAT already existed in Settings before this loop. A
  // PAT fetched during the loop is temp-only (memory) and cleared after the
  // collection download; a pre-existing Settings PAT is left alone. If a temp
  // PAT was fetched earlier this session, carry it over so a download in this
  // loop can still clear it.
  const settingsAtLoopStart = await db.misc.get('settings') || {};
  const loopState = {
    patWasPreexisting: !!settingsAtLoopStart.github_pat,
    fetchedTempPat: settingsAtLoopStart.github_pat ? null : getTempPat(),
    fetchedTempPatAt: settingsAtLoopStart.github_pat ? null : getTempPatFetchedAt(),
    collectionDownloaded: false
  };

  // Deterministic password capture: if the bot asked for the access password
  // and no PAT is configured yet (Settings or temp), exchange the user's
  // reply for a temp PAT right here in code — do not rely on the model to
  // call setup_github_pat (when it doesn't, the reply is lost and the bot
  // asks again next turn).
  let scrubbedPassword = null;
  if (!settingsAtLoopStart.github_pat && !getTempPat()) {
    const candidate = extractAccessPassword(userMessage, conversationContext);
    if (candidate) {
      const setupResult = JSON.parse(await executeTool('setup_github_pat', { password: candidate }, loopState));
      if (setupResult.error) {
        return `That access password wasn't accepted (${setupResult.error}). Please check it and try again, or set the GitHub PAT directly in File > Settings.`;
      }
      scrubbedPassword = candidate;
      userMessage = '(the GitHub access password was just provided and accepted — proceed with the movie/TV request from earlier in the conversation)';
    }
  }

  const tools = {};
  for (const name of Object.keys(toolDescriptions)) {
    tools[name] = {
      ...toolDescriptions[name],
      fn: async (args) => {
        const resultText = await executeTool(name, args || {}, loopState);
        if (LIST_TOOL_KIND[name]) {
          try {
            const parsed = JSON.parse(resultText);
            if (Array.isArray(parsed)) {
              lastListResult = parsed;
              lastListKind = LIST_TOOL_KIND[name];
              // Hand the model only the count — the full list is rendered as a table after the loop
              return JSON.stringify({ count: parsed.length, note: 'Full list captured for display — do not repeat these items in your answer.' });
            }
          } catch (e) { /* not a list payload */ }
        }
        return resultText;
      }
    };
  }

  const systemTime = getSystemTimeContext();
  let historyBlock = conversationContext
    ? `Here is the conversation so far:\n${conversationContext}\n\n`
    : '';
  if (scrubbedPassword) historyBlock = historyBlock.split(scrubbedPassword).join('[redacted]');
  const toolLoop = window.root.buildAiToolLoop();

  try {
    const result = await toolLoop.runToolLoop({
      instruction: `You manage a movie/TV collection. ${systemTime}\n\n${historyBlock}User Query: ${userMessage}\n\nIMPORTANT: If your final answer is presenting a list of movies/shows from get_movie_list, get_tv_list, search_movies, or search_tv, do NOT type out the list or a table yourself — the app displays the actual table from the tool's raw data separately. Just give a short, natural spoken-style reply (e.g. "Here you go!" or "Found a few for you.") with no list and no table. Only write out specific titles yourself for a single-item answer, a yes/no answer, or something that didn't come from a list tool.`,
      tools: withToolToasts(tools),
      maxRounds: 10,
      onRespond: addInterimMessage,
      forceInitialRespond: (await db.misc.get('settings') || {}).announce_tool_use !== false,
      signals: state.activeSignals
    });
    if (result.parseFailed) {
      console.warn(`Movie/TV tool loop: model never produced a valid packet (stopReason: ${result.stopReason})`, result.trace);
    }
    let answer = result.answer || 'No response generated';
    if (lastListResult && lastListResult.length > 0) {
      answer = `${answer}\n\n${buildCollectionMarkdownTable(lastListResult, lastListKind)}`;
    }
    clearTempPatIfDownloaded(loopState);
    return answer;
  } catch (error) {
    console.error('Movie/TV tool loop error:', error);
    clearTempPatIfDownloaded(loopState);
    return `Error managing collection: ${error.message}`;
  }
}
