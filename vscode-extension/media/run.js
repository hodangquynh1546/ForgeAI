// Tab theo dõi một lượt chạy AI: trạng thái + điều khiển, kết quả (PR, CI, test, file đổi), luồng trực tiếp (khi agent
// chạy trên máy này) và dòng thời gian từ Lõi.
(() => {
  document.body.classList.add("panel");
  const root = document.getElementById("app");
  const ui = Object.assign({ tab: null }, (vscode.getState() || {}).ui);
  let s = null;
  let error = null;
  let pending = [];
  let liveEvents = []; // luồng trực tiếp (đồng bộ toàn bộ khi có "state", nối thêm khi có "live")
  let follow = true; // tự cuộn theo sự kiện mới khi đang ở cuối trang
  const opened = new Map(); // mục <details> người dùng đã mở/đóng (giữ qua các lần vẽ lại)
  const details = (key, defaultOpen, cls, ...kids) => h("details", {
    class: cls, open: opened.has(key) ? opened.get(key) : defaultOpen,
    ontoggle: (e) => opened.set(key, e.target.open),
  }, ...kids);

  const TOOL_ICON = { Read: "📖", Edit: "✏️", MultiEdit: "✏️", Write: "📝", Bash: "⌨️", Glob: "🔎", Grep: "🔎", LS: "📂", TodoWrite: "🗒️", NotebookEdit: "✏️" };
  const LEVEL_ICON = { git: "🌿", test: "🧪", warning: "⚠️", info: "ℹ️", pr: "🔗", error: "⛔", status: "●" };

  const stat = (label, value, title, id) => h("div", { class: "stat", title }, h("div", { class: "v", id, text: value }), h("div", { class: "l", text: label }));
  const elapsed = (r) => {
    const start = r.startedAt || r.createdAt;
    const end = r.finishedAt || (ACTIVE.includes(r.status) ? null : r.updatedAt);
    return fmtDuration((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime());
  };

  function stats(r) {
    const start = r.startedAt || r.createdAt;
    const res = r.result || {};
    const t = res.tests;
    const live = liveEvents.filter((e) => e.kind === "result").pop();
    return h("div", { class: "stats" },
      stat("Thời gian", elapsed(r), `Bắt đầu ${fmtDate(start)}`, "elapsed"),
      stat("Chi phí", money(res.cost_usd || (live && live.costUsd) || 0), r.budgetUsd ? `Ngân sách ${money(r.budgetUsd)}` : "Tính theo Cổng AI khi lượt chạy kết thúc"),
      stat("Lượt agent", String(res.turns || (live && live.turns) || 0)),
      stat("File đổi", String((res.files_changed || []).length)),
      t ? stat("Test", t.ok ? `Đạt${t.passed != null ? ` ${t.passed}` : ""}` : `Hỏng${t.failed != null ? ` ${t.failed}` : ""}`, t.command || "") : null);
  }

  function actions(r) {
    const busy = !!s.busy;
    const b = (label, type, cls, extra) => h("button", { class: cls || "", disabled: busy, text: s.busy === type ? "…" : label, onclick: () => send(type, extra || {}) });
    const running = s.live && s.live.running;
    const out = [];
    if (running || ["CLAIMED", "RUNNING", "PUSHING"].includes(r.status)) out.push(b("■ Dừng", "stop", "danger"));
    if (r.status === "QUEUED") {
      out.push(h("button", { disabled: busy || s.otherRunning || !s.hasFolder, title: s.hasFolder ? "" : "Mở thư mục kho mã trước", text: "▶ Chạy ngay trên máy này", onclick: () => send("runNow") }));
      out.push(b("Huỷ", "cancel", "secondary"));
    }
    if (r.status === "NEEDS_INFO") out.push(b("Huỷ lượt chạy", "cancel", "secondary"));
    if (r.status === "ERROR") out.push(b("↻ Chạy lại", "retry", "", { runNow: true }), b("Huỷ", "cancel", "secondary"));
    if (r.pr && r.pr.url) out.push(h("button", { class: "secondary", text: `Mở PR #${r.pr.number || ""} ↗`, onclick: () => send("openLink", { url: r.pr.url }) }));
    if ((r.result && (r.result.files_changed || []).length) || r.pr) out.push(h("button", { class: "secondary", disabled: !s.hasFolder, text: "Xem thay đổi", onclick: () => send("showDiff") }));
    out.push(h("button", { class: "secondary", text: "Mở task", onclick: () => send("openTask") }));
    return h("div", { class: "toolbar" }, out);
  }

  function questionCard(r) {
    if (r.status !== "NEEDS_INFO") return null;
    const key = `answer:${r.id}`;
    const submit = () => { const text = String(drafts[key] || "").trim(); if (text && !s.busy) { send("answer", { text, runNow: true }); pending = [key]; } };
    return h("div", { class: "card attention" },
      h("strong", { text: "🙋 Agent cần bạn trả lời" }),
      h("p", { class: "md", text: r.question || "" }),
      draftInput("textarea", key, { placeholder: "Câu trả lời của bạn… (Ctrl/⌘+Enter để gửi)", "aria-label": "Câu trả lời", maxlength: "4000",
        onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); } }),
      h("div", { class: "toolbar" }, h("button", { disabled: !!s.busy, text: s.busy === "answer" ? "Đang gửi…" : "Gửi và chạy tiếp trên máy này", onclick: submit })),
      h("p", { class: "muted small", text: "Agent chạy tiếp đúng phiên cũ (giữ phần đã làm) nếu worktree còn trên máy này." }));
  }

  function followUpCard(r) {
    if (r.status !== "PR_OPEN") return null;
    const key = `follow:${r.id}`;
    return details(`follow:${r.id}`, false, "card",
      h("summary", { text: "Yêu cầu AI sửa tiếp trên cùng PR…" }),
      draftInput("textarea", key, { placeholder: "Cần sửa gì? Ví dụ: đổi tên hàm theo góp ý review, thêm test biên…", "aria-label": "Yêu cầu sửa tiếp" }),
      h("div", { class: "toolbar" }, h("button", { disabled: !!s.busy, text: "Tạo lượt chạy sửa tiếp", onclick: () => {
        const text = String(drafts[key] || "").trim();
        if (text) { send("followUp", { text, runNow: true }); pending = [key]; }
      } })));
  }

  function resultCards(r) {
    const res = r.result || {};
    const out = [];
    if (r.status === "ERROR" && r.error) out.push(h("div", { class: "notice error", role: "alert" }, h("strong", { text: "Lỗi: " }), r.error));
    if (r.pr && r.pr.url) {
      const ci = r.ci && r.ci.status ? (r.ci.status === "completed" ? (r.ci.conclusion === "success" ? ["ok", "CI đạt"] : ["err", `CI ${r.ci.conclusion || "lỗi"}`]) : ["info", "CI đang chạy"]) : null;
      const review = r.pr.review_state === "approved" ? ["ok", "Review: đồng ý"] : r.pr.review_state === "changes_requested" ? ["hot", "Review: yêu cầu sửa"] : null;
      out.push(h("div", { class: "row" },
        h("a", { "data-link": r.pr.url, href: r.pr.url, text: `PR #${r.pr.number || ""}` }),
        h("span", { class: "chip", text: r.pr.state || "open" }),
        ci ? h("span", { class: `chip ${ci[0]}`, text: ci[1] }) : null,
        ci && r.ci.url ? h("a", { "data-link": r.ci.url, href: r.ci.url, class: "small", text: "chi tiết CI" }) : null,
        review ? h("span", { class: `chip ${review[0]}`, text: review[1] }) : null));
    }
    if (s.run.summaryHtml) out.push(h("h2", { text: "Tóm tắt của agent" }), h("div", { class: "md card", html: s.run.summaryHtml }));
    const files = res.files_changed || [];
    if (files.length) {
      out.push(h("h2", { text: `File đã đổi (${files.length})` }),
        h("ul", { class: "files" }, files.slice(0, 200).map((f) => h("li", { role: "button", tabindex: "0", title: "Xem diff của file này", text: f,
          onclick: () => send("showDiff", { file: f }), onkeydown: (e) => { if (e.key === "Enter") send("showDiff", { file: f }); } }))));
    }
    if (res.tests && res.tests.output) out.push(details("tests", false, null, h("summary", { text: "Kết quả test" }), h("pre", { class: "result-text", text: String(res.tests.output).slice(-6000) })));
    return out;
  }

  /* ---------- luồng trực tiếp ---------- */
  const when = (at) => h("span", { class: "when", text: fmtDate(new Date(at).toISOString()).slice(6) });

  function diffBlock(lines, truncated) {
    return h("pre", { class: "diff" },
      lines.map((l) => h("span", { class: l.op === "+" ? "add" : l.op === "-" ? "del" : "ctx", text: `${l.op === " " ? " " : l.op} ${l.text}` })),
      truncated ? h("span", { class: "ctx", text: "… (rút gọn)" }) : null);
  }

  function liveStream(events) {
    const results = new Map();
    for (const e of events) if (e.kind === "tool_result") results.set(e.id, e);
    const out = [];
    for (const e of events) {
      if (e.kind === "session") out.push(h("div", { class: "ev muted small" }, `▶ Bắt đầu phiên agent${e.model ? ` · ${e.model}` : ""}`, when(e.at)));
      else if (e.kind === "text") out.push(h("div", { class: "ev text" }, e.text, when(e.at)));
      else if (e.kind === "tool") {
        const res = results.get(e.id);
        const body = [];
        if (e.command) body.push(h("pre", { text: `$ ${e.command}` }));
        if (e.diff && e.diff.length) body.push(e.name === "TodoWrite" ? h("pre", { text: e.diff[0].text }) : diffBlock(e.diff, e.truncated));
        if (res && res.text && (res.error || e.name === "Bash")) body.push(h("pre", { class: "result-text", text: res.text }));
        const summary = h("summary", null, h("span", { class: "ic", "aria-hidden": "true" }, TOOL_ICON[e.name] || "🔧"), h("span", { class: "name", text: e.title }),
          res ? (res.error ? h("span", { class: "chip err", text: "lỗi" }) : null) : h("span", { class: "muted small", text: " …" }), when(e.at));
        const open = !!(res && res.error) || e.name === "TodoWrite" || (!!e.diff && e.diff.length <= 40 && e.name !== "Write");
        out.push(h("div", { class: `ev tool${res && res.error ? " fail" : ""}` }, body.length ? details(`tool:${e.id || e.at}`, open, null, summary, body) : h("div", null, Array.from(summary.childNodes))));
      } else if (e.kind === "denied") out.push(h("div", { class: "ev denied" }, h("span", { class: "ic", "aria-hidden": "true" }, "⛔"), `Bị chặn ${e.tool}: ${e.reason}`, when(e.at)));
      else if (e.kind === "log") out.push(h("div", { class: `ev lvl-${e.level}` }, h("span", { class: "ic", "aria-hidden": "true" }, LEVEL_ICON[e.level] || "•"), e.text, when(e.at)));
      else if (e.kind === "result") out.push(h("div", { class: "ev result" }, `${e.ok ? "✅ Agent xong" : `⏹ Agent dừng (${e.subtype})`} · ${e.turns} lượt · ${money(e.costUsd)}`, when(e.at)));
    }
    if (s.live && s.live.running) out.push(h("div", { class: "ev muted" }, h("span", { class: "dot run" }), " Agent đang làm…"));
    return out.length ? h("div", { class: "stream" }, out) : h("div", { class: "empty", text: "Đang chuẩn bị worktree…" });
  }

  function timeline(r) {
    const evs = r.events || [];
    if (!evs.length) return h("div", { class: "empty", text: "Chưa có sự kiện." });
    return h("div", { class: "stream" }, evs.map((e) => h("div", { class: `ev ${e.type === "status" ? "status" : `lvl-${e.type}`}` },
      e.type === "status" ? h("strong", { text: e.message }) : e.message,
      h("span", { class: "when", text: fmtDate(e.at) }))));
  }

  function build() {
    if (!s) return h("div", { class: "empty" }, error ? notice({ kind: "error", text: error }) : "Đang tải…");
    const r = s.run;
    const hasLive = !!(s.live && (s.live.running || liveEvents.length));
    const tab = ui.tab === "timeline" || !hasLive ? "timeline" : "live";
    return h("div", null,
      h("div", { class: "spread" },
        h("span", { class: "muted" }, `Lượt chạy AI · lần thử #${r.attempt} · `, h("code", { text: r.branch })),
        h("button", { class: "secondary", text: "⟳", title: "Tải lại", "aria-label": "Tải lại", onclick: () => send("refresh") })),
      h("h1", null, h("span", { class: "muted", text: `${r.task.key || ""} ` }), r.task.title),
      h("div", { class: "row" },
        h("span", { class: `dot ${runDot(r.status)}` }),
        h("strong", { text: RUN_STATUS[r.status] || r.status }),
        s.live && s.live.running ? h("span", { class: "chip info", text: "đang chạy trên máy này" }) : null,
        r.instructions ? h("span", { class: "chip", title: r.instructions, text: "có hướng dẫn thêm" }) : null),
      notice(s.notice),
      error ? notice({ kind: "error", text: error }) : null,
      stats(r),
      actions(r),
      questionCard(r),
      resultCards(r),
      followUpCard(r),
      h("div", { class: "tabs", role: "tablist" },
        hasLive ? h("button", { role: "tab", "aria-selected": String(tab === "live"), class: tab === "live" ? "on" : "", text: "Trực tiếp", onclick: () => { ui.tab = "live"; saveDrafts({ ui }); render(); } }) : null,
        h("button", { role: "tab", "aria-selected": String(tab === "timeline"), class: tab === "timeline" ? "on" : "", text: "Dòng thời gian", onclick: () => { ui.tab = "timeline"; saveDrafts({ ui }); render(); } })),
      tab === "live" ? liveStream(liveEvents) : timeline(r));
  }

  function render() {
    follow = window.innerHeight + window.scrollY >= document.body.scrollHeight - 40;
    rerender(root, build);
    if (follow && s && s.live && s.live.running && ui.tab !== "timeline") window.scrollTo(0, document.body.scrollHeight);
  }

  // sự kiện trực tiếp đến dồn dập: gộp vẽ lại tối đa ~6 lần/giây
  let queued = false;
  const soon = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; render(); }, 150); } };
  // đồng hồ thời gian chạy
  setInterval(() => {
    const el = document.getElementById("elapsed");
    if (el && s && ACTIVE.includes(s.run.status)) el.textContent = elapsed(s.run);
  }, 1000);

  window.addEventListener("message", (e) => {
    const m = e.data || {};
    if (m.type === "state") {
      s = m; error = null;
      if (m.live && m.live.events) liveEvents = m.live.events; // null = đã có, chỉ nối thêm qua "live"
      else if (!m.live) liveEvents = [];
      if (!m.busy && pending.length) { if (!m.notice || m.notice.kind !== "error") pending.forEach(clearDraft); pending = []; }
      render();
    } else if (m.type === "live") {
      liveEvents.push(m.event);
      if (liveEvents.length > 2000) liveEvents.splice(0, liveEvents.length - 2000);
      soon();
    } else if (m.type === "error") { error = m.message; render(); }
  });
  send("ready");
})();
