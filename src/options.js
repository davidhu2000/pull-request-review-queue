import { fetchReviewQueue, fetchUserRepos, matchingRepos } from "./github.js";
import {
  DEFAULT_CHECK_LABEL,
  DEFAULT_QUERY,
  LOCAL,
  MIN_CHECK_SECONDS,
  MAX_CHECK_SECONDS,
  formatDuration,
  normalizeRepos,
  parseDurationToSeconds,
  readSettings,
  setDebugLogs,
  SYNC,
} from "./settings.js";

const tokenEl = document.getElementById("token");
const queueFilterEl = document.getElementById("queue-repo-filter");
const queryEl = document.getElementById("query");
const repoPickerEl = document.getElementById("repo-picker");
const filterEl = document.getElementById("filter");
const listEl = document.getElementById("repo-list");
const emptyEl = document.getElementById("repo-empty");
const statusEl = document.getElementById("status");
const countEl = document.getElementById("count");
const saveBtn = document.getElementById("save");
const loadBtn = document.getElementById("load-repos");
const selectSpecificBtn = document.getElementById("select-specific-repos");
const selectVisibleBtn = document.getElementById("select-visible");
const clearVisibleBtn = document.getElementById("clear-visible");
const checkFreqEl = document.getElementById("check-freq");
const debugLogsEl = document.getElementById("debug-logs");
const runCheckBtn = document.getElementById("run-check");

/** @type {Map<string, boolean>} */
const repoState = new Map();
/** @type {string[] | null} */
let loadedRepos = null;

function selectedRepos() {
  return [...repoState.entries()]
    .filter(([, on]) => on)
    .map(([name]) => name)
    .sort();
}

function updateCount() {
  const n = selectedRepos().length;
  countEl.textContent = n ? `${n} selected` : "";
  countEl.hidden = n === 0;
}

function renderList() {
  const repoFilter = queueFilterEl.value.trim();
  const names = repoFilter
    ? matchingRepos(loadedRepos ?? [], repoFilter)
    : [...repoState.keys()].sort();
  repoPickerEl.hidden = Boolean(repoFilter);
  selectSpecificBtn.hidden = !repoFilter || names.length === 0;
  listEl.hidden = names.length === 0;
  emptyEl.hidden = names.length > 0;
  listEl.replaceChildren();

  if (repoFilter) {
    for (const name of names) {
      const row = document.createElement("div");
      row.className = "repo-name";
      row.textContent = name;
      listEl.appendChild(row);
    }
    countEl.textContent = `${names.length} matching ${names.length === 1 ? "repo" : "repos"}`;
    countEl.hidden = names.length === 0;
    emptyEl.textContent = loadedRepos
      ? "No repos match the queue filter."
      : "Load from GitHub to preview matching repos.";
    return;
  }

  emptyEl.textContent = "Load from GitHub to choose repos.";
  const q = filterEl.value.trim().toLowerCase();
  for (const name of names) {
    const label = document.createElement("label");
    if (q && !name.includes(q)) label.hidden = true;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = Boolean(repoState.get(name));
    input.addEventListener("change", () => {
      repoState.set(name, input.checked);
      updateCount();
    });
    const span = document.createElement("span");
    span.textContent = name;
    label.append(input, span);
    listEl.appendChild(label);
  }
  updateCount();
}

function visibleLabels() {
  return [...listEl.querySelectorAll("label")].filter((el) => !el.hidden);
}

function onDebug(...args) {
  if (!debugLogsEl.checked) return;
  console.log("[PRQ]", ...args);
}

async function load() {
  const settings = await readSettings();
  tokenEl.value = settings.token;
  queueFilterEl.value = settings.repoFilter;
  queryEl.value = settings.query;
  repoState.clear();
  for (const name of settings.repos) repoState.set(name, true);
  renderList();
  checkFreqEl.value = settings.checkFreq || DEFAULT_CHECK_LABEL;
  debugLogsEl.checked = settings.debugLogs;
}

queueFilterEl.addEventListener("input", renderList);
selectSpecificBtn.addEventListener("click", () => {
  filterEl.value = queueFilterEl.value.trim();
  queueFilterEl.value = "";
  renderList();
  filterEl.focus();
});

tokenEl.addEventListener("input", () => {
  loadedRepos = null;
  if (queueFilterEl.value.trim()) renderList();
});

loadBtn.addEventListener("click", async () => {
  const token = tokenEl.value.trim();
  if (!token) {
    statusEl.textContent = "Paste token first.";
    return;
  }
  loadBtn.disabled = true;
  statusEl.textContent = "Loading repos…";
  try {
    const names = await fetchUserRepos(token, { onDebug });
    if (tokenEl.value.trim() !== token) {
      statusEl.textContent = "";
      return;
    }
    loadedRepos = names;
    const selected = new Set(selectedRepos());
    repoState.clear();
    for (const name of names) repoState.set(name, selected.has(name));
    for (const name of selected) {
      if (!repoState.has(name)) repoState.set(name, true);
    }
    renderList();
    statusEl.textContent = `Loaded ${names.length} repos.`;
  } catch (err) {
    statusEl.textContent = err instanceof Error ? err.message : String(err);
  } finally {
    loadBtn.disabled = false;
  }
});

