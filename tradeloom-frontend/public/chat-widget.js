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
 * data-preview: the dashboard's Look tab (Chat → Look) shows the widget in a sandboxed
 * frame. It then asks nothing of the API: the look comes from the parent window by
 * postMessage ({ type: "tradeloom-chat-preview", config }), every message is answered
 * with an example, and nothing is stored.
 */
(function () {
  "use strict";

  var script =
    document.currentScript ||
    document.querySelector('script[src*="chat-widget.js"][data-key]');
  if (!script || window.__tradeloomChat) return;
  window.__tradeloomChat = true;

  var key = script.getAttribute("data-key") || "";
  var preview = script.hasAttribute("data-preview");
  var api = (
    script.getAttribute("data-api") || new URL(script.src).origin + "/api"
  ).replace(/\/$/, "");
  var storageKey = "tradeloom-chat:" + key;
  var logKey = storageKey + ":log";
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
      if (event.data.type !== "tradeloom-chat-preview" || !event.data.config) return;
      if (shown) shown.remove();
      shown = start(event.data.config);
    });
    window.parent.postMessage({ type: "tradeloom-chat-preview-ready" }, "*");
  } else {
    request("GET", "config?key=" + encodeURIComponent(key)).then(
      function (result) {
        // A key that does not work, a switched-off chat or another website: no widget
        if (result.status !== 200 || !result.data) return;
        start(result.data);
      },
      function () {},
    );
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
    var host = el("tradeloom-chat", { id: "tradeloom-chat" });
    host.style.setProperty("display", "block", "important");
    var root = host.attachShadow({ mode: "open" });
    root.appendChild(
      el("style", {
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
          ".typing{color:#777;font-style:italic}" +
          "form.send{display:flex;gap:6px;padding:10px;border-top:1px solid #eee}" +
          "textarea,input{flex:1;border:1px solid #ccc;border-radius:8px;padding:8px;font-size:14px;resize:none;color:#111;background:#fff}" +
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
          "textarea,input{font-size:16px}" +
          ".button[aria-expanded=true]{display:none}" +
          "}",
      }),
    );

    var button = el("button", {
      class: "button",
      type: "button",
      "aria-label": t.open,
      "aria-expanded": "false",
    });
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z"/></svg>';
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
    var log = el("div", { class: "log", "aria-live": "polite" });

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

    // keep: shown again on the shop's next page (the visitor's and the bot's messages)
    function add(kind, text, keep) {
      var node = el("div", { class: kind === "info" ? "info" : "msg " + kind });
      if (kind === "bot") formatted(node, text);
      else node.textContent = text;
      log.appendChild(node);
      log.scrollTop = log.scrollHeight;
      if (keep) {
        kept.entries.push({ kind: kind, text: text });
        save();
      }
      return node;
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
      var error = el("div", { class: "error", role: "alert" });
      var submit = el("button", { class: "primary", type: "submit", text: t.contactSend });
      var form = el("form", { class: "contact" }, [
        el("strong", { text: booking ? t.bookingTitle : t.contactTitle }),
        name,
        email,
        phone,
        question,
      ].concat(booking ? [preferredTime] : [], [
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
        add("bot", t.previewAnswer);
        return;
      }
      busy = true;
      sendButton.disabled = true;
      lastQuestion = text;
      add("user", text, conversationId !== null);
      var typing = add("bot", t.typing);
      typing.classList.add("typing");
      var body = { key: key, message: text };
      if (conversationId) body.conversationId = conversationId;
      request("POST", "messages", body)
        .then(
          function (result) {
            typing.remove();
            var reply = result.data;
            if (result.status === 404 && conversationId) {
              // Deleted after the shop's retention days: start a new conversation
              conversationId = null;
              forgetConversation();
              kept = { entries: [], open: kept.open, contact: null };
              add("info", t.failed);
            } else if (result.status === 429) {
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
              if (reply.reply) add("bot", reply.reply, true);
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
    panel.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        setOpen(false);
        button.focus();
      }
    });

    // The conversation so far, from the shop's previous page in this tab
    kept.entries.forEach(function (entry) {
      if (entry && (entry.kind === "user" || entry.kind === "bot") && typeof entry.text === "string") {
        add(entry.kind, entry.text);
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
    return host;
  }
})();
