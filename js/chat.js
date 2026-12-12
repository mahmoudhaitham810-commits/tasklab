// ============================================================
//  chat.js: small chat + emoji that float above your head
// ============================================================
import { $, esc } from './ui.js';
import { icon } from './icons.js';
import { play } from './notify.js';

export function createChat(net, { nameOf, onBubble, onEmoji, isOpen }) {
  const el = $('#panel-chat');
  const me = net.self.userId;
  let unread = 0;

  el.innerHTML = `
    <div class="chat-log"></div>
    <form class="chat-form row gap">
      <input class="input grow" maxlength="200" placeholder="اكتب رسالة...">
      <button class="btn primary" title="ابعت">${icon('send')}</button>
    </form>`;

  const log = $('.chat-log', el);
  function add(userId, text) {
    const div = document.createElement('div');
    div.className = 'msg' + (userId === me ? ' mine' : '');
    div.innerHTML = `<b>${esc(nameOf(userId))}</b><span>${esc(text)}</span>`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 100) log.firstChild.remove();
    if (userId !== me && !isOpen()) { unread++; badge(); }
  }
  function badge() {
    const b = $('[data-panel=chat] .badge');
    b.textContent = unread || ''; b.hidden = !unread;
  }

  $('.chat-form', el).addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('input', e.target), text = inp.value.trim().slice(0, 200);
    if (!text) return;
    inp.value = '';
    net.chat.send({ text }).catch(() => {});
    add(me, text); onBubble(me, text);
  });

  net.chat.onMessage((data, { userId }) => {
    if (typeof data?.text === 'string') { add(userId, data.text.slice(0, 200)); onBubble(userId, data.text.slice(0, 200)); play('pop'); }
    if (typeof data?.emoji === 'string') onEmoji(userId, [...data.emoji].slice(0, 2).join(''));
  });

  return {
    sendEmoji(e) { net.chat.send({ emoji: e }).catch(() => {}); onEmoji(me, e); },
    opened() { unread = 0; badge(); },
  };
}
