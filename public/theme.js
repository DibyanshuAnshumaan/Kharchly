// Runs before anything is drawn, so the app never flashes in the wrong colours.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    let choice = null;
    try { choice = localStorage.getItem('kharchly-theme'); } catch { /* storage is off: follow the phone */ }
    const dark = choice === 'dark' || (choice !== 'light' && system.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = dark ? '#0b0d11' : '#f8f9fa';
  };
  apply();
  system.addEventListener('change', apply);
  addEventListener('kharchly-theme', apply);
})();
