// Static-host dictionary. This never reads or modifies the desktop server's files.
const KEY = 'itpec.fe.v1.browserDictionary';

export function readDictionary() {
  const raw = localStorage.getItem(KEY);
  const data = raw ? JSON.parse(raw) : { words: [], translations: {} };
  if (!Array.isArray(data.words) || !data.translations || typeof data.translations !== 'object') {
    throw new Error('The saved browser dictionary is invalid.');
  }
  return data;
}

function write(data) {
  // Let quota/privacy errors reach the UI; never claim an unsaved word was saved.
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function clean(phrase) {
  return String(phrase).normalize('NFKC').replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ').replace(/^[\s.,;:!?()[\]{}"'«»…–—/\-]+|[\s.,;:!?()[\]{}"'«»…–—/\-]+$/g, '');
}

export function addWord(phrase, context, qid) {
  phrase = clean(phrase);
  if (!phrase || phrase.length > 120) throw new Error('Choose a word or phrase of 1–120 characters.');
  const key = phrase.toLowerCase();
  const data = readDictionary();
  let word = data.words.find(w => w.key === key);
  const created = !word;
  if (!word) {
    word = { key, phrase, added: new Date().toISOString(), contexts: [] };
    data.words.push(word);
  }
  qid = String(qid || '').slice(0, 40);
  if (qid && !word.contexts.some(c => c.qid === qid)) {
    word.contexts.push({ qid, text: String(context || '').replace(/\s+/g, ' ').trim().slice(0, 400) });
  }
  write(data);
  return { word, created };
}

export function removeWord(key) {
  const data = readDictionary();
  data.words = data.words.filter(w => w.key !== key);
  delete data.translations[key];
  write(data);
}

export function defineWord(key, meaning) {
  const data = readDictionary();
  if (!data.words.some(w => w.key === key)) throw new Error('Word not found.');
  meaning = String(meaning).trim();
  if (!meaning || meaning.length > 2000) throw new Error('Enter a definition of 1–2,000 characters.');
  data.translations[key] = { ru: meaning }; // Legacy schema; the meaning is English.
  write(data);
  return data.translations[key];
}
