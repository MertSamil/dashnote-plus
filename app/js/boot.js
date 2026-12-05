/* Runs first: applies saved theme/skin/lang before paint so there is no flash. */
(function () {
  try {
    var theme = localStorage.getItem('dn.theme') || 'system';
    var dark = theme === 'dark' || (theme === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var skin = localStorage.getItem('dn.skin');
    if (skin) document.documentElement.setAttribute('data-skin', skin);
    var lang = localStorage.getItem('dn.lang');
    if (lang) document.documentElement.lang = lang;
    document.documentElement.setAttribute('data-motion', localStorage.getItem('dn.motion') === 'off' ? 'off' : 'on');
  } catch (e) { /* storage may be blocked; defaults apply */ }
})();
