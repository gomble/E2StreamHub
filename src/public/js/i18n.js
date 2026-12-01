/* ─── E2StreamHub – Interface language (English / German) ─────────────────────
   The pages and scripts are written in English; the English text itself is
   the lookup key for the German translation. Loaded by the browser as
   window.I18n (plus the global tr() shorthand) and by the tests via require().

   Adding text: write it in English, wrap script strings in tr('…'), and add
   the German wording below. test/i18n.test.js fails for anything left out. */

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    api.create = factory; // tests build instances with their own storage/navigator
    module.exports = api;
  } else {
    root.I18n = api;
    root.tr = api.tr;
    api.translateDom(root.document);
    root.document.querySelectorAll('select[data-language-select]').forEach(api.bindLanguageSelect);
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const STORAGE_KEY = 'e2sh_lang';
  const LANGUAGES = { en: 'English', de: 'Deutsch' };
  // en-GB rather than en-US: 24-hour clock and day-before-month, as TV guides use.
  const LOCALES = { en: 'en-GB', de: 'de-DE' };

  const DE = {
    // ── Navigation / top bar ──
    'Menu': 'Menü',
    'Buy me a coffee': 'Spendier mir einen Kaffee',
    'App Settings': 'App-Einstellungen',
    '⚙ App Settings': '⚙ App-Einstellungen',
    'Server Log': 'Server-Log',
    '📋 Server Log': '📋 Server-Log',
    'Receiver Status': 'Receiver-Status',
    'Close menu': 'Menü schließen',
    'File Browser': 'Dateibrowser',
    'Sign out': 'Abmelden',
    'Receiver online': 'Receiver online',
    'Receiver offline': 'Receiver offline',
    'Clear': 'Leeren',
    'Close': 'Schließen',

    // ── Channel sidebar ──
    'Channels': 'Kanäle',
    '☰ Channels': '☰ Kanäle',
    'Recordings': 'Aufnahmen',
    'Toggle channel list': 'Kanalliste umschalten',
    'Loading bouquets…': 'Lade Bouquets…',
    'Select bouquet…': 'Bouquet wählen…',
    'Failed to load': 'Laden fehlgeschlagen',
    'Search channels…': 'Kanäle suchen…',
    'Search recordings…': 'Aufnahme suchen…',
    'Please select a bouquet': 'Bitte ein Bouquet wählen',
    'Loading…': 'Lädt…',
    'No channels found': 'Keine Kanäle gefunden',
    'Error: {message}': 'Fehler: {message}',
    'Searching… ({loaded} / {total} bouquets)': 'Suche… ({loaded} / {total} Bouquets)',
    'No results for "{query}"': 'Keine Ergebnisse für „{query}“',
    'Showing the first {shown} of {total} matches — keep typing to narrow it down':
      'Die ersten {shown} von {total} Treffern — weitertippen, um einzugrenzen',
    'Loading recordings…': 'Lade Aufnahmen…',
    'No recordings': 'Keine Aufnahmen',
    'Duration: {length}': 'Dauer: {length}',

    // ── Player ──
    'Select a channel': 'Kanal auswählen',
    'Programme Info': 'Programminfo',
    'No channel selected': 'Kein Kanal ausgewählt',
    'Loading EPG…': 'Lade EPG…',
    'No EPG data available': 'Keine EPG-Daten verfügbar',
    'Play': 'Wiedergabe',
    'Close PiP': 'PiP schließen',
    '🔇 Mute': '🔇 Stumm',
    '🔊 Unmute': '🔊 Ton an',
    'Volume: {percent}%': 'Lautstärke: {percent}%',
    'HLS playback error. Please retry channel.':
      'HLS-Wiedergabefehler. Bitte den Kanal erneut wählen.',
    'Stream cannot be played on this browser. Try Chrome or Firefox.':
      'Der Stream kann in diesem Browser nicht abgespielt werden. Bitte Chrome oder Firefox verwenden.',
    'Codec not supported — this channel may broadcast in HEVC/H.265. Try installing "HEVC Video Extensions" from the Microsoft Store, or use Google Chrome.':
      'Codec nicht unterstützt — dieser Kanal sendet möglicherweise in HEVC/H.265. Installiere die „HEVC-Videoerweiterungen“ aus dem Microsoft Store oder verwende Google Chrome.',
    'Stream unavailable — check that the receiver is on and reachable.':
      'Stream nicht verfügbar — bitte prüfen, ob der Receiver eingeschaltet und erreichbar ist.',
    'The receiver is not delivering this channel. It may be busy with another channel (another viewer, a recording or live TV), or the channel is not available.':
      'Der Receiver liefert diesen Kanal nicht. Möglicherweise ist er mit einem anderen Kanal belegt (anderer Zuschauer, Aufnahme oder Live-TV), oder der Kanal ist nicht verfügbar.',
    'The receiver cannot be reached. Check that it is switched on.':
      'Der Receiver ist nicht erreichbar. Bitte prüfen, ob er eingeschaltet ist.',
    'Recordings require MSE support (Chrome/Firefox/Edge).':
      'Aufnahmen benötigen MSE-Unterstützung (Chrome/Firefox/Edge).',

    // ── EPG guide ──
    'Load EPG': 'EPG laden',
    'Visible time range': 'Sichtbarer Zeitbereich',
    '2 h': '2 Std.',
    '3 h': '3 Std.',
    '6 h': '6 Std.',
    '12 h': '12 Std.',
    '24 h': '24 Std.',
    'Now': 'Jetzt',
    'Select a bouquet and load EPG': 'Bouquet wählen und EPG laden',
    'Loading channels…': 'Lade Kanäle…',
    'No channels in bouquet': 'Keine Kanäle im Bouquet',
    'Loading EPG ({done} / {total})…': 'Lade EPG ({done} / {total})…',
    '▶ Tune to channel': '▶ Kanal einschalten',

    // ── Bouquet editor ──
    '+ New': '+ Neu',
    '✏️ Edit Bouquet': '✏️ Bouquet bearbeiten',
    '🔍 Add Channels': '🔍 Kanäle hinzufügen',
    'Add Channels': 'Kanäle hinzufügen',
    'All bouquets…': 'Alle Bouquets…',
    'Select a bouquet above or type to search': 'Oben ein Bouquet wählen oder Suchbegriff eingeben',
    'Bouquet name…': 'Bouquet-Name…',
    'Bouquet Name': 'Bouquet-Name',
    'Load a bouquet to start editing': 'Bouquet laden, um es zu bearbeiten',
    'Add marker': 'Marker hinzufügen',
    'e.g. HD channels': 'z.B. HD Sender',
    'Cancel': 'Abbrechen',
    'Add': 'Hinzufügen',
    'Create new bouquet': 'Neues Bouquet erstellen',
    'Create': 'Erstellen',
    'Uploading picon…': 'Picon wird hochgeladen…',
    'Picon saved ✓  ({directory})': 'Picon gespeichert ✓  ({directory})',
    'Picon error: {message}': 'Picon-Fehler: {message}',
    'Discard unsaved changes?': 'Ungespeicherte Änderungen verwerfen?',
    ' ⚠ no file access': ' ⚠ kein Dateizugriff',
    '{count} channels{hint}': '{count} Kanäle{hint}',
    'Saving…': 'Wird gespeichert…',
    'Saved ✓': 'Gespeichert ✓',
    'Creating bouquet…': 'Erstelle Bouquet…',
    '"{name}" created ✓': '„{name}“ erstellt ✓',
    'Select a bouquet or search': 'Bouquet wählen oder suchen',
    'Searching…': 'Suche…',
    'No results': 'Keine Ergebnisse',

    // ── Receiver panel ──
    'Receiver Settings': 'Receiver-Einstellungen',
    'Model': 'Modell',
    'Network': 'Netzwerk',
    'Current channel': 'Aktueller Kanal',
    'Not reachable': 'Nicht erreichbar',
    'Toggle Standby': 'Standby umschalten',
    'Reboot receiver': 'Receiver Neustart',
    'Restart Enigma2 GUI': 'Enigma2-GUI neu starten',
    'Reboot': 'Neustart',
    'GUI Restart': 'GUI Neustart',
    'Really run "{action}"?': '„{action}“ wirklich ausführen?',
    '{action} sent': '{action} gesendet',
    'Mute': 'Stumm',
    'Volume': 'Lautstärke',
    'Enable': 'Aktivieren',
    'Disable': 'Deaktivieren',
    'Active: {minutes} min → {action}': 'Aktiv: {minutes} min → {action}',
    'Sleep Timer disabled': 'Sleep Timer deaktiviert',
    'Remote control': 'Fernbedienung',
    'Send message': 'Nachricht senden',
    'Message to the receiver…': 'Nachricht an den Receiver…',
    'Yes/No': 'Ja/Nein',
    'Message': 'Nachricht',
    'Warning': 'Warnung',
    'Send': 'Senden',
    'Message sent': 'Nachricht gesendet',
    'Refresh': 'Aktualisieren',
    'Delete expired': 'Abgelaufene löschen',
    'Expired timers deleted': 'Abgelaufene Timer gelöscht',
    'Loading timers…': 'Lade Timer…',
    'No timers': 'Keine Timer vorhanden',
    'Scheduled': 'Geplant',
    'Running': 'Läuft',
    'Done': 'Fertig',
    'Disabled': 'Deaktiviert',
    'Delete': 'Löschen',
    'Timer toggled': 'Timer umgeschaltet',
    'Delete timer "{name}"?': 'Timer „{name}“ löschen?',
    'Timer deleted': 'Timer gelöscht',
    'Enigma2 Settings': 'Enigma2 Einstellungen',
    'Loading settings…': 'Lade Einstellungen…',
    'No settings available': 'Keine Einstellungen verfügbar',
    'Search settings…': 'Einstellung suchen…',
    'Change picon': 'Picon ändern',
    'Remove': 'Entfernen',
    'SSH not configured: ENIGMA2_USER missing': 'SSH nicht konfiguriert: ENIGMA2_USER fehlt',
    '… and {count} more (use the search filter)': '… und {count} weitere (Suchfilter nutzen)',

    // ── App settings ──
    'Language': 'Sprache',
    'Interface language': 'Sprache der Oberfläche',
    'Change login': 'Zugangsdaten ändern',
    'Current password': 'Aktuelles Passwort',
    'New username': 'Neuer Benutzername',
    'New password': 'Neues Passwort',
    'Confirm password': 'Passwort bestätigen',
    'Change password': 'Passwort ändern',
    '(leave unchanged)': '(unverändert lassen)',
    '(unchanged)': '(unverändert)',
    'min. 4 characters': 'mind. 4 Zeichen',
    'Two-factor authentication (TOTP)': 'Zwei-Faktor-Authentifizierung (TOTP)',
    'Scan the QR code with your authenticator app or enter the secret manually:':
      'Scanne den QR-Code mit deiner Authenticator-App oder gib den Secret manuell ein:',
    'Verification code': 'Bestätigungscode',
    '6-digit code': '6-stelliger Code',
    'Enable 2FA': '2FA aktivieren',
    'Password to confirm': 'Passwort zur Bestätigung',
    'Disable 2FA': '2FA deaktivieren',
    '2FA active': '2FA aktiv',
    '2FA inactive': '2FA inaktiv',
    'Set up 2FA': '2FA einrichten',
    'Please enter the 6-digit code': 'Bitte 6-stelligen Code eingeben',
    '2FA enabled successfully!': '2FA erfolgreich aktiviert!',
    'Invalid code': 'Ungültiger Code',
    'Enter password': 'Passwort eingeben',
    '2FA disabled': '2FA deaktiviert',
    'Wrong password': 'Passwort falsch',
    'Enter current password': 'Aktuelles Passwort eingeben',
    'Enter new password': 'Neues Passwort eingeben',
    'Passwords do not match': 'Passwörter stimmen nicht überein',
    'At least 4 characters': 'Mind. 4 Zeichen',
    'Saved!': 'Gespeichert!',
    'Error': 'Fehler',
    'Failed to load: {message}': 'Fehler beim Laden: {message}',
    'Settings saved!': 'Einstellungen gespeichert!',
    'Receiver connection': 'Receiver Verbindung',
    'Username': 'Benutzername',
    'Password': 'Passwort',
    'Enable HTTP Basic Auth for the stream port': 'HTTP Basic Auth für Stream-Port aktivieren',
    'FFmpeg Settings': 'FFmpeg Einstellungen',
    'Video transcode': 'Video-Transcode',
    'Enable video re-encoding': 'Video re-encoding aktivieren',
    'Analyze duration (seconds)': 'Analysedauer (Sekunden)',
    'Transcode Preset': 'Transcode-Preset',
    'HLS Settings': 'HLS Einstellungen',
    'Segment duration (sec.)': 'Segment-Dauer (Sek.)',
    'List Size': 'Listengröße',
    'Picture-in-Picture': 'Bild-in-Bild',
    'Enable PiP automatically when an overlay is opened':
      'PiP automatisch aktivieren wenn Overlay geöffnet wird',
    'Save settings': 'Einstellungen speichern',

    // Messages the server sends back (see `code` in the API error answers)
    'Current password is wrong': 'Aktuelles Passwort falsch',
    'New password too short (min. 4 characters)': 'Neues Passwort zu kurz (min. 4 Zeichen)',
    'No 2FA setup in progress': 'Kein 2FA-Setup aktiv',
    'Invalid code — please try again': 'Ungültiger Code — bitte erneut versuchen',

    // ── SSH terminal ──
    'Reconnect': 'Neu verbinden',
    'Split with File Browser': 'Split mit File Browser',
    'Enigma2 Commands': 'Enigma2-Befehle',
    'Disk space': 'Speicherplatz',
    'Processes': 'Prozesse',
    'Top processes': 'Top Prozesse',
    'Enigma2 Restart': 'Enigma2 Neustart',
    'Network Info': 'Netzwerk Info',
    'Open Ports': 'Offene Ports',
    'Packages': 'Pakete',
    'Update package list': 'Paketliste aktualisieren',
    'Show updates': 'Updates anzeigen',
    'Check for updates': 'Updates prüfen',
    'Installed packages': 'Installierte Pakete',
    'Count packages': 'Pakete zählen',
    'Clear EPG cache': 'EPG Cache löschen',
    'Clear temp files': 'Temp löschen',
    'Clean temp files': 'Temp bereinigen',
    'Connected to receiver.': 'Mit dem Receiver verbunden.',
    'Disconnected. Click "Reconnect" or reopen terminal.':
      'Getrennt. „Neu verbinden“ klicken oder das Terminal erneut öffnen.',
    'Reconnecting…': 'Verbinde neu…',
    'Failed.': 'Fehlgeschlagen.',

    // ── File browser ──
    'New folder': 'Neuer Ordner',
    'New file': 'Neue Datei',
    'Delete selection': 'Auswahl löschen',
    'Split with Terminal': 'Split mit Terminal',
    'Enter path…': 'Pfad eingeben…',
    '+ Folder': '+ Ordner',
    '+ File': '+ Datei',
    'Size': 'Größe',
    'Date': 'Datum',
    'Permissions': 'Rechte',
    'Loading files…': 'Lade Dateien…',
    'Open': 'Öffnen',
    'Edit': 'Bearbeiten',
    'Rename': 'Umbenennen',
    'Copy': 'Kopieren',
    'Move': 'Verschieben',
    'Save': 'Speichern',
    'New name:': 'Neuer Name:',
    'Destination path:': 'Ziel-Pfad:',
    'Move to:': 'Verschieben nach:',
    'Really delete "{name}"?': '„{name}“ wirklich löschen?',
    'New folder:': 'Neuer Ordner:',
    'New file:': 'Neue Datei:',
    'New file: {name}': 'Neue Datei: {name}',
    'Delete {count} item(s)?': '{count} Element(e) löschen?',

    // ── Donation dialog ──
    'This project costs time & money': 'Dieses Projekt kostet Zeit & Geld',
    'E2StreamHub is developed and maintained in my spare time. Every feature, every bug fix and every update takes real work.':
      'E2StreamHub wird in meiner Freizeit entwickelt und gepflegt. Jedes Feature, jeder Bugfix und jedes Update steckt echte Arbeit dahinter.',
    'If you like the app and want to support its development, I would be very happy about a coffee. ☕':
      'Wenn dir die App gefällt und du die Weiterentwicklung unterstützen möchtest, freue ich mich sehr über einen Kaffee. ☕',
    '☕ Buy me a coffee': '☕ Einen Kaffee spenden',
    'Maybe later': 'Vielleicht später',

    // ── Login page ──
    'Invalid credentials': 'Ungültige Zugangsdaten',
    '2FA Code': '2FA-Code',
    'Remember me (30 days)': 'Angemeldet bleiben (30 Tage)',
    'Sign in': 'Anmelden',
    'Signing in…': 'Melde an…',
    'Server unreachable': 'Server nicht erreichbar',
    'Too many failed logins — try again later': 'Zu viele Fehlversuche — bitte später erneut versuchen',
    'Invalid 2FA code': 'Ungültiger 2FA-Code',

    // ── Setup page ──
    'First-time setup': 'Ersteinrichtung',
    'IP address / hostname': 'IP-Adresse / Hostname',
    'Web port': 'Web-Port',
    'Stream port': 'Stream-Port',
    'User': 'Benutzer',
    'SSH port': 'SSH-Port',
    '(for picon upload / bouquet editor)': '(für Picon-Upload / Bouquet-Editor)',
    'Test connection': 'Verbindung testen',
    'Web login': 'Web-Login',
    'Show advanced settings ▾': 'Erweiterte Einstellungen anzeigen ▾',
    'Hide advanced settings ▴': 'Erweiterte Einstellungen ausblenden ▴',
    'Force video transcode': 'Video-Transcode erzwingen',
    'No (default)': 'Nein (Standard)',
    'Yes': 'Ja',
    'Save & start': 'Speichern & Starten',
    'Testing…': 'Teste…',
    'Connecting to receiver…': 'Verbinde mit Receiver…',
    'Connection successful!': 'Verbindung erfolgreich!',
    '  Model: {model}': '  Modell: {model}',
    'Connection failed: {message}': 'Verbindung fehlgeschlagen: {message}',
    'Unknown error': 'Unbekannter Fehler',
    'Saving configuration…': 'Speichere…',
    'Configuration saved! Redirecting…': 'Konfiguration gespeichert! Weiterleitung…',
    'Failed to save': 'Fehler beim Speichern',
    'Server error: {message}': 'Server-Fehler: {message}',
  };

  const DICTIONARIES = { en: {}, de: DE };

  function storedLanguage() {
    try {
      return root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
    } catch {
      return null; // storage blocked (private mode, embedded view)
    }
  }

  /**
   * The language to show: the saved choice, otherwise German for a browser
   * set to German and English for everyone else.
   *
   * @returns {'en' | 'de'}
   */
  function getLanguage() {
    const stored = storedLanguage();
    if (stored && LANGUAGES[stored]) return stored;
    const browserLanguage = String((root.navigator && root.navigator.language) || '');
    return browserLanguage.toLowerCase().startsWith('de') ? 'de' : 'en';
  }

  /**
   * Saves the language choice. The caller reloads the page to apply it.
   *
   * @param {string} language 'en' or 'de'
   * @throws {RangeError} for any other value.
   */
  function setLanguage(language) {
    if (!LANGUAGES[language]) throw new RangeError(`Unsupported language: ${language}`);
    root.localStorage.setItem(STORAGE_KEY, language);
  }

  /** @returns {string} BCP 47 locale for date and time formatting. */
  function getLocale() {
    return LOCALES[getLanguage()];
  }

  /**
   * Translates an English text into the given language. Unknown texts are
   * returned unchanged, so a missing entry shows English instead of nothing.
   *
   * @param {string} text English source text.
   * @param {string} language
   * @returns {string}
   */
  function translate(text, language) {
    const dictionary = DICTIONARIES[language] || {};
    return Object.prototype.hasOwnProperty.call(dictionary, text) ? dictionary[text] : text;
  }

  /**
   * Translates into the current language and fills in {placeholders}.
   *
   * @param {string} text English source text, e.g. 'Error: {message}'.
   * @param {Record<string, string | number>} [params]
   * @returns {string}
   */
  function tr(text, params) {
    const translated = translate(text, getLanguage());
    if (!params) return translated;
    return translated.replace(/\{(\w+)\}/g, (placeholder, name) =>
      (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder));
  }

  const TRANSLATED_ATTRIBUTES = ['placeholder', 'title', 'aria-label'];

  // Keeps the surrounding whitespace of a text node, which carries layout.
  function translatePreservingSpace(value, language) {
    const core = value.replace(/\s+/g, ' ').trim();
    if (!core) return value;
    const translated = translate(core, language);
    if (translated === core) return value;
    return value.match(/^\s*/)[0] + translated + value.match(/\s*$/)[0];
  }

  /**
   * Translates the static text of a page in place: text nodes plus the
   * placeholder, title and aria-label attributes. Runs once at load, before
   * any channel or programme names (which must never be translated) exist.
   *
   * @param {Document} doc
   */
  function translateDom(doc) {
    if (!doc || !doc.documentElement) return;
    const language = getLanguage();
    doc.documentElement.lang = language;
    if (language === 'en') return;

    doc.title = translate(doc.title, language);
    const walker = doc.createTreeWalker(doc.documentElement, 4 /* NodeFilter.SHOW_TEXT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parentTag = node.parentNode && node.parentNode.nodeName;
      if (parentTag === 'SCRIPT' || parentTag === 'STYLE') continue;
      const translated = translatePreservingSpace(node.nodeValue, language);
      if (translated !== node.nodeValue) node.nodeValue = translated;
    }
    for (const attribute of TRANSLATED_ATTRIBUTES) {
      doc.querySelectorAll(`[${attribute}]`).forEach(element => {
        const value = element.getAttribute(attribute);
        const translated = translate(value.trim(), language);
        if (translated !== value) element.setAttribute(attribute, translated);
      });
    }
  }

  /**
   * Turns a <select> into the language switch: lists the languages, shows the
   * current one and reloads the page on change so all text is rebuilt.
   *
   * @param {HTMLSelectElement} select
   */
  function bindLanguageSelect(select) {
    const doc = select.ownerDocument;
    for (const [code, label] of Object.entries(LANGUAGES)) {
      const option = doc.createElement('option');
      option.value = code;
      option.textContent = label;
      select.appendChild(option);
    }
    select.value = getLanguage();
    select.addEventListener('change', () => {
      setLanguage(select.value);
      root.location.reload();
    });
  }

  return {
    LANGUAGES, DICTIONARIES, getLanguage, setLanguage, getLocale, translate, tr, translateDom,
    translatePreservingSpace, bindLanguageSelect,
  };
});
