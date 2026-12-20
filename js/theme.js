/* Light / dark theme. Runs in <head> so the page never flashes the wrong colours.
   Saved choice wins; otherwise follow the computer's setting. */
(function () {
  var KEY = 'pyclass-theme';
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply() {
    var t = saved() || (media && media.matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', t);
    return t;
  }
  apply();
  if (media && media.addEventListener) media.addEventListener('change', function () { if (!saved()) apply(); });
  window.Theme = {
    get: function () { return document.documentElement.getAttribute('data-theme'); },
    toggle: function () {
      var t = this.get() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, t); } catch (e) {}
      apply();
      return t;
    },
  };
})();
