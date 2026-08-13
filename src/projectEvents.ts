const EVENT = "memowrite:project-data-changed";

function notifyProjectDataChanged(projectId?: string) {
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { projectId: projectId ?? null } }),
  );
}

export function onProjectDataChanged(
  cb: (projectId: string | null) => void,
): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<{ projectId: string | null }>).detail;
    cb(detail?.projectId ?? null);
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

export async function afterProjectMutation<T>(
  projectId: string,
  work: () => Promise<T>,
): Promise<T> {
  const result = await work();
  notifyProjectDataChanged(projectId);
  return result;
}
