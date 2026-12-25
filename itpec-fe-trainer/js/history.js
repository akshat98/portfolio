// History: saved attempts (per exam part) and the log of every question seen.

import { el, clear, hms, pct, plural, formatDate } from './util.js';
import * as bank from './bank.js';
import * as store from './store.js';
import * as ui from './ui.js';
import { grade } from './exam.js';

export function historyScreen(root, navigate, route) {
  const state = { tab: route.tab || 'attempts', part: route.part || 'A' };
  const body = el('div', {});

  const render = () => {
    clear(body).append(
      el('div', { class: 'chips', style: 'margin-bottom:18px' },
        ...Object.values(bank.PART_SPEC).map((p) => el('button', {
          class: `chip${state.part === p.id ? ' is-on' : ''}`,
          onclick: () => { state.part = p.id; render(); },
        }, p.name))),
      state.tab === 'attempts' ? attemptsPanel(state.part, navigate, render) : questionsPanel(state.part, render));
  };

  const tabs = el('div', { class: 'tabs' },
    ...[['attempts', "Exam attempts"], ['questions', "Questions answered"]]
      .map(([id, label]) => el('button', {
        class: state.tab === id ? 'is-on' : '',
        onclick: (e) => {
          state.tab = id;
          [...tabs.children].forEach((c) => c.classList.toggle('is-on', c === e.currentTarget));
          render();
        },
      }, label)));

  clear(root).append(el('div', {},
    el('div', { class: 'hero' },
      el('div', {},
        el('span', { class: 'eyebrow' }, "Archive"),
        el('h1', {}, "Study history"),
        el('p', {}, "Attempts and statistics are stored in this browser and are divided into parts of the exam.")),
      el('button', {
        class: 'btn btn--ghost btn--sm',
        onclick: async () => {
          const ok = await ui.confirmAction({
            title: "Full reset?",
            message: "All attempts of both parts and all statistics on the questions will be deleted. This cannot be undone.",
            confirmLabel: "Delete everything",
          });
          if (ok) { store.clearAttempts(); store.clearStats(); store.clearRunning(); render(); }
        },
      }, "Full reset")),
    tabs, body));

  render();
}

/* ── Attempts ─────────────────────────────────────────────────────────── */

function attemptsPanel(part, navigate, refresh) {
  const attempts = store.attemptsFor(part);
  const panel = el('div', {});

  if (!attempts.length) {
    return el('div', {}, ui.emptyState(
      "There are no saved attempts for this part yet.",
      el('a', { class: 'btn', href: '#/exam', style: 'margin-top:14px' }, "Take an exam")));
  }

  const scores = attempts.map((a) => grade(a).score);
  const best = Math.max(...scores);
  const avg = Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);

  panel.append(
    el('div', { class: 'statstrip' },
      cell(String(attempts.length), "attempts"),
      cell(`${best}%`, "best result"),
      cell(`${avg}%`, "on average"),
      cell(String(scores.filter((s) => s >= bank.PASS_PCT).length), `passed (≥${bank.PASS_PCT}%)`)),
    el('div', { class: 'section__head' },
      el('h2', {}, "Attempts"),
      el('button', {
        class: 'btn btn--ghost btn--sm',
        onclick: async () => {
          const ok = await ui.confirmAction({
            title: `Clear history ${bank.PART_SPEC[part].name}?`,
            message: `Delete ${plural(attempts.length, "attempt", "attempts", "attempts")} for this part? Question statistics will be kept.`,
            confirmLabel: "Clear",
          });
          if (ok) { store.clearAttempts(part); refresh(); }
        },
      }, "Clear this part")));

  for (const attempt of attempts) {
    const result = grade(attempt);
    panel.append(el('div', { class: 'attempt' },
      el('span', { class: `attempt__score ${result.pass ? 'is-pass' : 'is-fail'}` }, `${result.score}%`),
      el('div', {},
        el('div', {}, `${attempt.sourceLabel} · ${plural(result.total, "question", "questions", "questions")}`),
        el('small', { class: 'muted' },
          `${formatDate(attempt.finishedAt)} · correct ${result.correct}, errors ${result.wrong}, skipped ${result.skipped}`)),
      el('span', { class: 'tabular muted', title: "Time spent" }, hms(attempt.durationSec)),
      el('button', {
        class: 'btn btn--ghost btn--sm',
        onclick: () => navigate(`#/results/${attempt.id}`),
      }, "Review"),
      el('button', {
        class: 'icon-btn',
        title: "Delete this attempt",
        'aria-label': "Delete attempt",
        onclick: async () => {
          const ok = await ui.confirmAction({
            title: "Delete attempt?",
            message: `${attempt.sourceLabel} from ${formatDate(attempt.finishedAt)}, result ${result.score}%. The action is irreversible.`,
          });
          if (ok) { store.deleteAttempt(attempt.id); refresh(); }
        },
      }, '✕')));
  }

  return panel;
}

