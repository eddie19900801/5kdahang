(function () {
  'use strict';
  // Additional analytics only: does not select targets, create overlays or change legacy counters.
  var cfg = window.__NAV_JOURNEY_CONFIG__;
  if (!cfg || cfg.enabled !== true || cfg.consent !== true || window.__NAV_JOURNEY_SOURCE_STARTED__) return;
  if (!window.crypto || !crypto.randomUUID) return;
  window.__NAV_JOURNEY_SOURCE_STARTED__ = true;
  // The target origin is configuration, not a compiled constant. When the
  // navigation domain changes, publishers only update cfg.navOrigin.
  var navOrigin = cfg.navOrigin || 'https://daohang.wflhc.cn', endpoint = cfg.endpoint || 'https://6gng6d.cc/navigation_journey_collect.php';
  var id = crypto.randomUUID(), stream = crypto.randomUUID(), seq = 0, token = '', iframe = null, started = performance.now(), offerTimer;
  var visitor;
  try { visitor = localStorage.getItem('nj_visitor'); if (!visitor) { visitor = crypto.randomUUID(); localStorage.setItem('nj_visitor', visitor); } } catch (_) { visitor = crypto.randomUUID(); }
  var session;
  try { var old = JSON.parse(sessionStorage.getItem('nj_session') || 'null'); session = old && Date.now() - old.at < 1800000 ? old.id : crypto.randomUUID(); sessionStorage.setItem('nj_session', JSON.stringify({ id: session, at: Date.now() })); } catch (_) { session = crypto.randomUUID(); }
  function request(path, data) { return fetch(endpoint + '?path=' + encodeURIComponent(path), { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive: true }).then(function (r) { if (!r.ok) throw Error('analytics unavailable'); return r.json(); }); }
  function meta(name) { var el = document.querySelector('meta[name="' + name + '" i]'); return el ? (el.content || '') : ''; }
  function event(type) { if (!token) return; var e = { event_id: crypto.randomUUID(), stream_id: stream, seq: seq++, type: type, elapsed_ms: Math.round(performance.now() - started) }; void request('/events/batch', { token: token, events: [e] }).catch(function () {}); }
  var nonce = crypto.randomUUID();
  function isVisible() { return document.visibilityState === 'visible' && iframe && iframe.getBoundingClientRect().height > 0; }
  function offer() { if (token && iframe && new URL(iframe.src).origin === navOrigin) iframe.contentWindow.postMessage({ type: 'nj:offer', version: 1, nonce: nonce, token: token, journey_id: id, visible: isVisible() }, navOrigin); }
  document.addEventListener('visibilitychange', function () { if (token && iframe && new URL(iframe.src).origin === navOrigin) iframe.contentWindow.postMessage({type:'nj:visibility',nonce:nonce,visible:isVisible()},navOrigin); });
  window.addEventListener('message', function (e) { if (!iframe || e.source !== iframe.contentWindow || e.origin !== navOrigin || !e.data || e.data.nonce !== nonce) return; if (e.data.type === 'nj:attached') clearInterval(offerTimer); });
  var attempts = 0;
  function init() {
    iframe = document.getElementById('group-top-iframe');
    if (!iframe) { if (++attempts < 60) setTimeout(init, 500); return; }
    var route; try { route = new URL(iframe.src).origin === navOrigin ? 'navigation' : 'other'; } catch (_) { return; }
    var data = { journey_id: id, visitor_id: visitor, session_id: session, page_url: location.href.slice(0,4096), referrer: document.referrer.slice(0,4096), title: document.title.slice(0,1000), description: meta('description').slice(0,3000), keywords: meta('keywords').slice(0,2000), route: route, sdk_version: 'journey-0.1.0', consent: true };
    var retry = 0;
    function register() { request('/journeys/start', { data: data }).then(function (r) { token = r.token; if (route === 'navigation') { event('iframe_requested'); offer(); var tries=0;offerTimer=setInterval(function(){offer();if(++tries>=30)clearInterval(offerTimer);},1000); } }).catch(function () { if (++retry < 3) setTimeout(register, retry * 1500); }); }
    register();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  window.addEventListener('pagehide', function () { event('page_leave'); clearInterval(offerTimer); });
})();
