// FLORE 2027 · Suivi des erreurs (Sentry, région UE). Chargé juste avant le Loader Script Sentry, en tête de page.
// Erreurs, performances (10 % des visites en production, toutes en local) et journaux ; pas d'enregistrement de session.
// Aucune donnée personnelle : pas d'adresse IP ni de cookie (sendDefaultPii: false), et les adresses e-mail, jetons
// et codes de connexion sont masqués dans les messages, les adresses et le fil d'Ariane avant tout envoi.
(function () {
  'use strict';
  var EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  var SECRET = /((?:access|refresh)_token|token|code|apikey|api_key|key|otp|password|mot_de_passe)=([^&#\s"']+)/gi;
  function propre(s) {
    if (typeof s !== 'string') return s;
    return s.replace(EMAIL, '[e-mail]').replace(SECRET, '$1=[masqué]');
  }
  function adresse(u) { return typeof u === 'string' ? propre(u.replace(/#.*$/, '')) : u; }
  function nettoyerEvenement(ev) {
    try {
      if (ev.message) ev.message = propre(ev.message);
      if (ev.exception && ev.exception.values) ev.exception.values.forEach(function (x) { x.value = propre(x.value); });
      if (ev.request) { ev.request.url = adresse(ev.request.url); delete ev.request.cookies; if (ev.request.query_string) ev.request.query_string = propre(String(ev.request.query_string)); }
      if (ev.user) ev.user = { id: ev.user.id };
      if (ev.transaction) ev.transaction = adresse(ev.transaction);
      if (ev.spans) ev.spans.forEach(function (sp) {
        if (!sp) return;
        if (sp.description) sp.description = propre(sp.description);
        if (sp.data) ['url', 'http.url', 'url.full', 'http.query'].forEach(function (k) { if (typeof sp.data[k] === 'string') sp.data[k] = propre(sp.data[k]); });
      });
    } catch (e) { /* jamais bloquer l'envoi d'une erreur */ }
    return ev;
  }
  window.sentryOnLoad = function () {
    var local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    Sentry.init({
      environment: local ? 'local' : 'production',
      tracesSampleRate: local ? 1.0 : 0.1,
      // Les performances partent en un seul envoi par page : c'est ce mode qui passe par beforeSendTransaction,
      // donc par le masquage ci-dessus (en mode « stream », il serait ignoré).
      traceLifecycle: 'static',
      enableLogs: true,
      sendDefaultPii: false,
      ignoreErrors: ['ResizeObserver loop limit exceeded', 'ResizeObserver loop completed with undelivered notifications'],
      beforeSend: nettoyerEvenement,
      beforeSendTransaction: nettoyerEvenement,
      beforeBreadcrumb: function (b) {
        if (b.message) b.message = propre(b.message);
        if (b.data) { if (b.data.url) b.data.url = adresse(b.data.url); if (b.data.to) b.data.to = adresse(b.data.to); if (b.data.from) b.data.from = adresse(b.data.from); }
        return b;
      }
    });
  };
})();
