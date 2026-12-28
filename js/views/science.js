// The science page: plain answers, how sure we are, and links to the studies.
import { TOPICS, REFS, GRADES, CHOICES, refLink } from '../science.js';
import { esc, icon } from '../ctx.js';

const badge = g => `<span class="grade g-${g}">${GRADES[g].short}</span>`;

export function viewScience() {
  const groups = [...new Set(TOPICS.map(t => t.group))];
  return `<header class="top page"><button class="icon-btn" data-act="page-back" aria-label="Back">${icon('back', 20)}</button><div><p class="eyebrow">What works, and how sure we are</p><h1>The science</h1></div></header>
    <section class="card">
      <h3>In short</h3>
      <ul class="points">
        <li>10–20 hard sets a week for muscles you want to grow, 2–4 sets per exercise.</li>
        <li>Full reps with a good stretch. Long partials are equal, short partials probably a bit worse.</li>
        <li>Stop 1–2 reps short of failure.</li>
        <li>Rest 1½–2 minutes for small exercises, 2½–3 for big lifts.</li>
        <li>Recovery decides when you train a muscle again. Your strength trend decides its sets.</li>
      </ul>
    </section>
    ${groups.map(g => `<h2 class="group-h">${esc(g)}</h2><section class="card flush">${TOPICS.filter(t => t.group === g).map(t => `<details class="topic" id="t-${t.id}"><summary><span>${esc(t.q)}</span>${badge(t.grade)}${icon('chevron', 14)}</summary>
      <div class="topic-body"><p class="answer">${esc(t.a)}</p>${t.more ? `<p>${esc(t.more)}</p>` : ''}
        <p class="app-does"><b>In the app:</b> ${esc(t.app)}</p>
        <ul class="refs">${t.refs.map(k => `<li><a href="${refLink(k)}" target="_blank" rel="noopener">${esc(REFS[k][0])}</a>, ${esc(REFS[k][1])}. ${esc(REFS[k][3])}</li>`).join('')}</ul></div></details>`).join('')}</section>`).join('')}
    <h2 class="group-h">What no study tells us</h2>
    <section class="card"><p class="hint tight">These are this app’s own choices. They are reasonable, but not proven:</p><ul class="points">${CHOICES.map(c => `<li>${esc(c)}</li>`).join('')}</ul></section>
    <p class="hint">Strong: several good reviews agree. Moderate: one review or several trials. Weak: few or mixed studies. Our rule: no study gives the number. Two papers that claimed 5–10 weekly sets is the limit were retracted, so they aren’t used here.</p>`;
}
