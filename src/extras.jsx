import React, { useEffect, useState } from "react";
import { blank, calendarEvents, icsText, localToday, upcoming } from "../shared/records.js";

export const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export function Calendar({ app, rows, field, titleOf, onOpen }) {
  const [month, setMonth] = useState(localToday().slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const lead = new Date(y, m - 1, 1).getDay(),
    days = new Date(y, m, 0).getDate();
  const shift = (n) => setMonth(localToday(new Date(y, m - 1 + n, 1)).slice(0, 7));
  return (
    <div className="r-calendar">
      <header>
        <button className="r-btn" onClick={() => shift(-1)}>Previous</button>
        <h3>
          {new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          {" · "}
          {field.label}
        </h3>
        <button className="r-btn" onClick={() => shift(1)}>Next</button>
      </header>
      {!rows.some((r) => String(r.values[field.id] ?? "").startsWith(month)) && (
        <p className="r-cal-none">Nothing dated this month.</p>
      )}
      <div className="r-cal-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <b key={d}>{d}</b>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={"x" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          return (
            <div
              key={date}
              className={[
                date === localToday() && "today",
                !rows.some((r) => r.values[field.id] === date) && "empty",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <small>
                <i>{new Date(y, m - 1, i + 1).toLocaleDateString(undefined, { weekday: "short" })} </i>
                {i + 1}
              </small>
              {rows
                .filter((r) => r.values[field.id] === date)
                .map((r) => (
                  <button key={r.id} onClick={() => onOpen(r)} title={titleOf(r)}>
                    {titleOf(r)}
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Reminders({ app, titleOf, exportTitleOf, onOpen, onDownload }) {
  const [days, setDays] = useState(14);
  if (!app.fields.some((f) => f.type === "date")) return null;
  const due = upcoming(app, days);
  const shareable = calendarEvents(app, days);
  return (
    <details className="r-reminders">
      <summary>{due.length} coming up</summary>
      <div className="r-actions">
        <select aria-label="Reminder window" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 14, 30, 90].map((n) => (
            <option key={n} value={n}>Next {n} days</option>
          ))}
        </select>
        <button
          className="r-btn"
          disabled={!shareable.length}
          onClick={() => onDownload(icsText(app, shareable, exportTitleOf))}
        >
          Add to my calendar (.ics)
        </button>
      </div>
      {app.fields.some((f) => f.type === "date" && f.private) && (
        <small>Private dates are left out of the calendar file.</small>
      )}
      <ul>
        {due.slice(0, 50).map(({ row, field, date }) => (
          <li key={row.id + field.id}>
            <button onClick={() => onOpen(row)}>
              {date} · {titleOf(row)} · {field.label}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function RecordDetails({ app, recordId, request }) {
  const [log, setLog] = useState([]),
    [links, setLinks] = useState([]);
  useEffect(() => {
    const q = `?record=${encodeURIComponent(recordId)}`;
    request(`/apps/${app.id}/log${q}`).then(setLog).catch(() => {});
    request(`/apps/${app.id}/links${q}`).then(setLinks).catch(() => {});
  }, [app.id, app.version, recordId]);
  const show = (v) => (blank(v) ? "(empty)" : String(v));
  return (
    <div className="r-record-extra">
      {links.length > 0 && (
        <details open>
          <summary>Linked records ({links.length})</summary>
          {links.map((l, i) => (
            <p key={i}>
              <b>{l.app}</b> · {l.title} <small>via {l.field}</small>
            </p>
          ))}
        </details>
      )}
      <details>
        <summary>Change log ({log.length})</summary>
        {log.map((e, i) => (
          <div key={i}>
            <p>
              <b>{e.action}</b> · {new Date(e.at).toLocaleString()} · {e.by}
            </p>
            {e.action === "updated" &&
              e.changes.map((c) => (
                <p key={c.field}>
                  {c.label}: <del>{show(c.before)}</del> → {show(c.after)}
                </p>
              ))}
          </div>
        ))}
        {!log.length && <p>No changes recorded for this record yet.</p>}
      </details>
    </div>
  );
}

export function Login({ request, onDone }) {
  const [name, setName] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState("");
  return (
    <div className="r-shell r-login">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onDone(await request("/login", { name, password }));
          } catch (err) {
            setError(err.message);
          }
        }}
      >
        <h1>Sign in to Atelier</h1>
        <label className="r-field">
          <span>Name</span>
          <input autoComplete="username" required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="r-field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="r-btn r-primary">Sign in</button>
        {error && <p className="r-error-text" role="alert">{error}</p>}
      </form>
    </div>
  );
}
