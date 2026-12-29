import React, { useState } from "react";
import JSZip from "jszip";
import {
  Files,
  Download,
  Sparkles,
  Braces,
  FolderOpen,
  AlertCircle,
  Upload,
} from "lucide-react";
import { Btn, Field, download } from "./records-ui.jsx";
import { planFiles, decodeTextFile } from "../shared/file-plan.js";

export function FilesStudio({ handoff }) {
  const [files, setFiles] = useState([]),
    [prefix, setPrefix] = useState(""),
    [find, setFind] = useState(""),
    [replacement, setReplacement] = useState(""),
    [numbered, setNumbered] = useState(false),
    [lowercase, setLowercase] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  let plan = [],
    problem = "";
  if (files.length)
    try {
      plan = planFiles(files, {
        prefix,
        find,
        replace: replacement,
        numbered,
        lowercase,
      });
    } catch (e) {
      problem = e.message;
    }
  const run = async (fn) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const combine = async (target) => {
    if (files.some((f) => !/\.(txt|md|csv|json|log|xml)$/i.test(f.name)))
      throw Error(
        "Combining text supports TXT, MD, CSV, JSON, LOG or XML files.",
      );
    if (files.reduce((n, f) => n + f.size, 0) > 200000)
      throw Error("Use up to 200 KB when combining text for the workbench.");
    const texts = [];
    for (let i = 0; i < files.length; i++)
      texts.push(
        `# ${plan[i].name}\n\n${decodeTextFile(await files[i].arrayBuffer(), files[i].name)}`,
      );
    const content = texts.join("\n\n---\n\n");
    if (content.length > 200000)
      throw Error("The combined result is too large. Choose fewer files.");
    handoff(target, {
      content,
      format: "markdown",
      name: "Combined source files",
    });
  };
  return (
    <div className="w-workbench">
      <div className="w-heading">
        <div>
          <span className="w-eyebrow">PREPARE & PACKAGE</span>
          <h1>A clean handoff, in bulk.</h1>
          <p>
            Preview new names, package files, or combine text for the rest of
            your workbench. Your original files stay on your computer unchanged.
          </p>
        </div>
      </div>
      {(error || problem) && (
        <div className="w-alert" role="alert">
          <AlertCircle size={18} />
          {error || problem}
        </div>
      )}
      {notice && (
        <div className="w-alert w-success" role="status">
          {notice}
        </div>
      )}
      <div className="w-panel">
        <label className="w-file-drop">
          <Upload size={23} />
          <strong>
            {files.length
              ? `${files.length} files selected`
              : "Choose files for your batch"}
          </strong>
          <span>Up to 100 files · 25 MB total · processed in your browser</span>
          <input
            aria-label="Choose batch files"
            type="file"
            multiple
            onChange={(e) => {
              const incoming = [...e.target.files];
              setError("");
              setNotice("");
              try {
                planFiles(incoming);
                setFiles(incoming);
              } catch (err) {
                setFiles([]);
                setError(err.message);
              }
            }}
          />
        </label>
        <div className="w-file-rules">
          <Field label="Prefix">
            <input
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              maxLength={60}
              placeholder="project-"
            />
          </Field>
          <Field label="Find in names">
            <input
              value={find}
              onChange={(e) => setFind(e.target.value)}
              maxLength={80}
              placeholder="Literal text"
            />
          </Field>
          <Field label="Replace with">
            <input
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              maxLength={80}
            />
          </Field>
          <label>
            <input
              type="checkbox"
              checked={numbered}
              onChange={(e) => setNumbered(e.target.checked)}
            />
            Number files
          </label>
          <label>
            <input
              type="checkbox"
              checked={lowercase}
              onChange={(e) => setLowercase(e.target.checked)}
            />
            Lowercase names
          </label>
        </div>
      </div>
      {!!files.length && (
        <>
          <div className="w-panel">
            <div className="w-section">
              <h3>Review the file plan</h3>
              <span className="w-fine">
                {(files.reduce((n, f) => n + f.size, 0) / 1000000).toFixed(2)}{" "}
                MB · no files modified
              </span>
            </div>
            <div className="w-file-table">
              <table>
                <thead>
                  <tr>
                    <th>Original</th>
                    <th>In the ZIP</th>
                    <th>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.map((p, i) => (
                    <tr key={i}>
                      <td>{p.original}</td>
                      <td>{p.name}</td>
                      <td>{p.size.toLocaleString()} B</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="r-actions">
              <Btn
                primary
                icon={Download}
                disabled={busy || !!problem}
                onClick={() =>
                  run(async () => {
                    const zip = new JSZip();
                    for (let i = 0; i < files.length; i++)
                      zip.file(plan[i].name, await files[i].arrayBuffer());
                    const blob = await zip.generateAsync({
                      type: "blob",
                      compression: "STORE",
                    });
                    download("atelier-file-batch.zip", blob, "application/zip");
                    setNotice(
                      "ZIP prepared with the reviewed names. Original files were not changed.",
                    );
                  })
                }
              >
                {busy ? "Preparing…" : "Download renamed ZIP"}
              </Btn>
              <Btn
                disabled={!!problem}
                icon={Files}
                onClick={() =>
                  download("file-plan.json", JSON.stringify(plan, null, 2))
                }
              >
                Download file plan
              </Btn>
            </div>
          </div>
          <div className="w-panel">
            <h3>Turn these files into source material</h3>
            <p>
              Combine supported text files with filename headings. Then clean,
              analyze or summarize them. Larger batches must be reduced to fit
              the destination’s input limits.
            </p>
            <div className="r-actions">
              <Btn
                icon={Braces}
                disabled={busy || !!problem}
                onClick={() => run(() => combine("tools"))}
              >
                Combine → Toolbox
              </Btn>
              <Btn
                icon={Sparkles}
                disabled={busy || !!problem}
                onClick={() => run(() => combine("ai"))}
              >
                Combine → AI
              </Btn>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
