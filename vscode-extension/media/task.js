// Tab chi tiết task: nội dung, trạng thái, bình luận, giao cho AI, lịch sử lượt chạy.
(() => {
  document.body.classList.add("panel");
  const root = document.getElementById("app");
  let s = null;
  let error = null;
  let pending = []; // ô nhập sẽ xoá khi thao tác vừa gửi thành công

  const section = (title, ...body) => [h("h2", { text: title }), ...body];

  function header(t) {
    const chips = [h("span", { class: "chip", text: PRIORITY[t.priority] || t.priority })];
    if (t.dueDate) chips.push(h("span", { class: `chip${isOverdue(t.dueDate) ? " err" : ""}`, text: `${isOverdue(t.dueDate) ? "Quá hạn" : "Hạn"} ${fmtDay(t.dueDate)}` }));
    if (t.storyPoints != null) chips.push(h("span", { class: "chip", text: `${t.storyPoints} điểm` }));
    if (t.sprint) chips.push(h("span", { class: "chip", text: `Sprint: ${t.sprint}` }));
    for (const l of t.labels) chips.push(h("span", { class: "chip", text: `#${l}` }));
    if (t.blocked) chips.push(h("span", { class: "chip err", title: t.blockedReason || "", text: `Bị chặn${t.blockedReason ? `: ${t.blockedReason}` : ""}` }));
    return h("div", null,
      h("div", { class: "spread" },
        h("span", { class: "muted", text: `${t.key} · ${t.type}${t.parent ? ` · thuộc ${t.parent.key}` : ""}` }),
        h("span", { class: "row" },
          h("button", { class: "secondary", text: "⟳ Tải lại", onclick: () => send("refresh") }),
          h("button", { class: "secondary", text: "Mở trên web ↗", onclick: () => send("openLink", { url: t.webUrl }) }))),
      h("h1", { text: t.title }),
      h("div", { class: "row" }, chips));
  }

  function requirementBanner(t) {
    const c = t.requirementChange;
    if (!c) return null;
    const lines = String(c.diff || "").split("\n").filter((l) => l !== "");
    return h("div", { class: "notice warn" },
      h("strong", { text: c.removed ? "Use case của task đã bị xoá khỏi đặc tả" : `Use case đã đổi: phiên bản ${c.fromVersion || "?"} → ${c.toVersion || "?"}` }),
      h("div", { class: "small", text: "Mở trên web để chọn giữ nguyên hoặc làm lại task." }),
      lines.length ? h("details", null, h("summary", { text: "Xem khác biệt" }),
        h("pre", { class: "diff" }, lines.slice(0, 300).map((l) => h("span", { class: l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : "ctx", text: l })))) : null);
  }

  function comments(t) {
    return section(`Bình luận (${t.comments.length})`,
      t.comments.length ? h("div", null, t.comments.map((c) => h("div", { class: "comment" },
        h("div", { class: "row" },
          h("span", { class: "avatar", "aria-hidden": "true", text: initials(c.author && c.author.name) }),
          h("span", { class: "who", text: (c.author && c.author.name) || "(không rõ)" }),
          h("span", { class: "muted small", text: `${fmtAgo(c.at)}${c.edited ? " · đã sửa" : ""}` })),
        h("div", { class: "md", html: c.html })))) : h("p", { class: "muted", text: "Chưa có bình luận." }),
      t.canComment ? h("div", null,
        draftInput("textarea", `comment:${t.id}`, { placeholder: "Viết bình luận… (Ctrl/⌘+Enter để gửi)", "aria-label": "Bình luận", maxlength: "5000",
          onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) postComment(t); } }),
        h("div", { class: "toolbar" }, h("button", { text: s.busy === "comment" ? "Đang gửi…" : "Gửi bình luận", disabled: !!s.busy, onclick: () => postComment(t) })))
        : h("p", { class: "muted small", text: "Bạn không có quyền bình luận trong dự án này." }));
  }

  function postComment(t) {
    const key = `comment:${t.id}`;
    const body = String(drafts[key] || "").trim();
    if (!body || s.busy) return;
    send("comment", { body });
    pending = [key];
  }

  function aiCard(t) {
    const active = t.activeRun;
    const key = `ai:${t.id}`;
    if (active) {
      return h("div", { class: `card ${active.status === "NEEDS_INFO" ? "attention" : "live"}`, id: "ai" },
        h("div", { class: "row" }, h("span", { class: `dot ${runDot(active.status)}` }), h("strong", { text: `AI: ${RUN_STATUS[active.status]}` })),
        active.question ? h("p", { class: "small", text: active.question }) : null,
        h("p", { class: "muted small", text: "Task đang có một lượt chạy chưa xong; mở để theo dõi, trả lời hoặc dừng." }),
        h("button", { class: "block", text: "Mở lượt chạy", onclick: () => send("openRun", { runId: active.id }) }));
    }
    const runNow = drafts[`${key}:now`] !== false;
    return h("div", { class: "card", id: "ai" },
      h("strong", { text: "✨ Giao cho AI" }),
      h("p", { class: "muted small", text: "Agent làm trên nhánh mới trong worktree riêng, chạy test và mở PR. Không merge, không đánh dấu task xong." }),
      h("label", { class: "field", for: "ai-ins", text: "Hướng dẫn thêm (tuỳ chọn)" }),
      draftInput("textarea", `${key}:ins`, { id: "ai-ins", placeholder: "Ví dụ: viết test cho API, giữ nguyên giao diện…", maxlength: "20000" }),
      h("label", { class: "field", for: "ai-budget", text: "Ngân sách tối đa (USD, để trống = mặc định)" }),
      draftInput("input", `${key}:budget`, { id: "ai-budget", type: "number", min: "0.1", max: "100", step: "0.5", placeholder: "5" }),
      h("label", { class: "check field" },
        h("input", { type: "checkbox", checked: runNow, onchange: (e) => { drafts[`${key}:now`] = e.target.checked; saveDrafts(); } }),
        s.engine === "claude-code" ? "Chạy ngay trên máy này (Claude Code của bạn)" : "Chạy ngay trên máy này"),
      h("div", { class: "toolbar" }, h("button", { class: "block", disabled: !!s.busy, text: s.busy === "ai" ? "Đang giao…" : "Giao cho AI",
        onclick: () => {
          send("runAi", { instructions: drafts[`${key}:ins`] || "", budgetUsd: Number(drafts[`${key}:budget`]) || null, runNow });
          pending = [`${key}:ins`, `${key}:budget`];
        } })));
  }

  function runs(t) {
    return h("div", { class: "card" },
      h("strong", { text: `Lượt chạy AI (${t.runs.length})` }),
      t.runs.length ? h("div", null, t.runs.map((r) => h("div", { class: "run-row", role: "button", tabindex: "0",
        onclick: () => send("openRun", { runId: r.id }), onkeydown: (e) => { if (e.key === "Enter") send("openRun", { runId: r.id }); } },
        h("span", { class: `dot ${runDot(r.status)}` }),
        h("span", { class: "t" }, `#${r.attempt} · ${RUN_STATUS[r.status] || r.status}`),
        h("span", { class: "muted small", text: fmtAgo(r.createdAt) })))) : h("p", { class: "muted small", text: "Chưa có." }));
  }

  function info(t) {
    const kv = [
      ["Trạng thái", t.canEdit
        ? h("select", { "aria-label": "Trạng thái", disabled: !!s.busy, onchange: (e) => send("setStatus", { status: e.target.value }) },
          s.statuses.map((o) => { const el = h("option", { value: o.value, text: o.label }); if (o.value === t.status) el.selected = true; return el; }))
        : TASK_STATUS[t.status] || t.status],
      ["Được giao", (t.assignee && t.assignee.name) || "—"],
      ["Người tạo", (t.reporter && t.reporter.name) || "—"],
      ["Use case", t.spec ? `${t.usecaseName || t.spec.usecaseId}${t.spec.version ? ` (v${t.spec.version})` : ""}` : "—"],
    ];
    return h("div", { class: "card" }, h("dl", { class: "kv" }, kv.map(([k, v]) => [h("dt", { text: k }), h("dd", null, v)])));
  }

  function build() {
    if (!s) return h("div", { class: "empty" }, error ? notice({ kind: "error", text: error }) : "Đang tải…");
    const t = s.task;
    const done = t.checklist.filter((c) => c.done).length;
    return h("div", null,
      header(t),
      notice(s.notice),
      error ? notice({ kind: "error", text: error }) : null,
      requirementBanner(t),
      h("div", { class: "layout" },
        h("div", null,
          section("Mô tả", t.descriptionHtml ? h("div", { class: "md", html: t.descriptionHtml }) : h("p", { class: "muted", text: "Chưa có mô tả." })),
          t.acceptanceHtml ? section("Tiêu chí chấp nhận", h("div", { class: "md", html: t.acceptanceHtml })) : null,
          t.children.length ? section(`Việc con (${t.children.filter((c) => c.status === "DONE").length}/${t.children.length})`,
            h("div", null, t.children.map((c) => h("div", { class: "run-row", role: "button", tabindex: "0", onclick: () => send("openTask", { issueId: c.id }) },
              h("span", { class: `dot ${c.status === "DONE" ? "ok" : c.status === "IN_PROGRESS" ? "run" : ""}` }),
              h("span", { class: "t" }, h("span", { class: "muted", text: `${c.key} ` }), c.title),
              h("span", { class: "muted small", text: TASK_STATUS[c.status] || c.status }))))) : null,
          t.checklist.length ? section(`Checklist (${done}/${t.checklist.length})`,
            h("ul", null, t.checklist.map((c) => h("li", { class: `check${c.done ? " done" : ""}`, text: `${c.done ? "☑" : "☐"} ${c.text}` })))) : null,
          comments(t)),
        h("div", { class: "side" }, info(t), aiCard(t), runs(t))));
  }

  function render() { rerender(root, build); }

  window.addEventListener("message", (e) => {
    const m = e.data || {};
    if (m.type === "state") {
      s = m; error = null;
      if (!m.busy && pending.length) { if (!m.notice || m.notice.kind !== "error") pending.forEach(clearDraft); pending = []; }
      render();
    }
    else if (m.type === "error") { error = m.message; render(); }
    else if (m.type === "focus" && m.target === "ai") {
      const go = () => { const el = document.getElementById("ai"); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); const ta = el.querySelector("textarea"); if (ta) ta.focus(); } };
      s ? go() : setTimeout(go, 400);
    }
  });
  send("ready");
})();
