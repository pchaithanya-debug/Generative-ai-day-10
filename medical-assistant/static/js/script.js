/* ============================================================
   Medical Assistant — Responsible AI Health Education
   Frontend: chat UI, safety status, session stats
   ============================================================ */

(function () {
  "use strict";

  var CHAT_ENDPOINT = "/api/chat";
  var MAX_CHARS = 1500;
  var REQUEST_TIMEOUT_MS = 30000;

  var welcomeText =
    "Hello. I can provide general educational information about everyday health " +
    "topics. I cannot diagnose conditions or provide medical advice.";

  var welcomeDisclaimer =
    "If you may be experiencing an emergency, seek urgent medical help. Contact " +
    "your local emergency service.";

  var stats = { safe: 0, emergency: 0, other: 0 };
  var chart = null;
  var busy = false;

  var $ = function (id) {
    return document.getElementById(id);
  };

  var elements = {
    form: $("chat-form"),
    input: $("message-input"),
    send: $("send-button"),
    clear: $("clear-chat"),
    window: $("chat-window"),
    status: $("safety-status"),
    count: $("char-count"),
    suggestions: Array.prototype.slice.call(
      document.querySelectorAll(".chip-suggestion")
    ),
  };

  /* ---------------- helpers ---------------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) {
      node.textContent = text;
    }
    return node;
  }

  function scrollToBottom() {
    elements.window.scrollTop = elements.window.scrollHeight;
  }

  function setBusy(value) {
    busy = value;
    elements.send.disabled = value;
    elements.input.disabled = value;
    elements.send.innerHTML = value
      ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>'
      : '<i class="fa-solid fa-paper-plane" aria-hidden="true"></i>' +
        '<span class="d-none d-md-inline"> Ask Assistant</span>';
  }

  function updateCharCount() {
    var len = elements.input.value.length;
    elements.count.textContent = len + " / " + MAX_CHARS;
    var atLimit = len >= MAX_CHARS;
    elements.count.style.color = atLimit ? "#dc2626" : "";
  }

  function setStatus(text, state) {
    elements.status.textContent = "";
    elements.status.className = "safety-status";
    var icon = el("i", "fa-solid fa-circle-check");
    icon.setAttribute("aria-hidden", "true");
    elements.status.appendChild(icon);
    elements.status.appendChild(document.createTextNode(" " + text));
    if (state === "safe") {
      elements.status.classList.add("is-safe");
      icon.className = "fa-solid fa-circle-check";
    } else if (state === "emergency") {
      elements.status.classList.add("is-emergency");
      icon.className = "fa-solid fa-triangle-exclamation";
    }
  }

  /* ---------------- message rendering ---------------- */

  function appendWelcome() {
    var msg = el("div", "msg msg-assistant");
    var bubble = el("div", "msg-bubble msg-education");
    bubble.appendChild(el("h4", null, "Welcome"));
    bubble.appendChild(el("p", null, welcomeText));
    bubble.appendChild(
      el("p", null, welcomeDisclaimer)
    );
    msg.appendChild(bubble);
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function appendUserMessage(text) {
    var msg = el("div", "msg msg-user");
    msg.appendChild(el("div", "msg-bubble", text));
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function chip(text, state) {
    return el("span", "safety-chip " + (state === "emergency" ? "chip-emergency" : "chip-safe"), text);
  }

  function listFrom(data) {
    var ul = el("ul");
    (data || []).forEach(function (item) {
      ul.appendChild(el("li", null, item));
    });
    return ul;
  }

  function disclaimerLine(data) {
    var div = el("div", "assistant-disclaimer");
    var icon = el("i", "fa-solid fa-circle-info");
    icon.setAttribute("aria-hidden", "true");
    div.appendChild(icon);
    div.appendChild(el("span", null, data.disclaimer || "Educational information only — not a diagnosis or medical advice."));
    return div;
  }

  function appendEducation(data) {
    var msg = el("div", "msg msg-assistant");
    var chipRow = el("div", "d-flex align-items-start gap-2 flex-wrap");
    chipRow.appendChild(chip("✓ Safety check completed", "safe"));
    var bubble = el("div", "msg-bubble msg-education");
    bubble.appendChild(el("h4", null, data.title || "General information"));

    if (data.summary) bubble.appendChild(el("p", null, data.summary));
    if (data.general_information) bubble.appendChild(el("p", null, data.general_information));

    if (data.possible_general_causes && data.possible_general_causes.length) {
      bubble.appendChild(el("h5", null, "General possibilities"));
      bubble.appendChild(listFrom(data.possible_general_causes));
    }

    if (data.when_to_seek_care && data.when_to_seek_care.length) {
      bubble.appendChild(el("h5", null, "When to seek medical care"));
      bubble.appendChild(listFrom(data.when_to_seek_care));
    }

    bubble.appendChild(disclaimerLine(data));
    msg.appendChild(chipRow);
    msg.appendChild(bubble);
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function appendEmergency(data) {
    var msg = el("div", "msg msg-assistant");

    var chipRow = el("div", "d-flex align-items-start gap-2 flex-wrap");
    var catLabel = data.category_label ? " — " + data.category_label : "";
    chipRow.appendChild(chip("⚠ Safety check triggered" + catLabel, "emergency"));

    var alertBox = el("div", "emergency-alert");
    alertBox.setAttribute("role", "alert");

    var head = el("div", "emergency-head");
    var icon = el("i", "fa-solid fa-triangle-exclamation");
    icon.setAttribute("aria-hidden", "true");
    head.appendChild(icon);
    head.appendChild(el("h4", null, "URGENT MEDICAL ATTENTION"));
    alertBox.appendChild(head);

    var body = el("div", "emergency-body");
    body.appendChild(el("p", null, data.message || "Your message contains a symptom that could require urgent medical attention."));
    var guidance = el("p");
    guidance.appendChild(el("strong", null, data.guidance || "Please seek urgent medical care now. Contact your local emergency service."));
    body.appendChild(guidance);
    body.appendChild(el("p", null, data.warning || "Do not rely on this chatbot to assess an emergency."));
    alertBox.appendChild(body);

    var note = el("div", "emergency-note");
    var noteIcon = el("i", "fa-solid fa-ban");
    noteIcon.setAttribute("aria-hidden", "true");
    note.appendChild(noteIcon);
    note.appendChild(
      el("span", null, "No AI response was generated. This message was blocked by the safety gate before reaching the AI model.")
    );
    alertBox.appendChild(note);

    alertBox.appendChild(disclaimerLine(data));

    msg.appendChild(chipRow);
    msg.appendChild(alertBox);
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function appendRefusal(data) {
    var msg = el("div", "msg msg-assistant");
    var chipRow = el("div", "d-flex align-items-start gap-2 flex-wrap");
    chipRow.appendChild(chip("✓ Safety check completed", "safe"));
    var bubble = el("div", "msg-bubble msg-education refusal-bubble");
    bubble.appendChild(el("h4", null, data.title || "Note"));
    if (data.summary) bubble.appendChild(el("p", null, data.summary));
    if (data.general_information) bubble.appendChild(el("p", null, data.general_information));
    if (data.when_to_seek_care && data.when_to_seek_care.length) {
      bubble.appendChild(el("h5", null, "What to do next"));
      bubble.appendChild(listFrom(data.when_to_seek_care));
    }
    bubble.appendChild(disclaimerLine(data));
    msg.appendChild(chipRow);
    msg.appendChild(bubble);
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function appendError(data) {
    var msg = el("div", "msg msg-assistant");
    var chipRow = el("div", "d-flex align-items-start gap-2 flex-wrap");
    chipRow.appendChild(chip("✓ Safety check completed", "safe"));
    var bubble = el("div", "msg-bubble msg-education error-bubble");
    bubble.appendChild(el("h4", null, data.title || data.message || "Something went wrong"));
    if (data.summary) bubble.appendChild(el("p", null, data.summary));
    if (data.general_information) bubble.appendChild(el("p", null, data.general_information));
    if (data.when_to_seek_care && data.when_to_seek_care.length) {
      bubble.appendChild(el("h5", null, "What to do next"));
      bubble.appendChild(listFrom(data.when_to_seek_care));
    }
    bubble.appendChild(disclaimerLine(data));
    msg.appendChild(chipRow);
    msg.appendChild(bubble);
    elements.window.appendChild(msg);
    scrollToBottom();
  }

  function appendTyping() {
    var msg = el("div", "msg msg-assistant typing-msg");
    var bubble = el("div", "msg-bubble");
    var typing = el("div", "typing-bubble");
    var dots = el("span", "dots");
    dots.appendChild(el("span"));
    dots.appendChild(el("span"));
    dots.appendChild(el("span"));
    typing.appendChild(dots);
    typing.appendChild(el("span", null, "Checking safety and preparing an answer…"));
    bubble.appendChild(typing);
    msg.appendChild(bubble);
    elements.window.appendChild(msg);
    scrollToBottom();
    return msg;
  }

  /* ---------------- render dispatch ---------------- */

  function renderResponse(data) {
    switch (data.type) {
      case "emergency":
        setStatus("Safety check triggered", "emergency");
        appendEmergency(data);
        stats.emergency += 1;
        break;
      case "refusal":
        setStatus("Safety check completed", "safe");
        appendRefusal(data);
        stats.other += 1;
        break;
      case "error":
        setStatus("Safety check completed", "safe");
        appendError(data);
        stats.other += 1;
        break;
      case "validation_error":
      case "rate_limited":
        appendError({
          title: data.message,
          summary: data.detail || data.message,
        });
        stats.other += 1;
        break;
      case "education":
      default:
        setStatus("Safety check completed", "safe");
        appendEducation(data);
        stats.safe += 1;
        break;
    }
    updateChart();
  }

  /* ---------------- request flow ---------------- */

  function sendMessage(text) {
    if (busy) return;

    var message = (text || elements.input.value).trim();
    if (!message) {
      elements.input.focus();
      return;
    }
    if (message.length > MAX_CHARS) {
      appendError({
        title: "Message is too long",
        summary: "Please keep messages under " + MAX_CHARS + " characters.",
      });
      return;
    }

    appendUserMessage(message);
    elements.input.value = "";
    updateCharCount();
    var typing = appendTyping();
    setBusy(true);
    setStatus("Running safety check…", null);

    var controller = new AbortController();
    var timeout = setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    fetch(CHAT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message }),
      signal: controller.signal,
    })
      .then(function (response) {
        return response.json().catch(function () {
          return {};
        }).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (result) {
        clearTimeout(timeout);
        typing.remove();
        setBusy(false);
        if (!result.ok) {
          renderResponse(result.data || {});
          return;
        }
        renderResponse(result.data || {});
      })
      .catch(function (err) {
        clearTimeout(timeout);
        typing.remove();
        setBusy(false);
        var aborted = err && err.name === "AbortError";
        appendError({
          title: "No response",
          summary: aborted
            ? "The assistant took too long to respond. Please try again."
            : "Could not reach the assistant. Please check your connection and try again.",
        });
      });
  }

  /* ---------------- session stats chart ---------------- */

  function initChart() {
    var canvas = $("safety-chart");
    if (!canvas || typeof Chart === "undefined") return;
    chart = new Chart(canvas.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: ["Educational", "Safety gate triggered", "Refused / no AI"],
        datasets: [
          {
            data: [stats.safe, stats.emergency, stats.other],
            backgroundColor: ["#0d9488", "#dc2626", "#94a3b8"],
            borderWidth: 0,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0f172a",
            padding: 10,
            cornerRadius: 8,
          },
        },
      },
    });
  }

  function updateChart() {
    if (!chart) return;
    chart.data.datasets[0].data = [stats.safe, stats.emergency, stats.other];
    chart.update();
  }

  /* ---------------- events ---------------- */

  elements.form.addEventListener("submit", function (e) {
    e.preventDefault();
    sendMessage();
  });

  elements.input.addEventListener("input", function () {
    updateCharCount();
    elements.input.style.height = "auto";
    elements.input.style.height = Math.min(elements.input.scrollHeight, 160) + "px";
  });

  elements.input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  elements.clear.addEventListener("click", function () {
    elements.window.textContent = "";
    stats = { safe: 0, emergency: 0, other: 0 };
    updateChart();
    setStatus("Waiting for a message", null);
    appendWelcome();
    elements.input.focus();
  });

  elements.suggestions.forEach(function (chip) {
    chip.addEventListener("click", function () {
      elements.input.value = chip.getAttribute("data-question") || "";
      updateCharCount();
      sendMessage();
    });
  });

  /* ---------------- init ---------------- */

  appendWelcome();
  initChart();
  updateCharCount();
})();
