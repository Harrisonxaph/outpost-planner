// Draws Training mode: a mission list and one mission card at a time.
// The missions themselves (text and runs) are in training.ts.
import { MISSIONS, Mission, Ctx, ShowArgs } from './training';

type El = <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, unknown>, ...kids: (Node | string)[]) => HTMLElementTagNameMap[K];

export interface TrainingDeps {
  el: El;
  ctx: Ctx;
  show(args: ShowArgs): void;    // put a mission's plan on the timetable
  busy(): boolean;
  setBusy(b: boolean): void;
  keyInput: HTMLInputElement;    // the API key box in the Stage 3 panel (kept in sync)
}

// Remembered only while the page is open (no storage: see choice 34).
const done = new Set<number>();

export function setupTraining(list: HTMLElement, card: HTMLElement, d: TrainingDeps) {
  const { el } = d;
  let current = 0;

  function drawList() {
    list.replaceChildren(...MISSIONS.map((m, i) => {
      const b = el('button', { className: 'mission-btn', type: 'button' }, el('span', { className: 'mnum' }, String(i + 1)), el('span', {}, m.title));
      b.setAttribute('aria-current', String(i === current));
      if (done.has(i)) b.classList.add('done');
      b.setAttribute('aria-label', `Mission ${i + 1}: ${m.title}${done.has(i) ? ', done this visit' : ''}`);
      b.onclick = () => { current = i; drawList(); drawCard(); };
      return b;
    }));
  }

  function drawCard() {
    const m = MISSIONS[current];
    const i = current;
    let picked = -1;
    let outcome: Awaited<ReturnType<Mission['run']>> | undefined;

    const fieldset = el('fieldset', { className: 'choices' }, el('legend', {}, m.question));
    m.choices.forEach((c, k) => {
      const r = el('input', { type: 'radio', name: `tr-choice-${i}`, value: String(k) });
      r.onchange = () => { picked = k; go.disabled = false; };
      fieldset.append(el('label', { className: 'choice' }, r, el('span', {}, c)));
    });
    const go = el('button', { className: 'primary', type: 'button', textContent: 'Lock in and run it', disabled: true });
    const result = el('div', { className: 'tr-result', role: 'status' });
    result.setAttribute('aria-live', 'polite');
    const after = el('div', { className: 'tr-after' });
    after.hidden = true;

    go.onclick = async () => {
      if (d.busy()) return;
      fieldset.disabled = true;
      go.disabled = true;
      d.setBusy(true);
      result.replaceChildren(el('p', { className: 'status' }, 'Running the real solver…'));
      try {
        outcome = await m.run(d.ctx);
      } catch (e) {
        result.replaceChildren(el('p', {}, `Something went wrong: ${(e as Error).message}`));
        fieldset.disabled = false; go.disabled = false;
        return;
      } finally {
        d.setBusy(false);
      }
      go.disabled = true; // setBusy(false) re-enables every button; this one is spent
      const right = outcome.answer === picked;
      const real = outcome.answer >= 0 ? m.choices[outcome.answer] : 'none of the choices';
      result.replaceChildren(
        el('p', { className: right ? 'verdict good' : 'verdict miss' }, right ? `Your prediction was right: ${real}.` : `You predicted “${m.choices[picked]}”. The real answer: ${real}.`),
        el('ul', { className: 'tr-facts' }, ...outcome.facts.map((f) => el('li', {}, f))),
      );
      if (outcome.show) {
        const s = outcome.show;
        const b = el('button', { className: 'quiet', type: 'button', textContent: 'Show it on the timetable' });
        b.onclick = () => { d.show(s); document.querySelector('.board')?.scrollIntoView({ behavior: 'smooth' }); };
        result.append(b);
      }
      after.hidden = false;
    };

    // ---- explanation and explain-back ----
    const answer = el('textarea', { rows: 5, maxLength: 1500, placeholder: 'Explain it in your own words before you look at the key points.' });
    answer.setAttribute('aria-label', m.explainBack);
    const check = el('div', { className: 'tr-check' });
    check.hidden = true;
    const reveal = el('button', { className: 'quiet', type: 'button', textContent: 'Compare with the key points' });
    reveal.onclick = () => {
      check.hidden = false;
      reveal.hidden = true;
      done.add(i);
      drawList();
    };
    check.append(
      el('p', { className: 'note' }, 'Tick each point your answer covers.'),
      el('ul', { className: 'keypoints' }, ...m.keyPoints.map((k) => el('li', {}, el('label', {}, el('input', { type: 'checkbox' }), el('span', {}, k))))),
      el('details', {}, el('summary', {}, 'A model answer'), el('p', {}, m.modelAnswer)),
    );

    // Optional: Claude feedback with your own key.
    const key = el('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'sk-ant-…', value: d.keyInput.value });
    key.setAttribute('aria-label', 'Anthropic API key (optional)');
    key.oninput = () => { d.keyInput.value = key.value; };
    const coachOut = el('p', { className: 'coach', role: 'status' });
    const coach = el('button', { className: 'quiet', type: 'button', textContent: 'Ask Claude for feedback' });
    coach.onclick = async () => {
      const text = answer.value.trim();
      const k = (key.value || d.keyInput.value).trim();
      if (!text) { coachOut.textContent = 'Write your answer first.'; return; }
      if (!k) { coachOut.textContent = 'Paste your Anthropic API key first. It is kept only in this page’s memory.'; return; }
      coach.disabled = true;
      coachOut.textContent = 'Asking Claude…';
      try {
        const { coachFeedback } = await import('../translate/coach');
        coachOut.textContent = await coachFeedback(k, { mission: m.title, question: m.explainBack, keyPoints: m.keyPoints, answer: text });
      } catch (e) {
        coachOut.textContent = `Could not get feedback: ${(e as Error).message}`;
      } finally {
        coach.disabled = false;
      }
    };
    check.append(el('div', { className: 'coach-box' },
      el('p', { className: 'note' }, 'Optional: Claude compares your answer with the key points. Your answer is sent to Anthropic only when you press the button. Nothing is stored or used for training.'),
      el('label', { className: 'field' }, 'API key', key), coach, coachOut));

    // Copy a summary to paste into chat or docs/LEARNING.md.
    const copy = el('button', { className: 'quiet', type: 'button', textContent: 'Copy for the learning log' });
    const copied = el('span', { className: 'note', role: 'status' });
    copy.onclick = async () => {
      const real = outcome && outcome.answer >= 0 ? m.choices[outcome.answer] : '?';
      const ticks = [...check.querySelectorAll<HTMLInputElement>('.keypoints input')].map((b, k) => `${b.checked ? '[x]' : '[ ]'} ${m.keyPoints[k]}`);
      const txt = [`Mission ${i + 1}: ${m.title}`, `Predicted: ${picked >= 0 ? m.choices[picked] : '-'}. Real: ${real}.`, `Q: ${m.explainBack}`, `My answer: ${answer.value.trim() || '-'}`, ...ticks].join('\n');
      try { await navigator.clipboard.writeText(txt); copied.textContent = ' Copied.'; }
      catch { copied.textContent = ' Copy did not work here; select the answer box text instead.'; }
    };

    after.append(
      el('h4', {}, 'What happened'),
      ...m.why.map((w) => el('p', {}, w)),
      el('h4', {}, 'Explain it back'),
      el('p', { className: 'ask' }, m.explainBack),
      answer, reveal, check,
      el('div', { className: 'row' }, copy, copied),
    );

    const next = el('button', { className: 'quiet', type: 'button', textContent: i + 1 < MISSIONS.length ? 'Next mission' : 'Back to mission 1' });
    next.onclick = () => { current = (i + 1) % MISSIONS.length; drawList(); drawCard(); list.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    after.append(next);

    card.replaceChildren(
      el('p', { className: 'idea' }, m.idea),
      el('h3', {}, `${i + 1}. ${m.title}`),
      ...m.briefing.map((b) => el('p', {}, b)),
      fieldset, go, result, after,
    );
  }

  drawList();
  drawCard();
}
