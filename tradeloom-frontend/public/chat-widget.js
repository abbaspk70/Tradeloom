/*
 * Tradeloom's chat widget for a shop's own website (docs/design/chatbot.md § 5).
 *
 *   <script src="https://<tradeloom>/chat-widget.js" data-key="tl_chat_…" async></script>
 *
 * Plain script, no build step and no dependencies; everything lives in a shadow root so
 * the shop's styles and ours never meet. It talks only to <script origin>/api/chat/widget/*
 * (data-api overrides that, for tests). The visitor's conversation (its id, the messages
 * shown, whether the window is open, the contact form's state) is kept in sessionStorage
 * per key, so it follows the visitor from page to page of the shop's site; it ends with
 * the browser tab, nothing else is stored.
 *
 * The shop's Look settings also choose the pages it stays off (hiddenPaths: a path, or a
 * path ending in * for everything under it), a greeting bubble beside the closed button
 * after teaserDelay seconds (once per tab, only before the visitor has written), and the
 * visitor can give each answer a thumbs up or down (POST feedback; pressed again, taken back).
 *
 * A cookie banner or a dialog comes first: while one is visible over the chat's corner the
 * whole widget steps aside (hidden), so it never covers Accept or Reject; the greeting
 * bubble also waits while Shopify's Customer Privacy API says the visitor has not chosen
 * yet. Checked twice a second and on Shopify's visitorConsentCollected event.
 *
 * The page's own links and buttons can open the chat: any element with data-chat-open
 * (<a href="#" data-chat-open>Chatta med oss</a>) opens the window instead of following
 * its link.
 *
 * data-preview: the dashboard's Look tab (Chat → Look) shows the widget in a sandboxed
 * frame. It then asks nothing of the API: the look comes from the parent window by
 * postMessage ({ type: "chat-widget-preview", config }), every message is answered
 * with an example, and nothing is stored or sent.
 *
 * Its names on the shop's page carry no brand (docs/design/dashboard-redesign.md → Gaps found
 * in review 1): the host element <chat-widget id="chat-widget">, the sessionStorage keys
 * "chat-widget:<key>…" and the guard window.__chatWidget. Until 2026-12-31 they were
 * tradeloom-chat / __tradeloomChat: the old guard is still honoured and set (an older copy of
 * this script on the same page must not start a second chat), and a conversation stored under
 * the old key is carried over once.
 */
