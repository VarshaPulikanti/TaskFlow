const h = React.createElement,
  { useState: S, useEffect: E } = React;
function App() {
  const [token, T] = S(sessionStorage.getItem("token") || ""),
    [email, M] = S(""),
    [password, P] = S(""),
    [error, X] = S(""),
    [jobs, J] = S([]),
    [workers, W] = S([]),
    [schedules, Q] = S([]),
    [stats, B] = S({}),
    [search, F] = S(""),
    [filter, G] = S("all"),
    [type, Y] = S("invoice"),
    [payload, V] = S(
      '{"customer":"Demo","items":[{"name":"Book","quantity":2,"unitPriceCents":15000}]}',
    ),
    [priority, I] = S(1),
    [delay, D] = S(0),
    [retries, R] = S(3),
    [cron, C] = S("*/5 * * * *"),
    [history, H] = S(null);
  async function api(path, method = "GET", body) {
    const r = await fetch("/api/" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "Request failed");
    return data;
  }
  async function refresh() {
    try {
      const [j, w, q, b] = await Promise.all(
        ["jobs", "workers", "schedules", "stats"].map((p) => api(p)),
      );
      J(j);
      W(w);
      Q(q);
      B(b);
    } catch (e) {
      X(e.message);
    }
  }
  E(() => {
    if (!token) return;
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [token]);
  async function action(fn) {
    try {
      X("");
      await fn();
      if (token) await refresh();
    } catch (e) {
      X(e.message);
    }
  }
  const input = (label, value, set, kind = "text") =>
    h(
      "label",
      null,
      label,
      h("input", { type: kind, value, onChange: (e) => set(e.target.value) }),
    );
  const button = (text, fn) => h("button", { onClick: fn }, text);
  const table = (heads, rows) =>
    h(
      "div",
      { className: "scroll" },
      h(
        "table",
        null,
        h(
          "thead",
          null,
          h(
            "tr",
            null,
            heads.map((x) => h("th", { key: x }, x)),
          ),
        ),
        h(
          "tbody",
          null,
          rows.map((r, i) =>
            h(
              "tr",
              { key: i },
              r.map((v, k) => h("td", { key: k }, v)),
            ),
          ),
        ),
      ),
    );
  if (!token)
    return h(
      "main",
      { className: "login" },
      h("h1", null, "TaskFlow"),
      h("p", null, "Background job operations"),
      input("Email", email, M, "email"),
      input("Password", password, P, "password"),
      ...["login", "register"].map((mode) =>
        button(mode, () =>
          action(async () => {
            const r = await api("auth/" + mode, "POST", { email, password });
            sessionStorage.setItem("token", r.token);
            T(r.token);
          }),
        ),
      ),
      h("p", { className: "error" }, error),
    );
  const spec = () => ({
    type,
    payload: JSON.parse(payload),
    priority: Number(priority),
    delay: Number(delay) * 1000,
    retries: Number(retries),
  });
  return h(
    "main",
    null,
    h(
      "header",
      null,
      h(
        "div",
        null,
        h("small", null, "OPERATIONS / JOB QUEUE"),
        h("h1", null, "TaskFlow"),
      ),
      button("Sign out", () => {
        sessionStorage.removeItem("token");
        T("");
        H(null);
        X("");
        J([]);
        W([]);
        Q([]);
        B({});
      }),
    ),
    h("p", { className: "error" }, error),
    h(
      "div",
      { className: "metrics" },
      ...[
        "waiting",
        "prioritized",
        "active",
        "completed",
        "failed",
        "delayed",
        "cancelled",
      ].map((k) =>
        h(
          "article",
          { key: k },
          h("small", null, k),
          h("strong", null, stats[k] || 0),
        ),
      ),
    ),
    h(
      "div",
      { className: "split" },
      h(
        "section",
        null,
        h("h2", null, "Create job"),
        h(
          "label",
          null,
          "Task",
          h(
            "select",
            {
              value: type,
              onChange: (e) => {
                Y(e.target.value);
                V(
                  JSON.stringify(
                    {
                      invoice: {
                        customer: "Demo",
                        items: [
                          { name: "Book", quantity: 2, unitPriceCents: 15000 },
                        ],
                      },
                      csv: {
                        rows: [
                          {
                            product: "Book",
                            quantity: 2,
                            unitPriceCents: 15000,
                          },
                        ],
                      },
                      image: { base64: "", width: 800, height: 800 },
                      report: { values: [10, 20, 30] },
                      uppercase: { text: "hello" },
                      flaky: {},
                    }[e.target.value],
                    null,
                    2,
                  ),
                );
              },
            },
            ...["invoice", "csv", "image", "report", "uppercase", "flaky"].map(
              (t) => h("option", { key: t }, t),
            ),
          ),
        ),
        type === "image" &&
          h("input", {
            type: "file",
            accept: "image/png,image/jpeg,image/webp",
            onChange: (e) => {
              const f = e.target.files[0];
              if (!f) return;
              if (f.size > 2000000) {
                X("Image must be under 2 MB");
                return;
              }
              const reader = new FileReader();
              reader.onload = () =>
                V(
                  JSON.stringify({
                    base64: String(reader.result).split(",")[1],
                    width: 800,
                    height: 800,
                  }),
                );
              reader.readAsDataURL(f);
            },
          }),
        h(
          "label",
          null,
          "JSON payload",
          h("textarea", { value: payload, onChange: (e) => V(e.target.value) }),
        ),
        input("Priority (1–10)", priority, I, "number"),
        input("Delay (seconds)", delay, D, "number"),
        input("Retries", retries, R, "number"),
        button("Submit job", () => action(() => api("jobs", "POST", spec()))),
        input("Cron (UTC)", cron, C),
        button("Create recurring schedule", () =>
          action(() => api("schedules", "POST", { ...spec(), cron })),
        ),
      ),
      h(
        "section",
        null,
        h("h2", null, "Worker fleet"),
        table(
          ["Worker", "Capacity", "Health"],
          workers.map((w) => [
            w.id,
            w.concurrency,
            w.online ? "Online" : "Offline",
          ]),
        ),
        h("h2", null, "Recurring schedules"),
        table(
          ["Cron", "Next run", "Action"],
          schedules.map((s) => [
            s.cron,
            new Date(s.next_at).toLocaleString(),
            button("Delete", () =>
              action(() => api("schedules/" + s.id, "DELETE")),
            ),
          ]),
        ),
      ),
    ),
    h(
      "section",
      null,
      h("h2", null, "Execution history"),
      input("Search task or ID", search, F),
      h(
        "select",
        { value: filter, onChange: (e) => G(e.target.value) },
        ...[
          "all",
          "completed",
          "failed",
          "active",
          "waiting",
          "prioritized",
          "delayed",
          "cancelled",
          "not-enqueued",
        ].map((s) => h("option", { key: s }, s)),
      ),
      table(
        ["Task", "Priority", "Status", "Attempts", "Actions"],
        jobs
          .filter(
            (j) =>
              (filter === "all" || j.status === filter) &&
              (j.type + j.id).includes(search),
          )
          .map((j) => [
            j.type,
            j.priority,
            h("span", { className: "status " + j.status }, j.status),
            j.attempts ?? 0,
            h(
              "div",
              null,
              button("View", () =>
                action(async () =>
                  H({
                    job: j,
                    history: await api("jobs/" + j.id + "/history"),
                  }),
                ),
              ),
              j.status === "completed" &&
                j.result?.artifact &&
                button("Download", () =>
                  action(async () => {
                    const r = await fetch("/api/jobs/" + j.id + "/download", {
                      headers: { Authorization: "Bearer " + token },
                    });
                    if (!r.ok) throw Error("Download failed");
                    const url = URL.createObjectURL(await r.blob());
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = j.result.filename;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }),
                ),
              j.status === "failed" &&
                button("Retry", () =>
                  action(() => api("jobs/" + j.id + "/retry", "POST")),
                ),
              ["waiting", "prioritized", "delayed"].includes(j.status) &&
                button("Cancel", () =>
                  action(() => api("jobs/" + j.id + "/cancel", "POST")),
                ),
            ),
          ]),
      ),
    ),
    history &&
      h(
        "section",
        null,
        h("h2", null, "Job details"),
        button("Close", () => H(null)),
        h("pre", null, JSON.stringify(history, null, 2)),
      ),
  );
}
ReactDOM.createRoot(document.getElementById("root")).render(h(App));
