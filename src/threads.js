import { db, generateUUID } from './db.js';
import { state, dom } from './state.js';
import { loadMessages, loadThreads } from './ui.js';
import { resetInactivityTimer } from './face.js';
import { readFromGist, writeToGist, getTempPat } from './gist.js';
import { RUCKUS_GREETING } from './config.js';

function getPrompt2() {
  let prompt2 = window.prompt2;
  if (!prompt2 && window.root?.createAppMain) {
    prompt2 = window.root.createAppMain().getPrompt2();
    window.prompt2 = prompt2;
  }
  return prompt2;
}

async function openThread(uuid) {
  state.currentThreadUuid = uuid;
  dom.threadSelect.value = uuid;
  await loadMessages(uuid);
  const settings = await db.misc.get('settings') || {};
  await db.misc.put({
    key: 'settings',
    ...settings,
    lastThreadUuid: uuid
  });
  resetInactivityTimer();
}

async function deleteThreadByUuid(uuid) {
  const wasCurrent = state.currentThreadUuid === uuid;
  await db.messages.where('threadUuid').equals(uuid).delete();
  await db.threads.delete(uuid);
  const settings = await db.misc.get('settings') || {};
  if (settings.lastThreadUuid === uuid) {
    const { lastThreadUuid: _deletedUuid, ...restSettings } = settings;
    await db.misc.put({ key: 'settings', ...restSettings });
  }
  if (wasCurrent) {
    state.currentThreadUuid = null;
  }
  await loadThreads();
  if (wasCurrent) {
    dom.threadSelect.value = '';
    await loadMessages(null);
  }
}

export async function manageThreads() {
  const threads = await db.threads.orderBy('lastActive').reverse().toArray();

  const overlay = document.createElement('div');
  overlay.className = 'threadManageOverlay';

  const panel = document.createElement('div');
  panel.className = 'threadManagePanel';

  const header = document.createElement('div');
  header.className = 'threadManageHeader';
  header.textContent = 'Manage Threads';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'threadManageClose';
  closeBtn.textContent = '\u00d7';
  closeBtn.title = 'Close';
  header.appendChild(closeBtn);
  panel.appendChild(header);

  const listEl = document.createElement('div');
  listEl.className = 'threadManageList';
  panel.appendChild(listEl);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  const onKeyDown = (e) => { if (e.key === 'Escape') close(); };
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown, true);
  };
  document.addEventListener('keydown', onKeyDown, true);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const newBtn = document.createElement('button');
  newBtn.className = 'threadManageNew';
  newBtn.textContent = '+ New Thread';
  newBtn.addEventListener('click', async () => { close(); await createNewThread(); });
  panel.appendChild(newBtn);

  if (!threads.length) {
    const empty = document.createElement('div');
    empty.className = 'threadManageEmpty';
    empty.textContent = 'No threads yet.';
    listEl.appendChild(empty);
    return;
  }

  for (const thread of threads) {
    const threadName = thread.name || 'Unnamed';
    const row = document.createElement('div');
    row.className = 'threadManageRow';
    row.dataset.uuid = thread.uuid;

    const openBtn = document.createElement('button');
    openBtn.className = 'threadManageOpen';
    const nameEl = document.createElement('span');
    nameEl.className = 'threadManageName';
    nameEl.textContent = threadName;
    const metaEl = document.createElement('span');
    metaEl.className = 'threadManageMeta';
    const msgCount = await db.messages.where('threadUuid').equals(thread.uuid).count();
    const when = new Date(thread.lastActive || thread.createdAt || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    metaEl.textContent = when + ' \u2022 ' + msgCount + (msgCount === 1 ? ' message' : ' messages') + (thread.uuid === state.currentThreadUuid ? ' \u2022 current' : '');
    openBtn.appendChild(nameEl);
    openBtn.appendChild(metaEl);
    openBtn.addEventListener('click', async () => { close(); await openThread(thread.uuid); });

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'threadManageDelete';
    deleteBtn.textContent = '\u{1F5D1}';
    deleteBtn.title = 'Delete "' + threadName + '"';
    deleteBtn.setAttribute('aria-label', deleteBtn.title);
    deleteBtn.addEventListener('click', () => {
      row.textContent = '';
      const confirmWrap = document.createElement('div');
      confirmWrap.className = 'threadManageConfirm';
      const text = document.createElement('span');
      text.textContent = 'Delete "' + threadName + '"? This cannot be undone.';
      const yesBtn = document.createElement('button');
      yesBtn.className = 'threadManageConfirmDelete';
      yesBtn.textContent = 'Delete';
      yesBtn.addEventListener('click', async () => {
        await deleteThreadByUuid(thread.uuid);
        row.remove();
        if (!listEl.querySelector('.threadManageRow')) {
          const empty = document.createElement('div');
          empty.className = 'threadManageEmpty';
          empty.textContent = 'No threads yet.';
          listEl.appendChild(empty);
        }
      });
      const noBtn = document.createElement('button');
      noBtn.className = 'threadManageCancelDelete';
      noBtn.textContent = 'Cancel';
      noBtn.addEventListener('click', () => { close(); manageThreads(); });
      confirmWrap.appendChild(text);
      confirmWrap.appendChild(yesBtn);
      confirmWrap.appendChild(noBtn);
      row.appendChild(confirmWrap);
    });

    row.appendChild(openBtn);
    row.appendChild(deleteBtn);
    listEl.appendChild(row);
  }
}

