// Shows uncaught errors, console errors / warnings and failed resource loads on screen,
// because the Reddit app has no dev tools. Loaded before the game's own script (tools/copy-game.sh adds it to the copy).
(function () {
  var lines = [];
  var box = null;
  function show(text) {
    lines.push(String(text).slice(0, 300));
    if (lines.length > 12) lines.shift();
    if (!box && document.body) {
      box = document.createElement('pre');
      box.id = 'probe-errors';
      document.body.appendChild(box);
    }
    if (box) box.textContent = lines.join('\n');
  }
  window.addEventListener(
    'error',
    function (e) {
      var t = e.target;
      if (t && t !== window && (t.src || t.href)) show('LOAD FAILED ' + (t.src || t.href));
      else show('ERROR ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno);
    },
    true,
  );
  window.addEventListener('unhandledrejection', function (e) {
    show('REJECTION ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
  });
  document.addEventListener('securitypolicyviolation', function (e) {
    show('CSP blocked ' + e.violatedDirective + ' ' + e.blockedURI);
  });
  ['error', 'warn'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      show(level.toUpperCase() + ' ' + Array.prototype.join.call(arguments, ' '));
      return original.apply(console, arguments);
    };
  });
  var started = Date.now();
  var timer = setInterval(function () {
    var canvas = document.querySelector('canvas');
    if (canvas && canvas.width > 0) {
      clearInterval(timer); // loaded: say nothing, the box only appears when something goes wrong
    } else if (Date.now() - started > 15000) {
      show('NO CANVAS after 15s');
      clearInterval(timer);
    }
  }, 250);
})();
