// Applications live only in this browser tab (sessionStorage). Nothing is sent
// to a server, and everything disappears when the tab is closed or cleared.

const KEY = 'dhwani.applications';

function readAll() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}

function writeAll(list) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage blocked (private mode): the app keeps working for the current form
  }
}

let memory = readAll();

export const listApplications = () => [...memory].sort((a, b) => b.createdAt - a.createdAt);
export const getApplication = (id) => memory.find((a) => a.id === id) || null;

export function saveApplication(app) {
  memory = memory.filter((a) => a.id !== app.id).concat(app);
  writeAll(memory);
}

export function deleteApplication(id) {
  memory = memory.filter((a) => a.id !== id);
  writeAll(memory);
}

export function clearApplications() {
  memory = [];
  writeAll(memory);
}

export function newApplication(formId, lang) {
  return {
    id: Math.random().toString(36).slice(2, 10),
    formId,
    lang,
    createdAt: Date.now(),
    status: 'in_progress',
    answers: {},
    meta: {},
    overrides: {},
  };
}
