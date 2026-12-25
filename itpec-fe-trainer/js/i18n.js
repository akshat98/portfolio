// English edition. Retain the two-argument helper for the shared widgets.
// Old Russian-language bookmarks must not switch the interface back to Russian.
export function setLang(_lang) {}

export function lang() {
  return 'en';
}

export function tr(_original, english) {
  return english;
}
