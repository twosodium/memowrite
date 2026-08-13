import { useEffect, useRef, useState } from "react";
import { api } from "../api";

export function BackupScheduler() {
  const [status, setStatus] = useState<string | null>(null);
  const running = useRef(false);

  useEffect(() => {
    async function tick() {
      if (running.current) return;
      running.current = true;
      try {
        const due = await api.listProjectsDueForBackup();
        for (const id of due) {
          const result = await api.runBackup(id);
          setStatus(
            `Backup saved · ${new Date(result.backed_up_at).toLocaleTimeString()}`,
          );
          window.setTimeout(() => setStatus(null), 4000);
        }
      } catch (e) {
        console.error("Backup failed", e);
      } finally {
        running.current = false;
      }
    }

    tick();
    const handle = window.setInterval(tick, 60_000);
    return () => window.clearInterval(handle);
  }, []);

  if (!status) return null;
  return <div className="backup-toast">{status}</div>;
}