(function () {
  "use strict";

  var script =
    document.currentScript ||
    document.querySelector('script[src*="chat-widget.js"][data-key]');
  if (!script || window.__chatWidget || window.__tradeloomChat) return;
  window.__chatWidget = true;
  window.__tradeloomChat = true;

  var key = script.getAttribute("data-key") || "";
  var preview = script.hasAttribute("data-preview");
  var api = (
    script.getAttribute("data-api") || new URL(script.src).origin + "/api"
  ).replace(/\/$/, "");
  var storageKey = "chat-widget:" + key;
  var logKey = storageKey + ":log";
  carryOverStorage("tradeloom-chat:" + key, storageKey);
  // The button's icons (Chat → Look, CHAT_LAUNCHER_ICONS in @tradeloom/contracts): one path
  // each in a 24 × 24 box, holes by the even-odd rule; the robot when the config names none.
  // The dashboard's Look tab keeps the same paths (chat-launcher-icons.ts, a test compares).
  var LAUNCHER_ICONS = {
    robot:
      "M10.5 2.4A1.5 1.5 0 1 0 13.5 2.4A1.5 1.5 0 1 0 10.5 2.4ZM11.25 3.9H12.75V6.5H11.25ZM7.5 6.5H16.5A5 5 0 0 1 21.5 11.5V16A5 5 0 0 1 16.5 21H7.5A5 5 0 0 1 2.5 16V11.5A5 5 0 0 1 7.5 6.5ZM9.25 10H14.75A3.75 3.75 0 0 1 18.5 13.75V13.75A3.75 3.75 0 0 1 14.75 17.5H9.25A3.75 3.75 0 0 1 5.5 13.75V13.75A3.75 3.75 0 0 1 9.25 10ZM9.4 12H9.4A1.1 1.1 0 0 1 10.5 13.1V14.4A1.1 1.1 0 0 1 9.4 15.5H9.4A1.1 1.1 0 0 1 8.3 14.4V13.1A1.1 1.1 0 0 1 9.4 12ZM14.6 12H14.6A1.1 1.1 0 0 1 15.7 13.1V14.4A1.1 1.1 0 0 1 14.6 15.5H14.6A1.1 1.1 0 0 1 13.5 14.4V13.1A1.1 1.1 0 0 1 14.6 12Z",
    bot_bubble:
      "M10.5 1.9A1.5 1.5 0 1 0 13.5 1.9A1.5 1.5 0 1 0 10.5 1.9ZM11.25 3.4H12.75V5.2H11.25ZM6.5 5.2H17.5A4.5 4.5 0 0 1 22 9.7V15.2A4.5 4.5 0 0 1 17.5 19.7H9.5L5 23.2V19.4A4.5 4.5 0 0 1 2 15.2V9.7A4.5 4.5 0 0 1 6.5 5.2ZM8.8 10H8.8A1.2 1.2 0 0 1 10 11.2V13A1.2 1.2 0 0 1 8.8 14.2H8.8A1.2 1.2 0 0 1 7.6 13V11.2A1.2 1.2 0 0 1 8.8 10ZM15.2 10H15.2A1.2 1.2 0 0 1 16.4 11.2V13A1.2 1.2 0 0 1 15.2 14.2H15.2A1.2 1.2 0 0 1 14 13V11.2A1.2 1.2 0 0 1 15.2 10Z",
    robot_head:
      "M10.4 2.6A1.6 1.6 0 1 0 13.6 2.6A1.6 1.6 0 1 0 10.4 2.6ZM11.2 4.2H12.8V6.5H11.2ZM7.5 6.5H16.5A4.5 4.5 0 0 1 21 11V16A4.5 4.5 0 0 1 16.5 20.5H7.5A4.5 4.5 0 0 1 3 16V11A4.5 4.5 0 0 1 7.5 6.5ZM6.7 12.6A1.9 1.9 0 1 0 10.5 12.6A1.9 1.9 0 1 0 6.7 12.6ZM13.5 12.6A1.9 1.9 0 1 0 17.3 12.6A1.9 1.9 0 1 0 13.5 12.6ZM9.85 16.2H14.15A0.85 0.85 0 0 1 15 17.05V17.05A0.85 0.85 0 0 1 14.15 17.9H9.85A0.85 0.85 0 0 1 9 17.05V17.05A0.85 0.85 0 0 1 9.85 16.2ZM1.5 11H1.5A0.9 0.9 0 0 1 2.4 11.9V14.7A0.9 0.9 0 0 1 1.5 15.6H1.5A0.9 0.9 0 0 1 0.6 14.7V11.9A0.9 0.9 0 0 1 1.5 11ZM22.5 11H22.5A0.9 0.9 0 0 1 23.4 11.9V14.7A0.9 0.9 0 0 1 22.5 15.6H22.5A0.9 0.9 0 0 1 21.6 14.7V11.9A0.9 0.9 0 0 1 22.5 11Z",
    sparkle:
      "M6 3H18A4 4 0 0 1 22 7V15A4 4 0 0 1 18 19H9L4 23V19.1A4 4 0 0 1 2 15V7A4 4 0 0 1 6 3ZM12 5.6C12.5 8.6 13.4 9.5 16.4 10C13.4 10.5 12.5 11.4 12 14.4C11.5 11.4 10.6 10.5 7.6 10C10.6 9.5 11.5 8.6 12 5.6ZM17 12.6C17.2 13.8 17.6 14.2 18.8 14.4C17.6 14.6 17.2 15 17 16.2C16.8 15 16.4 14.6 15.2 14.4C16.4 14.2 16.8 13.8 17 12.6Z",
    bubble:
      "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z",
  };
  // Entries kept for the next page (a conversation has at most 30 visitor messages)
  var KEPT_ENTRIES = 80;

  var TEXTS = {
    en: {
      open: "Open chat",
      close: "Close chat",
      placeholder: "Write a message…",
      send: "Send",
      note: "An automated assistant answers from the shop's information.",
      privacy: "Privacy",
      typing: "Writing…",
      contactTitle: "Leave your details and the shop will contact you",
      name: "Name",
      email: "Email",
      phone: "Phone",
      question: "Your question",
      contactSend: "Send",
      contactNeed: "Give an email address or a phone number.",
      contactDone: "Thank you! The shop will contact you.",
      bookingTitle:
        "Leave your details and a time that suits you; the shop will contact you to agree on the booking",
      preferredTime: "A time that suits you, e.g. Tuesday afternoon",
      location: "Which location?",
      bookingDone:
        "Thank you! The shop will contact you to agree on a time. Nothing is booked yet.",
      contactOpen: "Contact the shop",
      tooFast: "Slow down a little and try again in a moment.",
      unavailable: "The chat is not available right now. Try again later.",
      limitConversation:
        "This conversation is long enough. Leave your details and the shop will help you.",
      limitAllowance:
        "The chat cannot answer right now. Leave your details and the shop will help you.",
      failed: "Something went wrong. Try again.",
      helpful: "Helpful",
      notHelpful: "Not helpful",
      closeTeaser: "Close the message",
      messages: "Messages",
      previewAnswer:
        "This is an example of an answer. Prices are shown in **bold**, and lists like this:\n\n- 12 months' warranty\n- Ready the same day",
    },
    sv: {
      open: "Öppna chatten",
      close: "Stäng chatten",
      placeholder: "Skriv ett meddelande…",
      send: "Skicka",
      note: "En automatisk assistent svarar utifrån butikens information.",
      privacy: "Integritet",
      typing: "Skriver…",
      contactTitle: "Lämna dina uppgifter så kontaktar butiken dig",
      name: "Namn",
      email: "E-post",
      phone: "Telefon",
      question: "Din fråga",
      contactSend: "Skicka",
      contactNeed: "Ange en e-postadress eller ett telefonnummer.",
      contactDone: "Tack! Butiken kontaktar dig.",
      bookingTitle:
        "Lämna dina uppgifter och en tid som passar, så kontaktar butiken dig för att bestämma bokningen",
      preferredTime: "En tid som passar, t.ex. tisdag eftermiddag",
      location: "Vilken butik?",
      bookingDone:
        "Tack! Butiken kontaktar dig för att bestämma en tid. Inget är bokat ännu.",
      contactOpen: "Kontakta butiken",
      tooFast: "Vänta en liten stund och försök igen.",
      unavailable: "Chatten är inte tillgänglig just nu. Försök igen senare.",
      limitConversation:
        "Samtalet har blivit långt. Lämna dina uppgifter så hjälper butiken dig.",
      limitAllowance:
        "Chatten kan inte svara just nu. Lämna dina uppgifter så hjälper butiken dig.",
      failed: "Något gick fel. Försök igen.",
      helpful: "Bra svar",
      notHelpful: "Inte bra svar",
      closeTeaser: "Stäng meddelandet",
      messages: "Meddelanden",
      previewAnswer:
        "Det här är ett exempel på ett svar. Priser visas i **fetstil**, och listor så här:\n\n- 12 månaders garanti\n- Klart samma dag",
    },
  };

  function request(method, path, body) {
    return fetch(api + "/chat/widget/" + path, {
      method: method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
    }).then(function (response) {
      return response
        .json()
        .catch(function () {
          return null;
        })
        .then(function (data) {
          return { status: response.status, data: data };
        });
    });
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (name) {
      if (name === "text") node.textContent = attrs[name];
      else node.setAttribute(name, attrs[name]);
    });
    (children || []).forEach(function (child) {
      node.appendChild(child);
    });
    return node;
  }

  // A web address as a visitor reads it: host and path, the middle left out when long
  function shortAddress(href) {
    var url;
    try {
      url = new URL(href);
    } catch {
      return href;
    }
    var host = url.host.replace(/^www\./, "");
    var path = url.pathname.replace(/\/$/, "");
    var whole = host + path;
    if (whole.length <= 40) return whole;
    var last = path.split("/").pop() || "";
    if (last.length > 24) last = last.slice(0, 23) + "…";
    return host + "/…/" + last;
  }

  function link(href, label) {
    var attrs = { href: href, title: href, text: label || shortAddress(href) };
    // The shop's own pages open in the same tab, where the chat carries on; others in a new one
    var sameSite = false;
    try {
      sameSite = new URL(href).origin === window.location.origin;
    } catch {}
    if (!sameSite) {
      attrs.target = "_blank";
      attrs.rel = "noopener";
    }
    return el("a", attrs);
  }

  // **bold**, [text](address) and bare web addresses; everything else stays text
  var INLINE =
    /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+?)\*\*|(https?:\/\/[^\s<>"'()\]]+)/g;
  function inline(node, text) {
    var at = 0;
    var match;
    INLINE.lastIndex = 0;
    while ((match = INLINE.exec(text))) {
      var before = text.slice(at, match.index);
      var tail = "";
      if (match[4]) {
        // A sentence's full stop or comma after an address is not part of it
        var address = match[4].replace(/[.,;:!?]+$/, "");
        tail = match[4].slice(address.length);
        match[4] = address;
      }
      if (before) node.appendChild(document.createTextNode(before));
      if (match[1]) node.appendChild(link(match[2], match[1]));
      else if (match[3]) {
        var strong = el("strong");
        inline(strong, match[3]);
        node.appendChild(strong);
        INLINE.lastIndex = match.index + match[0].length;
      } else node.appendChild(link(match[4]));
      if (tail) node.appendChild(document.createTextNode(tail));
      at = match.index + match[0].length;
      INLINE.lastIndex = at;
    }
    if (at < text.length) node.appendChild(document.createTextNode(text.slice(at)));
  }

  // The bot's reply: paragraphs (blank lines), lists ("- " or "1. " lines), headings shown
  // bold. Built from elements and text nodes only: nothing the bot writes becomes HTML.
  function formatted(node, text) {
    var block = null;
    function close() {
      block = null;
    }
    String(text)
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .forEach(function (line) {
        var bullet = line.match(/^\s*[-*•]\s+(.*)$/);
        var numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
        var heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (!line.trim()) return close();
        if (bullet || numbered) {
          var kind = bullet ? "ul" : "ol";
          if (!block || block.kind !== kind) {
            block = { kind: kind, node: el(kind) };
            node.appendChild(block.node);
          }
          var item = el("li");
          inline(item, (bullet || numbered)[1]);
          block.node.appendChild(item);
          return;
        }
        if (!block || block.kind !== "p") {
          block = { kind: "p", node: el("p") };
          node.appendChild(block.node);
        } else {
          block.node.appendChild(el("br"));
        }
        if (heading) {
          var strong = el("strong");
          inline(strong, heading[1]);
          block.node.appendChild(strong);
        } else {
          inline(block.node, line);
        }
      });
  }

  // A conversation stored under the old names (before 2026-12-31) moves to the new ones once:
  // the id, the messages shown and whether the greeting bubble was seen
  function carryOverStorage(oldBase, newBase) {
    if (preview) return;
    try {
      ["", ":log", ":teaser"].forEach(function (suffix) {
        var old = sessionStorage.getItem(oldBase + suffix);
        if (old === null) return;
        if (sessionStorage.getItem(newBase + suffix) === null) sessionStorage.setItem(newBase + suffix, old);
        sessionStorage.removeItem(oldBase + suffix);
      });
    } catch {
      /* private mode: nothing was stored */
    }
  }

  function readConversation() {
    if (preview) return null;
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }
  function keepConversation(id) {
    if (preview) return;
    try {
      sessionStorage.setItem(storageKey, id);
    } catch {
      /* private mode: the conversation lasts as long as the page */
    }
  }
  // What the next page shows again: { entries: [{ kind, text }], open, contact }
  function readLog() {
    try {
      var kept = JSON.parse(sessionStorage.getItem(logKey) || "null");
      return kept && Array.isArray(kept.entries) ? kept : null;
    } catch {
      return null;
    }
  }
  function writeLog(kept) {
    if (preview) return;
    try {
      sessionStorage.setItem(logKey, JSON.stringify(kept));
    } catch {}
  }
  // The greeting bubble is shown once per tab
  var teaserKey = storageKey + ":teaser";
  function teaserShownBefore() {
    try {
      return sessionStorage.getItem(teaserKey) === "1";
    } catch {
      return false;
    }
  }
  function noteTeaserShown() {
    if (preview) return;
    try {
      sessionStorage.setItem(teaserKey, "1");
    } catch {}
  }

  // The shop's pages without the chat: "/checkout" that page (a trailing slash and case
  // aside), "/checkout*" everything starting so
  function hiddenOn(rules, pathname) {
    var path = pathname;
    try {
      path = decodeURI(pathname);
    } catch {}
    path = path.toLowerCase();
    var here = path.replace(/\/+$/, "") || "/";
    return (Array.isArray(rules) ? rules : []).some(function (rule) {
      if (typeof rule !== "string" || rule.charAt(0) !== "/") return false;
      rule = rule.toLowerCase();
      if (rule.charAt(rule.length - 1) === "*") return path.indexOf(rule.slice(0, -1)) === 0;
      return (rule.replace(/\/+$/, "") || "/") === here;
    });
  }

  function forgetConversation() {
    try {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(logKey);
    } catch {}
  }

  // The shop's colour against white text and against near-black (WCAG contrast)
  function luminance(hex) {
    return [1, 3, 5]
      .map(function (at) {
        var c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      })
      .reduce(function (sum, c, index) {
        return sum + c * [0.2126, 0.7152, 0.0722][index];
      }, 0);
  }
  function contrast(a, b) {
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  var DARK = "#111111";

  function margin(value) {
    var px = Math.round(Number(value));
    return isFinite(px) ? Math.min(200, Math.max(0, px)) : 20;
  }

  if (preview) {
    // The Look tab sends the look on every change; the widget is drawn again each time
    var shown = null;
    window.addEventListener("message", function (event) {
      if (event.source !== window.parent || !event.data) return;
      // The old name too: a dashboard tab opened before the rename still sends it
      var type = event.data.type;
      if ((type !== "chat-widget-preview" && type !== "tradeloom-chat-preview") || !event.data.config) return;
      if (shown) shown.remove();
      shown = start(event.data.config);
    });
    window.parent.postMessage({ type: "chat-widget-preview-ready" }, "*");
  } else {
    request("GET", "config?key=" + encodeURIComponent(key)).then(
      function (result) {
        // A key that does not work, a switched-off chat or another website: no widget
        if (result.status !== 200 || !result.data) return;
        if (hiddenOn(result.data.hiddenPaths, window.location.pathname)) return;
        start(result.data);
      },
      function () {},
    );
  }

  // Cookie banners and dialogs the widget must not cover: dialogs by their role, the
  // common consent tools by their ids, and anything named cookie or consent. Only one that
  // is fixed on the screen (banners are; a footer's cookie link is not) and visible over
  // the chat's corner counts.
  var BLOCKERS =
    '[role="dialog"],[role="alertdialog"],[aria-modal="true"],#shopify-pc__banner,' +
    "#shopify-pc__prefs,#onetrust-banner-sdk,#CybotCookiebotDialog,#usercentrics-root," +
    "#cookiescript_injected,#cookie-law-info-bar,.cmplz-cookiebanner,.cc-window," +
    '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i]';

  function fixedOnScreen(node) {
    for (var at = node, steps = 0; at && at !== document.body && steps < 12; at = at.parentElement, steps++) {
      var position = getComputedStyle(at).position;
      if (position === "fixed" || position === "sticky") return true;
    }
    return false;
  }

  // The corner the button and the greeting bubble take
  function coveredCorner(side, sideGap, bottomGap) {
    var width = window.innerWidth;
    var height = window.innerHeight;
    var zone = {
      left: side === "left" ? 0 : width - sideGap - 290,
      right: side === "left" ? sideGap + 290 : width,
      top: height - bottomGap - 200,
      bottom: height,
    };
    var found = document.querySelectorAll(BLOCKERS);
    for (var i = 0; i < found.length; i++) {
      var node = found[i];
      if (node.id === "chat-widget") continue;
      var box = node.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      if (box.right <= zone.left || box.left >= zone.right || box.bottom <= zone.top || box.top >= zone.bottom) continue;
      var style = getComputedStyle(node);
      if (style.visibility === "hidden" || Number(style.opacity) < 0.05) continue;
      if (fixedOnScreen(node)) return true;
    }
    return false;
  }

  // Shopify's Customer Privacy API, when the store has loaded it: a banner is due and no
  // choice has been made (every kind of consent still "")
  function consentPending() {
    try {
      var privacy = window.Shopify && window.Shopify.customerPrivacy;
      if (!privacy || typeof privacy.shouldShowBanner !== "function" || typeof privacy.currentVisitorConsent !== "function") return false;
      if (!privacy.shouldShowBanner()) return false;
      var consent = privacy.currentVisitorConsent() || {};
      return ["marketing", "analytics", "preferences", "sale_of_data"].every(function (kind) {
        return !consent[kind];
      });
    } catch (error) {
      return false;
    }
  }

  function start(config) {
    var t = TEXTS[config.language] || TEXTS.en;
    var color = /^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : "#2563eb";
    // Text on the colour: white or near-black, whichever reads better; on white the
    // colour itself only when it is dark enough, else near-black
    var shade = luminance(color);
    var ink = contrast(shade, 1) >= contrast(shade, luminance(DARK)) ? "#fff" : DARK;
    var accent = contrast(shade, 1) >= 3 ? color : DARK;
    var side = config.position === "left" ? "left" : "right";
    var sideGap = margin(config.sideMargin);
    var bottomGap = margin(config.bottomMargin);
    var suggestions = Array.isArray(config.suggestions)
      ? config.suggestions.filter(function (item) {
          return typeof item === "string" && item.trim();
        }).slice(0, 4)
      : [];
    var conversationId = readConversation();
    var kept = (conversationId && readLog()) || { entries: [], open: false, contact: null };
    var busy = false;

    // The page sees an empty element (everything is in the shadow root), and themes hide
    // those: Shopify's Dawn and the themes built on it have div:empty { display: none }.
    // So the host is its own element, not a div, and its display is set inline and
    // !important, which no theme rule overrides.
    var host = el("chat-widget", { id: "chat-widget" });
    host.style.setProperty("display", "block", "important");
    var root = host.attachShadow({ mode: "open" });
    // The nonce of this script tag, for a page whose Content-Security-Policy lets style
    // elements in only with one (the dashboard's preview, a shop's own policy)
    var styleAttrs = script.nonce ? { nonce: script.nonce } : {};
    root.appendChild(
      el("style", Object.assign(styleAttrs, {
        text:
          ":host{all:initial}" +
          "*{box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}" +
          ".button{position:fixed;" + side + ":" + sideGap + "px;bottom:" + bottomGap + "px;width:56px;height:56px;border-radius:50%;border:0;background:" + color + ";color:" + ink + ";cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:2147483646;display:flex;align-items:center;justify-content:center;gap:8px}" +
          ".button svg{width:26px;height:26px;fill:currentColor;flex:none}" +
          ".button.labelled{width:auto;padding:0 20px 0 16px;border-radius:28px;font-size:15px;font-weight:600;white-space:nowrap}" +
          ".button.labelled svg{width:22px;height:22px}" +
          ".panel{position:fixed;" + side + ":" + sideGap + "px;bottom:" + (bottomGap + 68) + "px;width:360px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - " + (bottomGap + 90) + "px);background:#fff;color:#111;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden;z-index:2147483647;font-size:14px;line-height:1.45}" +
          ".panel.open{display:flex}" +
          ".head{background:" + color + ";color:" + ink + ";padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px}" +
          ".head .who{display:flex;align-items:center;gap:10px;min-width:0}" +
          ".head img{width:34px;height:34px;border-radius:50%;object-fit:cover;background:#fff;flex:none}" +
          ".head .name{font-weight:600;display:block}" +
          ".head .sub{font-size:12px;opacity:.85;display:block}" +
          ".head button{background:none;border:0;color:" + ink + ";font-size:22px;line-height:1;cursor:pointer;flex:none}" +
          ".note{font-size:11px;color:#555;padding:6px 14px;border-bottom:1px solid #eee}" +
          ".note a{color:#555}" +
          ".log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}" +
          ".log:focus-visible{outline:2px solid " + color + ";outline-offset:-2px}" +
          ".msg{max-width:85%;padding:8px 11px;border-radius:12px;overflow-wrap:anywhere}" +
          ".msg a{color:inherit;text-decoration:underline}" +
          ".msg p{margin:0}" +
          ".msg p+p,.msg p+ul,.msg p+ol,.msg ul+p,.msg ol+p{margin-top:6px}" +
          ".msg ul,.msg ol{margin:4px 0 0;padding-left:20px}" +
          ".msg li+li{margin-top:2px}" +
          ".msg strong{font-weight:600}" +
          ".bot{background:#f1f3f5;align-self:flex-start}" +
          ".user{background:" + color + ";color:" + ink + ";align-self:flex-end;white-space:pre-wrap}" +
          ".chips{display:flex;flex-wrap:wrap;gap:6px}" +
          ".chip{border:1px solid " + accent + ";color:" + accent + ";background:#fff;border-radius:16px;padding:5px 11px;font-size:13px;cursor:pointer;text-align:left;line-height:1.3}" +
          ".chip:hover{background:#f6f7f8}" +
          ".info{align-self:center;font-size:12px;color:#555;text-align:center}" +
          ".rate{display:flex;gap:2px;margin-top:4px}" +
          ".rate button{background:none;border:0;padding:3px;border-radius:6px;color:#8a8f98;cursor:pointer;line-height:0}" +
          ".rate button:hover{background:#e4e7eb;color:#444}" +
          ".rate button[aria-pressed=true]{color:" + accent + "}" +
          ".rate svg{width:15px;height:15px;fill:currentColor}" +
          ".rate .down svg{transform:rotate(180deg)}" +
          ".teaser{position:fixed;" + side + ":" + sideGap + "px;bottom:" + (bottomGap + 68) + "px;max-width:min(270px,calc(100vw - 24px));background:#fff;color:#111;border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.2);z-index:2147483646;display:flex;align-items:flex-start;gap:4px;padding:4px 4px 4px 0;font-size:14px;line-height:1.4}" +
          ".teaser .open{background:none;border:0;text-align:left;color:#111;cursor:pointer;padding:8px 4px 8px 12px;font-size:14px;line-height:1.4}" +
          ".teaser .shut{background:none;border:0;color:#666;cursor:pointer;font-size:18px;line-height:1;padding:4px 6px}" +
          ".typing{color:#666;font-style:italic}" +
          "form.send{display:flex;gap:6px;padding:10px;border-top:1px solid #eee}" +
          "textarea,input,select{flex:1;border:1px solid #ccc;border-radius:8px;padding:8px;font-size:14px;resize:none;color:#111;background:#fff}" +
          "button.primary{background:" + color + ";color:" + ink + ";border:0;border-radius:8px;padding:8px 12px;cursor:pointer;font-size:14px}" +
          "button.primary:disabled{opacity:.6;cursor:default}" +
          "button.link{background:none;border:0;color:" + accent + ";cursor:pointer;text-decoration:underline;font-size:13px;align-self:center}" +
          ".contact{display:flex;flex-direction:column;gap:6px;background:#f8f9fa;border-radius:10px;padding:10px}" +
          ".contact strong{font-size:13px}" +
          ".contact .error{color:#b42318;font-size:12px}" +
          // Phones: the whole screen (its height follows the visible part above the
          // keyboard, see fitToScreen), fields at 16px (iOS zooms the page into smaller
          // ones), the round button hidden while open (the header's × closes)
          "@media (max-width:600px){" +
          ".panel{top:0;left:0;right:0;bottom:auto;width:100%;max-width:none;height:100%;max-height:none;border-radius:0}" +
          "textarea,input,select{font-size:16px}" +
          ".button[aria-expanded=true]{display:none}" +
          "}",
      })),
    );

    var button = el("button", {
      class: "button",
      type: "button",
      "aria-label": t.open,
      "aria-expanded": "false",
    });
    // Only a key of the constant table reaches the markup, never the config's text
    var iconName = Object.prototype.hasOwnProperty.call(LAUNCHER_ICONS, config.launcherIcon)
      ? config.launcherIcon
      : "robot";
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' +
      LAUNCHER_ICONS[iconName] +
      '"/></svg>';
    var launcherLabel = typeof config.launcherLabel === "string" ? config.launcherLabel.trim() : "";
    if (launcherLabel) {
      button.classList.add("labelled");
      button.appendChild(el("span", { text: launcherLabel.slice(0, 30) }));
    }

    var closeButton = el("button", {
      type: "button",
      "aria-label": t.close,
      text: "×",
    });
    var note = el("div", { class: "note", text: t.note + " " });
    if (config.privacyUrl) {
      note.appendChild(
        el("a", {
          href: config.privacyUrl,
          target: "_blank",
          rel: "noopener",
          text: t.privacy,
        }),
      );
    }
    // A scrollable region a keyboard can reach (WCAG 2.1.1), named for screen readers
    var log = el("div", { class: "log", role: "log", "aria-live": "polite", "aria-label": t.messages, tabindex: "0" });

    // The header's left side: the shop's logo (if any), the bot's name and the line under it
    function who() {
      var names = el("span", {}, [el("span", { class: "name", text: config.botName })]);
      if (config.subtitle) names.appendChild(el("span", { class: "sub", text: config.subtitle }));
      var parts = [names];
      if (typeof config.logoUrl === "string" && /^https:\/\//.test(config.logoUrl)) {
        var logo = el("img", { src: config.logoUrl, alt: "" });
        logo.addEventListener("error", function () {
          logo.remove();
        });
        parts.unshift(logo);
      }
      return el("div", { class: "who" }, parts);
    }
    var input = el("textarea", {
      rows: "1",
      maxlength: "1000",
      placeholder: t.placeholder,
      "aria-label": t.placeholder,
    });
    var sendButton = el("button", {
      class: "primary",
      type: "submit",
      text: t.send,
    });
    var sendForm = el("form", { class: "send" }, [input, sendButton]);
    var panel = el(
      "div",
      { class: "panel", role: "dialog", "aria-label": config.botName },
      [
        el("div", { class: "head" }, [who(), closeButton]),
        note,
        log,
        sendForm,
      ],
    );
    root.appendChild(button);
    root.appendChild(panel);
    document.body.appendChild(host);

    function save() {
      kept.entries = kept.entries.slice(-KEPT_ENTRIES);
      if (conversationId) writeLog(kept);
    }

    // keep: shown again on the shop's next page (the visitor's and the bot's messages).
    // answer: { id, feedback } of a stored answer of the bot, which gets the thumbs
    function add(kind, text, keep, answer) {
      var node = el("div", { class: kind === "info" ? "info" : "msg " + kind });
      if (kind === "bot") formatted(node, text);
      else node.textContent = text;
      var entry = { kind: kind, text: text };
      if (answer && answer.id) {
        entry.id = answer.id;
        entry.feedback = answer.feedback === "up" || answer.feedback === "down" ? answer.feedback : null;
        node.appendChild(thumbs(entry));
      }
      log.appendChild(node);
      log.scrollTop = log.scrollHeight;
      if (keep) {
        kept.entries.push(entry);
        save();
      }
      return node;
    }

    var THUMB =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>';

    // Thumbs up and down under an answer; pressing the pressed one takes it back
    function thumbs(entry) {
      var row = el("div", { class: "rate" });
      var buttons = {};
      function show() {
        ["up", "down"].forEach(function (value) {
          buttons[value].setAttribute("aria-pressed", entry.feedback === value ? "true" : "false");
        });
      }
      ["up", "down"].forEach(function (value) {
        var thumb = el("button", { type: "button", class: value, "aria-label": value === "up" ? t.helpful : t.notHelpful });
        thumb.innerHTML = THUMB;
        thumb.addEventListener("click", function () {
          var before = entry.feedback;
          entry.feedback = before === value ? null : value;
          show();
          save();
          if (preview || !conversationId) return;
          request("POST", "feedback", {
            key: key,
            conversationId: conversationId,
            messageId: entry.id,
            feedback: entry.feedback,
          }).then(
            function (result) {
              if (result.status === 200) return;
              entry.feedback = before;
              show();
              save();
            },
            function () {
              entry.feedback = before;
              show();
              save();
            },
          );
        });
        buttons[value] = thumb;
        row.appendChild(thumb);
      });
      show();
      return row;
    }
    add("bot", config.greeting);

    // Questions offered under the greeting until the visitor writes
    var chips = null;
    if (suggestions.length && kept.entries.length === 0) {
      chips = el(
        "div",
        { class: "chips" },
        suggestions.map(function (text) {
          var chip = el("button", { class: "chip", type: "button", text: text });
          chip.addEventListener("click", function () {
            if (!busy) send(text.slice(0, 1000));
          });
          return chip;
        }),
      );
      log.appendChild(chips);
    }

    var lastQuestion = "";
    var contactShown = false;
    var contactLink = null;

    function offerContact(booking) {
      if (contactShown || !conversationId) return;
      if (contactLink) return;
      contactLink = el("button", {
        class: "link",
        type: "button",
        text: t.contactOpen,
      });
      contactLink.addEventListener("click", function () {
        showContact(booking === true);
      });
      log.appendChild(contactLink);
      log.scrollTop = log.scrollHeight;
    }

    // booking: the bot handed off to book, so the form also asks for a time (a request,
    // never a booking: the shop contacts the visitor)
    function showContact(booking) {
      if (contactShown || !conversationId) return;
      booking = booking === true;
      contactShown = true;
      if (contactLink) contactLink.remove();
      // On another page the form is offered again, not reopened half filled in
      kept.contact = booking ? "booking" : "form";
      save();
      var name = el("input", { "aria-label": t.name, placeholder: t.name, maxlength: "100", autocomplete: "name" });
      var email = el("input", { type: "email", "aria-label": t.email, placeholder: t.email, maxlength: "200", autocomplete: "email" });
      var phone = el("input", { type: "tel", "aria-label": t.phone, placeholder: t.phone, maxlength: "30", autocomplete: "tel" });
      var question = el("textarea", { rows: "2", "aria-label": t.question, placeholder: t.question, maxlength: "1000" });
      question.value = lastQuestion;
      var preferredTime = el("input", { "aria-label": t.preferredTime, placeholder: t.preferredTime, maxlength: "200" });
      // A shop with several locations: which one the visitor means (required)
      var places = Array.isArray(config.locations)
        ? config.locations.filter(function (place) {
            return place && typeof place.id === "string" && typeof place.name === "string";
          })
        : [];
      var location =
        places.length > 1
          ? el(
              "select",
              { "aria-label": t.location, required: "" },
              [el("option", { value: "", text: t.location })].concat(
                places.map(function (place) {
                  return el("option", { value: place.id, text: place.name });
                })
              )
            )
          : null;
      var error = el("div", { class: "error", role: "alert" });
      var submit = el("button", { class: "primary", type: "submit", text: t.contactSend });
      var form = el("form", { class: "contact" }, [
        el("strong", { text: booking ? t.bookingTitle : t.contactTitle }),
        name,
        email,
        phone,
        question,
      ].concat(booking ? [preferredTime] : [], location ? [location] : [], [
        error,
        submit,
      ]));
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        error.textContent = "";
        var lead = {
          key: key,
          conversationId: conversationId,
          name: name.value.trim(),
          email: email.value.trim() || null,
          phone: phone.value.trim() || null,
          question: question.value.trim(),
        };
        if (booking && preferredTime.value.trim()) lead.preferredTime = preferredTime.value.trim();
        if (location && location.value) lead.locationId = location.value;
        if (!lead.email && !lead.phone) {
          error.textContent = t.contactNeed;
          return;
        }
        if (!lead.name || !lead.question) {
          error.textContent = t.failed;
          return;
        }
        submit.disabled = true;
        request("POST", "leads", lead).then(
          function (result) {
            if (result.status === 200 || result.status === 201) {
              form.replaceWith(el("div", { class: "info", text: booking ? t.bookingDone : t.contactDone }));
              kept.contact = booking ? "booking-sent" : "sent";
              save();
              return;
            }
            submit.disabled = false;
            error.textContent =
              result.status === 429
                ? t.tooFast
                : result.status === 400
                  ? t.contactNeed
                  : t.failed;
          },
          function () {
            submit.disabled = false;
            error.textContent = t.failed;
          },
        );
      });
      log.appendChild(form);
      log.scrollTop = log.scrollHeight;
      name.focus();
    }

    function send(text) {
      if (chips) {
        chips.remove();
        chips = null;
      }
      if (preview) {
        add("user", text);
        add("bot", t.previewAnswer, false, { id: "preview" });
        return;
      }
      busy = true;
      sendButton.disabled = true;
      lastQuestion = text;
      add("user", text, conversationId !== null);
      var typing = add("bot", t.typing);
      typing.classList.add("typing");
      // A conversation deleted after the shop's retention days answers 404: the same
      // message is sent again at once, starting a new conversation
      function post() {
        var body = { key: key, message: text };
        if (conversationId) body.conversationId = conversationId;
        return request("POST", "messages", body).then(function (result) {
          if (result.status !== 404 || !conversationId) return result;
          conversationId = null;
          forgetConversation();
          kept = { entries: [], open: kept.open, contact: null };
          return post();
        });
      }
      post()
        .then(
          function (result) {
            typing.remove();
            var reply = result.data;
            if (result.status === 429) {
              add("info", t.tooFast);
            } else if (result.status !== 200 || !reply) {
              add("info", t.unavailable);
              offerContact();
            } else {
              var first = conversationId === null;
              conversationId = reply.conversationId;
              keepConversation(conversationId);
              // The first question is kept once the conversation has an id
              if (first) {
                kept.entries.push({ kind: "user", text: text });
                save();
              }
              if (reply.reply) add("bot", reply.reply, true, { id: reply.messageId, feedback: null });
              if (reply.limit === "conversation") add("info", t.limitConversation);
              if (reply.limit === "allowance") add("info", t.limitAllowance);
              if (reply.handOff) showContact(reply.booking === true);
            }
          },
          function () {
            typing.remove();
            add("info", t.unavailable);
          },
        )
        .then(function () {
          busy = false;
          sendButton.disabled = false;
        });
    }

    sendForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      input.value = "";
      send(text.slice(0, 1000));
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendForm.requestSubmit();
      }
    });

    var phone = window.matchMedia("(max-width: 600px)");
    var screenArea = window.visualViewport;

    // On a phone the keyboard covers the bottom of the screen without changing what
    // fixed elements measure against, so the panel takes the visible part's size and
    // place itself: its header stays in view while the visitor types
    function fitToScreen() {
      if (!phone.matches || !screenArea || !panel.classList.contains("open")) {
        panel.style.height = "";
        panel.style.top = "";
        return;
      }
      panel.style.height = screenArea.height + "px";
      panel.style.top = screenArea.offsetTop + "px";
    }
    if (screenArea) {
      screenArea.addEventListener("resize", fitToScreen);
      screenArea.addEventListener("scroll", fitToScreen);
    }

    // restoring: opened again on a new page, without taking the page's focus
    function setOpen(open, restoring) {
      if (open) hideTeaser();
      panel.classList.toggle("open", open);
      button.setAttribute("aria-expanded", open ? "true" : "false");
      button.setAttribute("aria-label", open ? t.close : t.open);
      fitToScreen();
      if (open) log.scrollTop = log.scrollHeight;
      kept.open = open;
      save();
      // On a phone the keyboard would cover the greeting: the visitor taps the field
      if (open && !phone.matches && !restoring) input.focus();
    }
    button.addEventListener("click", function () {
      setOpen(!panel.classList.contains("open"));
    });
    closeButton.addEventListener("click", function () {
      setOpen(false);
      button.focus();
    });
    // The page's own "Chatta med oss" links and buttons (data-chat-open) open the window
    document.addEventListener("click", function (event) {
      var opener = event.target && event.target.closest ? event.target.closest("[data-chat-open]") : null;
      if (!opener) return;
      event.preventDefault();
      setOpen(true);
    });
    panel.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        setOpen(false);
        button.focus();
      }
    });

    // The conversation so far, from the shop's previous page in this tab
    kept.entries.forEach(function (entry) {
      if (entry && (entry.kind === "user" || entry.kind === "bot") && typeof entry.text === "string") {
        add(entry.kind, entry.text, false, entry.kind === "bot" && typeof entry.id === "string" ? entry : null);
        if (entry.kind === "user") lastQuestion = entry.text;
      }
    });
    if (kept.contact === "sent" || kept.contact === "booking-sent") {
      contactShown = true;
      add("info", kept.contact === "booking-sent" ? t.bookingDone : t.contactDone);
    } else if (kept.contact === "form" || kept.contact === "booking") {
      offerContact(kept.contact === "booking");
    }
    // Open again where it was open, except on a phone, where it would cover the new page;
    // the preview opens at once
    if (preview || (kept.open && !phone.matches)) setOpen(true, true);

    // The greeting beside the closed button, after the shop's delay, until the visitor
    // opens the chat or closes the bubble; in the preview at once while the window is closed
    var teaser = null;
    var teaserDelay = Math.round(Number(config.teaserDelay));
    function hideTeaser() {
      if (teaser) teaser.remove();
      teaser = null;
    }
    function showTeaser() {
      if (teaser || panel.classList.contains("open")) return;
      var greeting = String(config.greeting || "").replace(/\*\*/g, "").trim();
      if (!greeting) return;
      if (greeting.length > 140) greeting = greeting.slice(0, 139).trim() + "…";
      var openIt = el("button", { class: "open", type: "button", text: greeting });
      openIt.addEventListener("click", function () {
        setOpen(true);
      });
      var shut = el("button", { class: "shut", type: "button", "aria-label": t.closeTeaser, text: "×" });
      shut.addEventListener("click", function () {
        hideTeaser();
        button.focus();
      });
      teaser = el("div", { class: "teaser", role: "status" }, [openIt, shut]);
      root.appendChild(teaser);
      noteTeaserShown();
    }
    var teaserDue = false;
    if (isFinite(teaserDelay) && teaserDelay > 0) {
      if (preview) {
        button.addEventListener("click", function () {
          if (!panel.classList.contains("open")) showTeaser();
        });
        closeButton.addEventListener("click", showTeaser);
      } else if (kept.entries.length === 0 && !teaserShownBefore()) {
        setTimeout(function () {
          teaserDue = true;
          stepAside();
        }, Math.min(60, teaserDelay) * 1000);
      }
    }

    // The shop's cookie banner and dialogs come first (consent must be as easy to refuse
    // as to give): hidden while one covers our corner, the bubble held until the visitor
    // has chosen. Not in the preview, which has neither.
    var covered = false;
    function stepAside() {
      var now = coveredCorner(side, sideGap, bottomGap);
      if (now !== covered) {
        covered = now;
        host.style.setProperty("display", covered ? "none" : "block", "important");
      }
      if (teaserDue && !covered && !consentPending()) {
        teaserDue = false;
        showTeaser();
      }
    }
    if (!preview) {
      stepAside();
      setInterval(stepAside, 500);
      document.addEventListener("visitorConsentCollected", function () {
        setTimeout(stepAside, 50);
      });
      window.addEventListener("resize", stepAside);
    }
    return host;
  }
})();
