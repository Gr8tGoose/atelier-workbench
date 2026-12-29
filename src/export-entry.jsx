import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Workspace, Modal, Btn } from "./records-ui.jsx";
import { validateFields, validateRows } from "../shared/records.js";
const seed = JSON.parse(document.getElementById("atelier-seed").textContent);
seed.rows = window.__atelierRows || seed.rows;
delete window.__atelierRows;
// One key per source app and hosted location, so a republished app finds the
// visitor's earlier edits and two sites on one origin stay separate.
const place = location.protocol.startsWith("http")
  ? "-" + location.pathname.replace(/index\.html$/, "")
  : "";
const key = "atelier-app-" + seed.id + place;
const published = seed.publishedAt;
let initial = seed,
  outdated = false;
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved) {
    validateFields(saved.fields);
    validateRows(saved.rows, saved.fields);
    if (saved.id === seed.id) {
      initial = saved;
      outdated = saved.publishedAt !== published;
    }
  }
} catch {}
function ExportedApp() {
  const [app, setApp] = useState(initial),
    [restoreCount, setRestoreCount] = useState(0),
    [help, setHelp] = useState(false),
    [error, setError] = useState(""),
    [update, setUpdate] = useState(outdated);
  const save = async (next) => {
    const fields = validateFields(next.fields),
      rows = validateRows(next.rows, fields);
    if (!Array.isArray(next.views) || next.views.length > 20)
      throw new Error("Use up to 20 saved views.");
    const normalized = {
      ...next,
      fields,
      rows,
      version: app.version + 1,
      // Unchanged until the visitor chooses, so the update notice persists.
      publishedAt: app.publishedAt,
    };
    try {
      localStorage.setItem(key, JSON.stringify(normalized));
    } catch {
      throw new Error(
        "Browser storage is unavailable or full. Changes were not saved. Use a static host and allow browser storage, or export a backup before continuing.",
      );
    }
    setApp(normalized);
  };
  return (
    <main className="r-standalone">
      <div className="r-export-header">
        <span>ATELIER / INDEPENDENT APP</span>
        <div className="r-actions">
          <label className="r-btn">
            Restore backup
            <input
              aria-label="Restore app backup"
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                try {
                  const file = e.target.files[0];
                  if (!file) return;
                  if (file.size > 10_000_000)
                    throw new Error("Backup must be below 10 MB.");
                  const b = JSON.parse(await file.text());
                  if (
                    b.format !== "atelier-app" ||
                    b.schemaVersion !== 1 ||
                    !Array.isArray(b.app?.views) ||
                    !b.app.views.length ||
                    b.app.views.some(
                      (v) =>
                        !v.id ||
                        !["table", "board", "dashboard", "calendar"].includes(v.layout) ||
                        !Array.isArray(v.filters),
                    )
                  )
                    throw new Error("Choose a valid Atelier backup.");
                  await save({ ...b.app, id: seed.id, version: seed.version });
                  setRestoreCount((n) => n + 1);
                  setError("");
                } catch (err) {
                  setError(err.message);
                }
                e.target.value = "";
              }}
            />
          </label>
          <Btn onClick={() => setHelp(true)}>Help</Btn>
        </div>
      </div>
      {error && (
        <p className="r-error-text" role="alert">
          {error}
        </p>
      )}
      {update && (
        <div className="r-notice" role="status">
          <span>
            A newer copy of this app was published. You are still seeing your
            saved changes. Loading the new copy replaces them, so use Backup
            first.
          </span>
          <Btn
            onClick={() => {
              localStorage.removeItem(key);
              location.reload();
            }}
          >
            Load new copy
          </Btn>
          <Btn
            onClick={async () => {
              const next = { ...app, publishedAt: published };
              try {
                localStorage.setItem(key, JSON.stringify(next));
                setApp(next);
                setUpdate(false);
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            Keep mine
          </Btn>
        </div>
      )}
      <Workspace
        key={app.id + restoreCount + app.fields.map((f) => f.id).join(",")}
        app={app}
        onSave={save}
        offline
      />
      {help && (
        <Modal title="Using your app" onClose={() => setHelp(false)}>
          <h3>Find and update</h3>
          <p>
            Search every field, edit a record, or add a new one. Select records
            in the table for bulk edits. Dates use YYYY-MM-DD and number fields
            reject text.
          </p>
          <h3>Make a useful view</h3>
          <p>
            Use Table for details, Board for choice/status fields, and Dashboard
            for totals. Filters combine with AND. Save your view or create a
            named copy.
          </p>
          <h3>Keep your changes</h3>
          <p>
            This is an independent app. Edits stay in this browser and do not
            synchronize with other people. Use Backup to save all records and
            settings; Restore backup replaces this browser's copy. A stable
            static-host URL gives more reliable storage than file://. Download a
            backup before clearing browser data.
          </p>
          <h3>Attention and settings</h3>
          <p>
            App settings lets you change fields, require values, and highlight
            overdue dates or low quantities. Type changes apply to every record;
            invalid conversions prevent saving.
          </p>
          <Btn primary onClick={() => setHelp(false)}>
            Got it
          </Btn>
        </Modal>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<ExportedApp />);
