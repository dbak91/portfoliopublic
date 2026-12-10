(() => {
  const buttons = [...document.querySelectorAll('[data-theme]')];
  let current = 'default';
  try { if (DbakPrivacy.getItem('dbak91-myspace-theme') === 'gta') current = 'gta'; } catch {}
  function apply(theme) {
    current = theme;
    document.body.classList.toggle('gta', theme === 'gta');
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === theme)));
    try { DbakPrivacy.setItem('dbak91-myspace-theme', theme); } catch {}
  }
  buttons.forEach(button => button.addEventListener('click', () => apply(button.dataset.theme)));
  apply(current);
})();