filterEl.addEventListener("input", () => {
  const q = filterEl.value.trim().toLowerCase();
  for (const label of listEl.querySelectorAll("label")) {
    const name = label.querySelector("input")?.value || "";
    label.hidden = Boolean(q && !name.includes(q));
  }
});

selectVisibleBtn.addEventListener("click", () => {
  for (const label of visibleLabels()) {
    const input = label.querySelector("input");
    if (!input) continue;
    input.checked = true;
    repoState.set(input.value, true);
  }
  updateCount();
});

clearVisibleBtn.addEventListener("click", () => {
  for (const label of visibleLabels()) {
    const input = label.querySelector("input");
    if (!input) continue;
    input.checked = false;
    repoState.set(input.value, false);
  }
  updateCount();
});

saveBtn.addEventListener("click", async () => {
  const token = tokenEl.value.trim();
  const repoFilter = queueFilterEl.value.trim();
  const query = queryEl.value.trim() || DEFAULT_QUERY;
  queryEl.value = query;
  const repos = repoFilter ? [] : selectedRepos();
  const checkFreq = checkFreqEl.value.trim() || DEFAULT_CHECK_LABEL;
  const checkSeconds = parseDurationToSeconds(checkFreq);
  const bad = repos.find((r) => !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(r));
  if (bad) {
    statusEl.textContent = `Bad repo id: ${bad}`;
    return;
  }
  if (!repoFilter && !repos.length) {
    statusEl.textContent = "Select at least one repo or enter a queue filter.";
    return;
  }
  if (checkSeconds == null) {
    statusEl.textContent = "Bad frequency. Use 45s, 2m, 1h (unit required).";
    return;
  }
  if (checkSeconds < MIN_CHECK_SECONDS) {
    statusEl.textContent = `Frequency too short (min ${formatDuration(MIN_CHECK_SECONDS)}).`;
    return;
  }
  if (checkSeconds > MAX_CHECK_SECONDS) {
    statusEl.textContent = `Frequency too long (max ${formatDuration(MAX_CHECK_SECONDS)}).`;
    return;
  }
  const normalized = formatDuration(checkSeconds);
  checkFreqEl.value = normalized;
  try {
    await chrome.storage.sync.set({
      [SYNC.token]: token,
      [SYNC.repoFilter]: repoFilter,
      [SYNC.query]: query,
      ...(repoFilter ? {} : { [SYNC.repos]: repos }),
      [SYNC.checkSeconds]: checkSeconds,
      [SYNC.checkFreq]: normalized,
      [SYNC.debugLogs]: debugLogsEl.checked,
    });
  } catch (err) {
    statusEl.textContent = err instanceof Error ? err.message : String(err);
    return;
  }
  statusEl.textContent = "Saved.";
  chrome.runtime
    .sendMessage({ type: "SET_CHECK_FREQUENCY", seconds: checkSeconds })
    .catch(() => {});
  chrome.runtime
    .sendMessage({ type: "GET_QUEUE", force: true })
    .catch(() => {});
});

debugLogsEl.addEventListener("change", async () => {
  await setDebugLogs(debugLogsEl.checked);
});

// Background schedule + fetch logs (when this Options page is open).
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "PRQ_CONSOLE") return;
  if (!debugLogsEl.checked) return;
  console.log("[PRQ]", ...(Array.isArray(msg.args) ? msg.args : []));
});

/** Persist queue via SW; fall back if SW build is stale mid-reload. */
async function persistQueueItems(items) {
  const res = await chrome.runtime
    .sendMessage({ type: "PERSIST_QUEUE", items })
    .catch((err) => ({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }));
  if (res?.ok) return res;

  const at = Date.now();
  await chrome.storage.local.set({
    [LOCAL.queueItems]: items,
    [LOCAL.queueAt]: at,
    [LOCAL.queueError]: "",
    [LOCAL.queueReady]: true,
  });
  await chrome.runtime
    .sendMessage({ type: "UPDATE_BADGE", count: items.length })
    .catch(() => {});
  return { ok: true, at, count: items.length };
}

runCheckBtn.addEventListener("click", async () => {
  statusEl.textContent = "Running queue check…";
  runCheckBtn.disabled = true;
  try {
    const settings = await readSettings();
    const token = tokenEl.value.trim() || settings.token;
    const repos = selectedRepos().length ? selectedRepos() : settings.repos;
    const items = await fetchReviewQueue(token, normalizeRepos(repos), {
      repoFilter: queueFilterEl.value,
      query: queryEl.value,
      onDebug,
    });
    await persistQueueItems(items);
    statusEl.textContent = `Queue check done (${items.length} pull requests).`;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[PRQ]", "queue check failed", message);
    statusEl.textContent = message;
  } finally {
    runCheckBtn.disabled = false;
  }
});

document.getElementById("version").textContent = `v${chrome.runtime.getManifest().version}`;
load();