/* ── Seen questions ───────────────────────────────────────────────────── */

function questionsPanel(part, refresh) {
  const stats = store.getStats();
  const rows = Object.entries(stats)
    .map(([id, stat]) => ({ q: bank.question(id), stat }))
    .filter((row) => row.q && row.q.part === part)
    .sort((a, b) => b.stat.last - a.stat.last);

  if (!rows.length) {
    return ui.emptyState("No questions have been answered in this part yet.",
      el('a', { class: 'btn', href: '#/practice', style: 'margin-top:14px' }, "Start practice"));
  }

  const seen = rows.length;
  // Coverage counts each question once, however many sessions reused it.
  const uniqueTotal = bank.uniqueQuestions(part).length;
  const uniqueSeen = bank.uniqueCovered(stats, part);
  const answered = rows.reduce((s, r) => s + r.stat.seen, 0);
  const correct = rows.reduce((s, r) => s + r.stat.correct, 0);
  // A question is "clean" only if it was actually answered correctly every
  // time; one that was skipped in an exam has been seen but never answered.
  const shaky = rows.filter((r) => r.stat.wrong > 0);
  const clean = rows.filter((r) => r.stat.wrong === 0 && r.stat.correct > 0);
  const untouched = rows.filter((r) => r.stat.wrong === 0 && r.stat.correct === 0);

  const filters = { mode: 'all' };
  const list = el('div', { class: 'reviewlist' });

  const rebuild = () => {
    clear(list);
    const visible = rows.filter((r) => {
      if (filters.mode === 'shaky') return r.stat.wrong > 0;
      if (filters.mode === 'clean') return r.stat.wrong === 0 && r.stat.correct > 0;
      if (filters.mode === 'skipped') return r.stat.wrong === 0 && r.stat.correct === 0;
      return true;
    });
    for (const { q, stat } of visible) {
      list.append(el('div', { class: 'review' },
        el('button', {
          class: 'review__row',
          onclick: () => ui.showQuestionInfo(q),
        },
          el('span', { class: `review__mark ${markTone(stat)}` }, markGlyph(stat)),
          el('span', { class: 'mono muted', style: 'flex:none;width:110px' }, bank.origin(q).split(' · ')[0] + ` Q${q.no}`),
          el('span', { class: 'review__title' }, q.text.replace(/^Q\s?\d+\.?\s*/i, '').split('\n')[0]),
          el('span', { class: 'tag' }, q.category),
          el('span', { class: 'tag mono' }, `${stat.correct}/${stat.seen}`))));
    }
  };

  const tabs = el('div', { class: 'chips' },
    ...[['all', `All (${seen})`], ['shaky', `With errors (${shaky.length})`],
        ['clean', `Always correct (${clean.length})`],
        ['skipped', `Skipped (${untouched.length})`]]
      .map(([mode, label]) => el('button', {
        class: `chip${filters.mode === mode ? ' is-on' : ''}`,
        onclick: (e) => {
          filters.mode = mode;
          [...tabs.children].forEach((c) => c.classList.toggle('is-on', c === e.currentTarget));
          rebuild();
        },
      }, label)));

  rebuild();

  return el('div', {},
    el('div', { class: 'statstrip' },
      cell(`${uniqueSeen} / ${uniqueTotal}`, "unique covered"),
      cell(`${pct(uniqueSeen, uniqueTotal)}%`, "questions covered"),
      cell(String(answered), "answers given"),
      cell(`${pct(correct, answered)}%`, "accuracy")),
    el('div', { class: 'section__head' },
      el('h2', {}, "Questions answered"),
      el('div', { style: 'display:flex;gap:10px;align-items:center' },
        tabs,
        el('button', {
          class: 'btn btn--ghost btn--sm',
          onclick: async () => {
            const ok = await ui.confirmAction({
              title: `Reset statistics ${bank.PART_SPEC[part].name}?`,
              message: `Progress on ${plural(seen, "question", "questions", "questions")} in this part will be reset. Exam attempts will be kept.`,
              confirmLabel: "Reset",
            });
            if (ok) { store.clearStats(part); refresh(); }
          },
        }, "Reset statistics"))),
    list);
}

function markTone(stat) {
  if (!stat.correct && !stat.wrong) return 'skip';
  if (!stat.wrong) return 'ok';
  return stat.correct ? 'skip' : 'no';
}

function markGlyph(stat) {
  if (!stat.correct && !stat.wrong) return '–';
  if (!stat.wrong) return '✓';
  return stat.correct ? '~' : '✕';
}

function cell(value, label) {
  return el('div', {}, el('b', {}, value), el('span', {}, label));
}
