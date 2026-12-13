// ============================================================
//  tasks.js: everyone writes their own tasks and sees what the others finished
//  Each person only writes their own slot (makeUserState), so nobody can edit someone else's list.
// ============================================================
import { $, esc, uid } from './ui.js';
import { icon } from './icons.js';
import { taskStore } from './store.js';
import { notify, play, toast } from './notify.js';

export function createTasks(net, { roomId, nameOf, onCounts, score }) {
  const el = $('#panel-tasks');
  const me = net.self.userId;
  let mine = taskStore.get(roomId);
  const seenDone = new Map(); // userId -> Set(taskIds), to spot newly finished tasks

  el.innerHTML = `
    <div id="lb" class="lb"></div>
    <form class="task-add row gap">
      <input class="input grow" maxlength="120" placeholder="هتذاكر إيه النهارده؟ مثلاً: Lecture 3 Linear Algebra">
      <button class="btn primary" title="ضيف">${icon('plus')}</button>
    </form>
    <div class="my-tasks"></div>
    <h4 class="section-title">الشلة</h4>
    <div class="others"></div>`;
  score?.render();

  function publish() {
    taskStore.set(roomId, mine);
    net.tasks.set(mine.slice(0, 40)).catch(() => toast('التاسكات كتير قوي، امسح شوية خلصانين عشان صحابك يشوفوها', { icon: '⚠️', kind: 'red' }));
    render();
  }

  $('.task-add', el).addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('input', e.target), t = inp.value.trim();
    if (!t) return;
    mine.push({ id: uid(), t, done: false, at: Date.now() }); // at: when it was written (score.js)
    inp.value = '';
    publish();
  });

  el.addEventListener('click', e => {
    const row = e.target.closest('[data-id]'); if (!row) return;
    const task = mine.find(x => x.id === row.dataset.id); if (!task) return;
    if (e.target.closest('.del')) mine = mine.filter(x => x !== task);
    else if (e.target.closest('.chk')) { task.done = !task.done; if (task.done) { play('done'); score?.award(task); } }
    else return;
    publish();
  });

  const bar = (d, n) => `<div class="progress"><span style="width:${n ? (100 * d) / n : 0}%"></span></div>`;

  function render() {
    const d = mine.filter(x => x.done).length;
    $('.my-tasks', el).innerHTML = `
      <div class="who me"><b>تاسكاتي</b><span>${d}/${mine.length}</span></div>${bar(d, mine.length)}
      ${mine.map(x => `<div class="task ${x.done ? 'done' : ''}" data-id="${x.id}">
          <button class="chk" title="خلصت">${x.done ? icon('check') : ''}</button>
          <span class="tt">${esc(x.t)}</span>
          <button class="del" title="امسح">${icon('x')}</button></div>`).join('') || '<p class="muted">لسه مفيش تاسكات. اكتب أول واحدة فوق</p>'}`;
    const all = net.tasks.getAll();
    const others = Object.entries(all).filter(([id]) => id !== me);
    $('.others', el).innerHTML = others.map(([id, list]) => {
      list = Array.isArray(list) ? list.filter(x => x && typeof x === 'object') : [];
      const dn = list.filter(x => x.done).length;
      return `<div class="friend"><div class="who"><b>${esc(nameOf(id))}</b><span>${dn}/${list.length}</span></div>${bar(dn, list.length)}
        ${list.map(x => `<div class="task ro ${x.done ? 'done' : ''}"><span class="chk">${x.done ? icon('check') : ''}</span><span class="tt">${esc(x.t)}</span></div>`).join('')}</div>`;
    }).join('') || '<p class="muted">محدش من صحابك كتب تاسكات لسه.</p>';
    const counts = {};
    for (const [id, list] of Object.entries(all)) { const l = Array.isArray(list) ? list : []; counts[id] = { done: l.filter(x => x?.done).length, total: l.length }; }
    onCounts(counts);
  }

  // cheer: when someone finishes a task, everybody hears about it
  net.tasks.onChange((list, { userId, self }) => {
    list = Array.isArray(list) ? list.filter(x => x && typeof x === 'object') : [];
    const done = new Set((list || []).filter(x => x.done).map(x => x.id));
    const prev = seenDone.get(userId);
    if (prev && !self) {
      for (const x of list || []) if (x.done && !prev.has(x.id)) notify(`${nameOf(userId)} خلص: ${x.t} 💪`, { icon: '🎉', kind: 'green', sound: 'done' });
    }
    seenDone.set(userId, done);
    render();
  }, { replay: true });

  publish();
  return { render };
}
