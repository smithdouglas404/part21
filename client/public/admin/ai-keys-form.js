// Shared helpers for the AI key and usage pages. Plain script, no build step.
(function () {
  var labels = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google Gemini" };
  var $ = function (id) { return document.getElementById(id); };

  function show(el, cls, text) { el.className = "msg " + cls; el.textContent = text; }
  function clear(el) { el.className = "msg"; el.textContent = ""; }
  function money(v) { if (v == null) return "n/a"; var n = Number(v); return "$" + n.toFixed(n > 0 && n < 1 ? 4 : 2); }
  function stat(label, value) {
    var d = document.createElement("div"); d.className = "stat";
    var l = document.createElement("div"); l.className = "label"; l.textContent = label;
    var v = document.createElement("div"); v.className = "value"; v.textContent = value;
    d.appendChild(l); d.appendChild(v); return d;
  }
  function row(tbody, cells, numeric) {
    var tr = document.createElement("tr");
    cells.forEach(function (c, i) { var td = document.createElement("td"); td.textContent = c == null ? "" : String(c); if (numeric && numeric.indexOf(i) >= 0) td.className = "num"; tr.appendChild(td); });
    tbody.appendChild(tr); return tr;
  }
  async function call(url, method, body) {
    var res = await fetch(url, { method: method || "GET", cache: "no-store", credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    var data = await res.json().catch(function () { return {}; });
    if (res.status === 401) throw new Error("Your session has ended. Sign in again.");
    if (!res.ok || !data.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  // Key list + add form bound to the standard element ids on the page.
  function keyForm(opts) {
    var state = { models: {}, configs: [] };
    function renderModels() {
      var provider = $("provider").value, list = state.models[provider] || [], sel = $("model");
      sel.innerHTML = "";
      var placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = list.length ? "Choose a model" : "No models listed yet"; sel.appendChild(placeholder);
      list.forEach(function (m) { var o = document.createElement("option"); o.value = m.model; o.textContent = m.model; sel.appendChild(o); });
      // Pre-select the model this account already uses for the provider, if any.
      var current = state.configs.find(function (c) { return c.provider === provider && c.model; });
      if (current && list.some(function (m) { return m.model === current.model; })) sel.value = current.model;
      renderPrice();
    }
    function renderPrice() {
      var m = (state.models[$("provider").value] || []).find(function (x) { return x.model === $("model").value; });
      $("price").textContent = m ? "Price per 1M tokens: input " + money(m.inputPer1M) + ", output " + money(m.outputPer1M) : "";
    }
    function renderConfigs() {
      var box = $("configs"); box.innerHTML = "";
      if (!state.configs.length) { var p = document.createElement("p"); p.className = "muted"; p.textContent = opts.emptyText || "No key yet. AI features stay off until one is added below."; box.appendChild(p); return; }
      state.configs.forEach(function (c) {
        var line = document.createElement("div"); line.className = "config";
        var left = document.createElement("div");
        var t = document.createElement("strong"); t.textContent = labels[c.provider] || c.provider; left.appendChild(t);
        if (c.isDefault) { var b = document.createElement("span"); b.className = "badge"; b.textContent = "In use"; left.appendChild(b); }
        var sub = document.createElement("div"); sub.className = "muted"; sub.textContent = (c.model || "router-selected model") + " · key " + (c.keySaved ? "saved" : "missing"); left.appendChild(sub);
        line.appendChild(left);
        if (!c.isDefault) {
          var btn = document.createElement("button"); btn.className = "secondary"; btn.type = "button"; btn.textContent = "Use this key";
          btn.addEventListener("click", function () { act(opts.base + "/" + encodeURIComponent(c.id) + "/default", {}, btn); });
          line.appendChild(btn);
        }
        box.appendChild(line);
      });
    }
    function apply(data) {
      state.models = data.models || {}; state.configs = data.configs || [];
      renderConfigs(); renderModels();
      if (opts.onData) opts.onData(data);
    }
    async function act(url, body, button) {
      button.disabled = true; clear($("formMsg"));
      try { apply(await call(url, "POST", body)); return true; }
      catch (e) { show($("formMsg"), "error", e.message); return false; }
      finally { button.disabled = false; }
    }
    $("provider").addEventListener("change", renderModels);
    $("model").addEventListener("change", renderPrice);
    $("form").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var apiKey = $("apiKey").value.trim();
      if (!apiKey) return show($("formMsg"), "error", "Paste the API key.");
      if (!$("model").value) return show($("formMsg"), "error", "Choose a model.");
      var ok = await act(opts.base, { provider: $("provider").value, apiKey: apiKey, model: $("model").value, makeDefault: $("makeDefault").checked }, $("saveBtn"));
      if (ok) { $("apiKey").value = ""; show($("formMsg"), "ok", "Saved. The key is stored encrypted in Nasiko. Use the test button to confirm it works."); }
    });
    return {
      load: async function () {
        try { apply(await call(opts.base)); }
        catch (e) { show($("pageError"), "error", e.message); }
      },
      apply: apply,
    };
  }

  function testButton(button, msg, url) {
    button.addEventListener("click", async function () {
      button.disabled = true; show(msg, "ok", "Calling the model through Nasiko…");
      try {
        var data = await call(url, "POST", {});
        var u = data.usage || {}; var tokens = u.total_tokens || ((u.prompt_tokens || 0) + (u.completion_tokens || 0));
        show(msg, "ok", "Working. " + (data.model || "The model") + " replied “" + String(data.reply || "").trim() + "” in " + data.ms + " ms" + (tokens ? ", " + tokens + " tokens." : "."));
      } catch (e) { show(msg, "error", e.message); }
      finally { button.disabled = false; }
    });
  }

  window.AiPages = { show: show, clear: clear, money: money, stat: stat, row: row, call: call, keyForm: keyForm, testButton: testButton, labels: labels };
})();
