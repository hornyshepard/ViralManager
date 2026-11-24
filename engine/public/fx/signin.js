// The sign-in page (stage S2; round 16 start.js, signin and code steps). The page works without this file (plain forms);
// this adds the six-box behaviour (type, move on, Backspace back, paste fills all, the sixth digit sends) and the
// "Send a new code" countdown (30 s; the server keeps the same rule).
(() => {
  const form = document.querySelector('[data-si="code"]');
  if (form) {
    const boxes = [...form.querySelectorAll('.si-code input')];
    const btn = form.querySelector('button.primary');
    const val = () => boxes.map(b => b.value).join('');
    let sent = false;
    const check = () => {
      btn.disabled = val().length !== 6;
      if (!sent && val().length === 6) { sent = true; btn.textContent = 'Signing in…'; form.requestSubmit ? form.requestSubmit() : form.submit(); }
    };
    const fill = (digits, from) => {
      digits.split('').forEach((d, j) => { if (boxes[from + j]) boxes[from + j].value = d; });
      boxes[Math.min(5, from + digits.length)].focus();
      check();
    };
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        const d = b.value.replace(/\D/g, '');
        form.querySelector('.si-code').classList.remove('bad');
        if (d.length > 1) { b.value = ''; fill(d.slice(0, 6 - i), i); return; }
        b.value = d;
        if (d && i < 5) boxes[i + 1].focus();
        check();
      });
      b.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && !b.value && i) { boxes[i - 1].value = ''; boxes[i - 1].focus(); check(); e.preventDefault(); }
        if (e.key === 'ArrowLeft' && i) boxes[i - 1].focus();
        if (e.key === 'ArrowRight' && i < 5) boxes[i + 1].focus();
      });
      b.addEventListener('paste', e => {
        const d = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        if (!d) return;
        e.preventDefault();
        boxes.forEach(x => (x.value = ''));
        fill(d, 0);
      });
    });
    if (document.querySelector('.si-card .flash.bad')) form.querySelector('.si-code').classList.add('bad');
    check();
  }

  // The email field's example types itself, letter by letter, and changes, while the field is empty (17 Nov 2026).
  // Only the placeholder moves: what someone types is never touched. Still with reduced motion.
  const field = document.querySelector('[data-si="signin"] input[type=email]');
  if (field && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const EXAMPLES = ['name@company.com', 'you@yourbrand.com', 'hello@studio.co'];
    let n = 0, at = EXAMPLES[0].length, back = false;
    const tick = () => {
      const word = EXAMPLES[n];
      let wait = back ? 35 : 75;
      if (field.value) wait = 600;                      // someone is typing: hold, untouched
      else if (!back && at === word.length) { back = true; wait = 2200; }
      else if (back && at === 0) { back = false; n = (n + 1) % EXAMPLES.length; wait = 400; }
      else { at += back ? -1 : 1; field.placeholder = word.slice(0, at) || ' '; }
      setTimeout(tick, wait);
    };
    setTimeout(tick, 2200);
  }

  // "Send a new code" waits 30 s after the last one
  const re = document.querySelector('.si-resend button[data-wait]');
  if (re) {
    const hint = re.parentElement.querySelector('.si-hint');
    const until = Date.now() + Number(re.dataset.wait || 0) * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      re.disabled = left > 0;
      hint.textContent = left ? `in 0:${String(left).padStart(2, '0')}` : '';
      if (left) setTimeout(tick, 500);
    };
    tick();
  }
})();