export async function createNewThread() {
  const threadUuid = generateUUID();
  const thread = {
    uuid: threadUuid,
    name: 'New Thread',
    createdAt: Date.now(),
    lastActive: Date.now()
  };
  await db.threads.add(thread);
  await db.messages.add({
    threadUuid,
    role: 'ai',
    text: RUCKUS_GREETING,
    emotion: 'happy',
    timestamp: Date.now()
  });
  await loadThreads();
  state.currentThreadUuid = threadUuid;
  await loadMessages(threadUuid);
  resetInactivityTimer();
}

export async function deleteCurrentThread() {
  const prompt2 = getPrompt2();

  if (!state.currentThreadUuid) {
    if (prompt2) {
      await prompt2({
        message: {
          type: 'none',
          html: '<div style="text-align:center; color:var(--text-primary);">No thread selected</div>'
        }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
    return;
  }

  if (!prompt2) return;

  const result = await prompt2({
    message: {
      type: 'none',
      html: '<div style="text-align:center; color:var(--text-primary);">Are you sure you want to delete this thread? This cannot be undone.</div>'
    }
  }, {
    submitButtonText: 'Delete',
    cancelButtonText: 'Cancel'
  });

  if (!result) return;

  await deleteThreadByUuid(state.currentThreadUuid);
}

export async function backupThread() {
  const prompt2 = getPrompt2();

  if (!state.currentThreadUuid) {
    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: '<div style="text-align:center; color:var(--text-primary);">No thread selected</div>' }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
    return;
  }

  const settings = await db.misc.get('settings') || {};
  const pat = settings.github_pat || getTempPat();

  if (!pat) {
    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: '<div style="text-align:center; color:var(--text-primary);">GitHub PAT not configured. Go to File &gt; Settings.</div>' }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
    return;
  }

  try {
    const thread = await db.threads.get(state.currentThreadUuid);
    const messages = await db.messages.where('threadUuid').equals(state.currentThreadUuid).toArray();

    const backupData = {
      thread: {
        uuid: thread.uuid,
        name: thread.name,
        createdAt: thread.createdAt,
        lastActive: thread.lastActive
      },
      messages: messages,
      backupDate: new Date().toISOString()
    };

    await writeToGist(pat, 'ruckus-thread-backup.json', JSON.stringify(backupData, null, 2));

    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: `<div style="text-align:center; color:var(--text-primary);">✓ Thread backed up: "${thread.name}" (${messages.length} messages)</div>` }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
  } catch (error) {
    console.error('Backup error:', error);
    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: `<div style="text-align:center; color:var(--text-primary);">Error backing up thread: ${error.message}</div>` }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
  }
}

export async function restoreThread() {
  const prompt2 = getPrompt2();

  const settings = await db.misc.get('settings') || {};
  const pat = settings.github_pat || getTempPat();

  if (!pat) {
    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: '<div style="text-align:center; color:var(--text-primary);">GitHub PAT not configured. Go to File &gt; Settings.</div>' }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
    return;
  }

  try {
    const backupJson = await readFromGist(pat, 'ruckus-thread-backup.json');

    if (!backupJson) {
      if (prompt2) {
        await prompt2({
          message: { type: 'none', html: '<div style="text-align:center; color:var(--text-primary);">No backup found. Backup a thread first using Thread &gt; Backup</div>' }
        }, { cancelButtonText: null, submitButtonText: 'OK' });
      }
      return;
    }

    const backupData = JSON.parse(backupJson);
    const threadData = backupData.thread;
    const threadExists = await db.threads.get(threadData.uuid);

    if (threadExists) {
      const result = await prompt2({
        message: { type: 'none', html: `<div style="text-align:center; color:var(--text-primary);">Thread "${threadData.name}" already exists. Overwrite?</div>` }
      }, { submitButtonText: 'Overwrite', cancelButtonText: 'Cancel' });
      if (!result) return;
      await db.messages.where('threadUuid').equals(threadData.uuid).delete();
      await db.threads.update(threadData.uuid, threadData);
    } else {
      await db.threads.add(threadData);
    }

    for (const msg of backupData.messages) {
      delete msg.id;
      await db.messages.add(msg);
    }

    state.currentThreadUuid = threadData.uuid;
    await loadThreads();
    dom.threadSelect.value = threadData.uuid;
    await loadMessages(threadData.uuid);

    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: `<div style="text-align:center; color:var(--text-primary);">✓ Thread restored: "${threadData.name}" (${backupData.messages.length} messages)</div>` }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
  } catch (error) {
    console.error('Restore error:', error);
    if (prompt2) {
      await prompt2({
        message: { type: 'none', html: `<div style="text-align:center; color:var(--text-primary);">Error restoring thread: ${error.message}</div>` }
      }, { cancelButtonText: null, submitButtonText: 'OK' });
    }
  }
}
