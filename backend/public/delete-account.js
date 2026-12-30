const $ = (s) => document.querySelector(s);
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('.error'), button = $('#form button');
  err.textContent = '';
  const email = $('#email').value.trim(), password = $('#password').value;
  if (!email || !password) return (err.textContent = 'Enter your email and password.');
  if (!$('#sure').checked) return (err.textContent = 'Please tick the box to confirm.');
  button.disabled = true;
  try {
    const r = await fetch('/api/v1/auth/delete-account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Something went wrong. Please try again.');
    // Signed in on this browser: that login no longer exists.
    for (const k of ['fl_access', 'fl_refresh', 'fl_user']) localStorage.removeItem(k);
    $('#form').hidden = true; $('#done').hidden = false;
  } catch (er) {
    err.textContent = er instanceof TypeError ? 'Cannot reach the server. Check your internet connection.' : er.message;
    button.disabled = false;
  }
});
