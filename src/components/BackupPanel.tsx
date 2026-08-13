import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import type { BackupSettings, Project } from "../types";

interface Props {
  project: Project;
  onUpdated: () => void;
}

export function BackupPanel({ project, onUpdated }: Props) {
  const [defaultDir, setDefaultDir] = useState("");
  const [directory, setDirectory] = useState(project.backup?.directory || "");
  const [intervalMinutes, setIntervalMinutes] = useState(
    project.backup?.interval_minutes ?? 15,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getDefaultBackupDir(project.id).then(setDefaultDir).catch(console.error);
    setDirectory(project.backup?.directory || "");
    setIntervalMinutes(project.backup?.interval_minutes ?? 15);
  }, [project]);

  function buildSettings(): BackupSettings {
    return {
      directory: directory.trim() ? directory.trim() : null,
      interval_minutes: Number.isFinite(intervalMinutes)
        ? Math.max(0, Math.floor(intervalMinutes))
        : 15,
      last_backup_at: project.backup?.last_backup_at ?? null,
      last_backup_paths: project.backup?.last_backup_paths ?? [],
    };
  }

  async function saveSettings() {
    setError(null);
    try {
      await api.updateBackupSettings(project.id, buildSettings());
      setMessage("Backup settings saved.");
      onUpdated();
    } catch (e) {
      setError(String(e));
    }
  }

  async function pickFolder() {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose backup folder",
    });
    if (typeof selected === "string") {
      setDirectory(selected);
    }
  }

  async function backupNow() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.updateBackupSettings(project.id, buildSettings());
      const result = await api.runBackup(project.id);
      setMessage(
        `Backed up:\n${result.manuscript_md}\n${result.manuscript_docx}\n${result.notes_md}\n${result.wiki_dir} (${result.wiki_count} wiki pages)`,
      );
      onUpdated();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const effectiveDir = directory.trim() || defaultDir;
  const lastAt = project.backup?.last_backup_at;

  return (
    <section className="panel backup-panel">
      <div className="panel-head">
        <strong>Backups</strong>
        <button
          type="button"
          className="btn small"
          disabled={busy}
          onClick={backupNow}
        >
          {busy ? "Backing up…" : "Backup now"}
        </button>
      </div>
      <p className="muted small">
        Periodically export the novel as <code>.md</code> and <code>.docx</code>,
        chapter notes as <code>-notes.md</code>, and every wiki page as markdown
        under a <code>-wiki</code> folder. Default backups folder is this
        project’s <code>backups</code> directory.
      </p>

      <label className="block-label">
        Backup folder
        <div className="create-row" style={{ margin: "0.35rem 0 0" }}>
          <input
            value={directory}
            onChange={(e) => setDirectory(e.target.value)}
            placeholder={defaultDir || "Default project backups folder"}
          />
          <button type="button" className="btn ghost small" onClick={pickFolder}>
            Choose…
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setDirectory("")}
            title="Use default"
          >
            Reset
          </button>
        </div>
        <span className="muted small">Using: {effectiveDir || "…"}</span>
      </label>

      <label className="block-label">
        Interval (minutes)
        <input
          type="number"
          min={0}
          step={1}
          value={intervalMinutes}
          onChange={(e) => setIntervalMinutes(Number(e.target.value))}
        />
        <span className="muted small">
          0 disables automatic backups. Default is 15.
        </span>
      </label>

      <div className="create-row">
        <button type="button" className="btn ghost small" onClick={saveSettings}>
          Save settings
        </button>
      </div>

      {lastAt && (
        <p className="muted small">
          Last backup: {new Date(lastAt).toLocaleString()}
        </p>
      )}
      {message && <pre className="backup-msg">{message}</pre>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
