// Thanh bên ForgeAI: việc của tôi (thẻ, lọc), agent đang chạy trên máy, lượt chạy gần đây.
(() => {
  const root = document.getElementById("app");
  const saved = vscode.getState() || {};
  const ui = Object.assign({ q: "", project: "", status: "", showRuns: true }, saved.ui);
  let s = null;

  const remember = () => saveDrafts({ ui });

  function runsByTask() {
    const m = new Map();
    for (const r of s.runs || []) if (!m.has(r.task.work_issue_id)) m.set(r.task.work_issue_id, r); // mới nhất trước
    return m;
  }

  function taskCard(project, t, lastRun) {
    const chips = [h("span", { class: "chip status", text: TASK_STATUS[t.status] || t.status })];
    if (t.priority === "CRITICAL" || t.priority === "HIGH") chips.push(h("span", { class: "chip hot", text: PRIORITY[t.priority] }));
    if (t.dueDate) chips.push(h("span", { class: `chip${isOverdue(t.dueDate) ? " err" : ""}`, text: `${isOverdue(t.dueDate) ? "Quá hạn" : "Hạn"} ${fmtDay(t.dueDate)}` }));
    if (t.storyPoints != null) chips.push(h("span", { class: "chip", text: `${t.storyPoints} điểm` }));
    if (t.sprint) chips.push(h("span", { class: "chip", text: t.sprint }));
    if (t.blocked) chips.push(h("span", { class: "chip err", text: "Bị chặn" }));
    if (t.requirementChanged) chips.push(h("span", { class: "chip warn", text: "Yêu cầu đổi" }));
    if (lastRun && (ACTIVE.includes(lastRun.status) || lastRun.status === "PR_OPEN")) {
      chips.push(h("span", { class: `chip ${runChipClass(lastRun.status)}`, title: "Lượt chạy AI gần nhất", text: `AI: ${RUN_STATUS[lastRun.status]}` }));
    }
    const open = () => send("openTask", { projectId: project.projectId, issueId: t.id });
    return h("div", {
      class: `card click task-card${lastRun && lastRun.status === "NEEDS_INFO" ? " attention" : ""}`, tabindex: "0", role: "button",
      "aria-label": `${t.key} ${t.title}`,
      onclick: open, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } },
    },
      h("div", { class: "spread" },
        h("span", { class: "key", text: t.key }),
        h("span", { class: "actions" },
          h("button", { class: "ghost small", title: "Giao cho AI", "aria-label": `Giao ${t.key} cho AI`, text: "✨ AI",
            onclick: (e) => { e.stopPropagation(); send("openTask", { projectId: project.projectId, issueId: t.id, focus: "ai" }); } }))),
      h("div", { class: "title", text: t.title }),
      h("div", { class: "row" }, chips));
  }

  function liveCard() {
    const l = s.live;
    if (!l) return null;
    const last = l.last;
    const what = !last ? "Đang chuẩn bị…" : last.kind === "tool" ? last.title : last.kind === "text" ? last.text : last.kind === "log" ? last.text : "";
    return h("div", { class: "card click live", onclick: () => send("openRun", { runId: l.runId }), role: "button", tabindex: "0" },
      h("div", { class: "row" }, h("span", { class: "dot run" }), h("strong", { text: "Agent đang chạy trên máy này" })),
      h("div", { class: "small", text: `${l.taskKey || ""} ${l.title}`.trim() }),
      what ? h("div", { class: "small muted", text: String(what).split("\n")[0].slice(0, 140) }) : null,
      h("a", { text: "Xem trực tiếp →" }));
  }

  function attention() {
    const ask = (s.runs || []).filter((r) => r.status === "NEEDS_INFO" || r.status === "ERROR").slice(0, 3);
    return ask.map((r) => h("div", { class: `card click ${r.status === "NEEDS_INFO" ? "attention" : ""}`, onclick: () => send("openRun", { runId: r.id }), role: "button", tabindex: "0" },
      h("div", { class: "row" }, h("span", { class: `dot ${runDot(r.status)}` }), h("strong", { text: r.status === "NEEDS_INFO" ? "Agent cần bạn trả lời" : "Lượt chạy AI bị lỗi" })),
      h("div", { class: "small", text: `${r.task.key || ""} ${r.task.title}`.trim() }),
      h("div", { class: "small muted", text: String(r.question || r.error || "").slice(0, 160) })));
  }

  function filters(projects) {
    const statuses = [["", "Tất cả"], ["IN_PROGRESS", "Đang làm"], ["TO_DO", "Cần làm"], ["CODE_REVIEW", "Review"], ["TESTING", "Kiểm thử"]];
    return h("div", { class: "filters" },
      h("input", { type: "search", placeholder: "Tìm theo mã hoặc tên…", "aria-label": "Tìm việc", value: ui.q, "data-keep": "q",
        oninput: (e) => { ui.q = e.target.value; remember(); render(); } }),
      projects.length > 1 ? h("select", { "aria-label": "Dự án", onchange: (e) => { ui.project = e.target.value; remember(); render(); } },
        h("option", { value: "", text: "Mọi dự án" }),
        projects.map((p) => { const o = h("option", { value: p.projectId, text: `${p.projectName} (${p.tasks.length})` }); if (p.projectId === ui.project) o.selected = true; return o; })) : null,
      h("div", { class: "row", role: "group", "aria-label": "Lọc theo trạng thái" }, statuses.map(([v, label]) =>
        h("span", { class: `chip filter${ui.status === v ? " on" : ""}`, role: "button", tabindex: "0", "aria-pressed": String(ui.status === v), text: label,
          onclick: () => { ui.status = v; remember(); render(); }, onkeydown: (e) => { if (e.key === "Enter") { ui.status = v; remember(); render(); } } }))));
  }

  function taskList() {
    const projects = s.projects || [];
    if (!projects.length) return [filters(projects), h("div", { class: "empty", text: "Không có việc nào chưa xong được giao cho bạn." })];
    const q = ui.q.trim().toLowerCase();
    const byTask = runsByTask();
    const groups = projects
      .filter((p) => !ui.project || p.projectId === ui.project)
      .map((p) => ({ p, tasks: p.tasks.filter((t) => (!ui.status || t.status === ui.status) && (!q || `${t.key} ${t.title}`.toLowerCase().includes(q))) }))
      .filter((g) => g.tasks.length);
    return [
      filters(projects),
      groups.length ? groups.map((g) => [
        h("div", { class: "group-title" }, h("span", { text: g.p.projectName }), h("span", { class: "muted small", text: `${g.tasks.length} việc` })),
        g.tasks.map((t) => taskCard(g.p, t, byTask.get(t.id))),
      ]) : h("div", { class: "empty", text: "Không có việc khớp bộ lọc." }),
    ];
  }

  function recentRuns() {
    const runs = s.runs || [];
    if (!runs.length) return null;
    return [
      h("div", { class: "group-title" },
        h("button", { class: "ghost", "aria-expanded": String(ui.showRuns), text: `${ui.showRuns ? "▾" : "▸"} Lượt chạy AI gần đây`, onclick: () => { ui.showRuns = !ui.showRuns; remember(); render(); } }),
        h("span", { class: "muted small", text: String(runs.length) })),
      ui.showRuns ? runs.map((r) => h("div", { class: "run-row", role: "button", tabindex: "0", title: RUN_STATUS[r.status] || r.status,
        onclick: () => send("openRun", { runId: r.id }), onkeydown: (e) => { if (e.key === "Enter") send("openRun", { runId: r.id }); } },
        h("span", { class: `dot ${runDot(r.status)}` }),
        h("span", { class: "t" }, h("span", { class: "muted", text: `${r.task.key || ""} ` }), r.task.title),
        h("span", { class: "muted small", text: fmtAgo(r.createdAt) }))) : null,
    ];
  }

  function build() {
    if (!s.signedIn) {
      return h("div", null,
        h("div", { class: "card" },
          h("p", { text: "Đăng nhập ForgeAI để xem việc được giao, giao task cho AI và theo dõi agent chạy ngay trong VS Code." }),
          h("button", { class: "block", text: "Đăng nhập ForgeAI", onclick: () => send("signIn") })),
        s.error ? notice({ kind: "error", text: s.error }) : null);
    }
    return h("div", null,
      h("div", { class: "side-head spread small muted" },
        h("span", { title: "Thư mục đang mở: agent chạy trong kho này" }, s.folder ? `📁 ${s.folder}` : "Chưa mở thư mục kho mã"),
        h("span", { class: "row" },
          h("span", { class: "chip", title: "Cách agent gọi Claude (đổi trong Cài đặt)", text: s.engine === "claude-code" ? "Claude Code" : "Cổng AI" }),
          h("button", { class: "ghost", title: "Cài đặt ForgeAI", "aria-label": "Cài đặt ForgeAI", text: "⚙", onclick: () => send("settings") }))),
      s.error ? notice({ kind: "error", text: `Không tải được: ${s.error}` }) : null,
      liveCard(),
      attention(),
      s.projects === null ? h("div", { class: "empty", text: "Đang tải…" }) : taskList(),
      recentRuns(),
      s.loadedAt ? h("div", { class: "muted small", text: `Cập nhật ${fmtAgo(new Date(s.loadedAt).toISOString())}` }) : null,
      h("div", { class: "foot" },
        h("button", { class: "grow", text: s.live ? "Agent đang chạy…" : "▶ Nhận task AI đang chờ", disabled: !!s.live || !s.folder,
          title: s.folder ? "Nhận lượt chạy AI đang chờ của bạn và chạy trên máy này" : "Mở thư mục kho mã trước", onclick: () => send("runNext") }),
        h("button", { class: "secondary", title: "Làm mới", "aria-label": "Làm mới", text: s.loading ? "…" : "⟳", onclick: () => send("refresh") })));
  }

  function render() { if (s) rerender(root, build); }

  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "state") { s = e.data; render(); }
  });
  send("ready");
})();
