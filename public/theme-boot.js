(function () {
  try {
    var saved = localStorage.getItem('smatpren-theme');
    var dark = saved ? saved === 'dark' : true;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#070d18' : '#f3f1ec');
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
