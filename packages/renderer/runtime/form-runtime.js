/*!
 * YourCMS form runtime — platform-owned trusted code (no user JavaScript).
 *
 * Progressive enhancement for rendered form blocks: intercepts submit,
 * POSTs JSON to the baked-in action URL, and renders inline success /
 * per-field errors. Without this script the native urlencoded POST fallback
 * works (303 redirect to the safe relative redirectUrl, or a thank-you page).
 *
 * Modes:
 *  - Live form (action present): real submission, rate-limit aware.
 *  - Preview form (data-yc-form-preview, builder canvas / tokened previews):
 *    never submits — shows a "preview only" notice.
 *
 * Exposes window.YCFormRuntime = { version, bind(root) } so the builder canvas
 * can re-bind after replacing iframe content (same contract as the animation
 * runtime). Error responses follow the API envelope: { error: { code,
 * message, details: { errors: [{ key, message }] } } }.
 */
(function () {
  "use strict";

  function notice(form, message, kind) {
    var el = form.querySelector(".yc-form-notice");
    if (!el) return;
    el.textContent = message;
    el.className = "yc-form-notice yc-form-notice-" + (kind === "success" ? "success" : "error");
    el.hidden = false;
  }

  function clearMessages(form) {
    form.querySelectorAll(".yc-field-error").forEach(function (span) {
      span.textContent = "";
      span.hidden = true;
    });
    var el = form.querySelector(".yc-form-notice");
    if (el) {
      el.textContent = "";
      el.hidden = true;
    }
  }

  function fieldError(form, key, message) {
    var selector = '.yc-field-error[data-for="' + (window.CSS && CSS.escape ? CSS.escape(key) : String(key).replace(/"/g, '\\"')) + '"]';
    var span = form.querySelector(selector);
    if (!span) return false;
    span.textContent = message;
    span.hidden = false;
    return true;
  }

  function collect(form) {
    var data = {};
    var elements = form.elements;
    for (var i = 0; i < elements.length; i += 1) {
      var el = elements[i];
      if (!el.name || el.type === "submit" || el.type === "button" || el.type === "reset" || el.type === "image") continue;
      if (el.type === "checkbox") {
        data[el.name] = el.checked;
        continue;
      }
      if (el.type === "radio") {
        if (el.checked) data[el.name] = el.value;
        else if (!(el.name in data)) data[el.name] = "";
        continue;
      }
      data[el.name] = el.value;
    }
    return data;
  }

  function showSuccess(form, payload) {
    var fields = form.querySelector(".yc-form-fields");
    var button = form.querySelector('button[type="submit"]');
    var honeypot = form.querySelector(".yc-form-hp");
    if (fields) fields.hidden = true;
    if (button) button.hidden = true;
    if (honeypot) honeypot.hidden = true;
    var message =
      (payload && payload.successMessage) ||
      (form.querySelector(".yc-form-success") || {}).textContent ||
      "Thanks! Your message was sent.";
    notice(form, message, "success");
    var redirect = payload && payload.redirect;
    // Safe relative redirects only (server validates too; re-checked here).
    if (typeof redirect === "string" && /^\/(?!\/)/.test(redirect)) {
      window.setTimeout(function () {
        window.location.assign(redirect);
      }, 600);
    }
  }

  function errorPayload(payload) {
    return (payload && payload.error) || payload || {};
  }

  function onSubmit(event) {
    var form = event.currentTarget;
    if (form.hasAttribute("data-yc-form-preview")) {
      event.preventDefault();
      notice(form, "Preview only — publish the form to accept submissions.", "error");
      return;
    }
    var action = form.getAttribute("action");
    if (!action) return; // no action: let the native fallback proceed
    event.preventDefault();
    clearMessages(form);
    var data = collect(form);
    fetch(action, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ data: data }),
    })
      .then(function (response) {
        return response.json().catch(function () {
          return null;
        }).then(function (payload) {
          return { status: response.status, payload: payload };
        });
      })
      .then(function (result) {
        var payload = result.payload;
        var envelope = errorPayload(payload);
        if (result.status >= 200 && result.status < 300 && payload && payload.ok) {
          showSuccess(form, payload);
          return;
        }
        if (result.status === 400 && envelope.details && Array.isArray(envelope.details.errors)) {
          envelope.details.errors.forEach(function (error) {
            if (error && error.key) fieldError(form, error.key, error.message || "Invalid value");
          });
        }
        notice(
          form,
          envelope.message ||
            (result.status === 429 ? "Too many submissions — please try again later." : "Submission failed. Please try again."),
          "error",
        );
      })
      .catch(function () {
        notice(form, "Network error — please check your connection and try again.", "error");
      });
  }

  function bind(root) {
    var scope = root || document;
    var forms = scope.querySelectorAll("form[data-yc-form-runtime]");
    forms.forEach(function (form) {
      if (form.__ycFormBound) return;
      form.__ycFormBound = true;
      form.addEventListener("submit", onSubmit);
    });
  }

  window.YCFormRuntime = { version: "1.0.0", bind: bind };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      bind(document);
    });
  } else {
    bind(document);
  }
})();