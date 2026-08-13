import { invoke } from "@tauri-apps/api/core";
import { afterProjectMutation } from "./projectEvents";
import type {
  AppearanceNode,
  AutodiscoverResult,
  BackupResult,
  BackupSettings,
  ChapterContent,
  ChapterMeta,
  ChapterNote,
  CoappearanceGraph,
  Project,
  ProjectDetail,
  ProjectSummary,
  TodoItem,
  TodoTargetKind,
  WikiBundle,
  WikiEntry,
  WikiKind,
} from "./types";

function mut<R>(projectId: string, work: () => Promise<R>): Promise<R> {
  return afterProjectMutation(projectId, work);
}

export const api = {
  listProjects: () => invoke<ProjectSummary[]>("list_projects"),
  createProject: (name: string, path: string) =>
    invoke<Project>("create_project", { name, path }),
  openProject: (path: string) => invoke<Project>("open_project", { path }),
  renameProject: (projectId: string, name: string) =>
    mut(projectId, () =>
      invoke<Project>("rename_project", { projectId, name }),
    ),
  setProjectCover: (
    projectId: string,
    side: "front" | "back",
    sourcePath: string | null,
  ) =>
    mut(projectId, () =>
      invoke<Project>("set_project_cover", {
        projectId,
        side,
        sourcePath,
      }),
    ),
  setPlotSummary: (projectId: string, plotSummary: string) =>
    mut(projectId, () =>
      invoke<Project>("set_plot_summary", { projectId, plotSummary }),
    ),
  deleteProject: (projectId: string) =>
    invoke<void>("delete_project", { projectId }),
  getProject: (projectId: string) =>
    invoke<ProjectDetail>("get_project", { projectId }),
  createChapter: (projectId: string, title: string) =>
    mut(projectId, () =>
      invoke<ChapterContent>("create_chapter", { projectId, title }),
    ),
  getChapter: (projectId: string, chapterId: string) =>
    invoke<ChapterContent>("get_chapter", { projectId, chapterId }),
  saveChapterMarkdown: (
    projectId: string,
    chapterId: string,
    markdown: string,
  ) =>
    invoke<void>("save_chapter_markdown", {
      projectId,
      chapterId,
      markdown,
    }),
  updateChapterMeta: (projectId: string, meta: ChapterMeta) =>
    mut(projectId, () =>
      invoke<ChapterMeta>("update_chapter_meta", { projectId, meta }),
    ),
  reorderChapters: (projectId: string, chapterIds: string[]) =>
    mut(projectId, () =>
      invoke<Project>("reorder_chapters", { projectId, chapterIds }),
    ),
  deleteChapter: (projectId: string, chapterId: string) =>
    mut(projectId, () =>
      invoke<void>("delete_chapter", { projectId, chapterId }),
    ),
  createWikiEntry: (projectId: string, kind: WikiKind, name: string) =>
    mut(projectId, () =>
      invoke<WikiEntry>("create_wiki_entry", { projectId, kind, name }),
    ),
  getWikiEntry: (projectId: string, kind: WikiKind, entryId: string) =>
    invoke<WikiEntry>("get_wiki_entry", { projectId, kind, entryId }),
  updateWikiEntry: (projectId: string, entry: WikiEntry) =>
    mut(projectId, () =>
      invoke<WikiEntry>("update_wiki_entry", { projectId, entry }),
    ),
  deleteWikiEntry: (projectId: string, kind: WikiKind, entryId: string) =>
    mut(projectId, () =>
      invoke<void>("delete_wiki_entry", { projectId, kind, entryId }),
    ),
  listWiki: (projectId: string) =>
    invoke<WikiBundle>("list_wiki", { projectId }),
  addChapterObject: (
    projectId: string,
    chapterId: string,
    kind: WikiKind,
    objectId: string,
    source: string,
  ) =>
    mut(projectId, () =>
      invoke<ChapterMeta>("add_chapter_object", {
        projectId,
        chapterId,
        kind,
        objectId,
        source,
      }),
    ),
  removeChapterObject: (
    projectId: string,
    chapterId: string,
    kind: WikiKind,
    objectId: string,
  ) =>
    mut(projectId, () =>
      invoke<ChapterMeta>("remove_chapter_object", {
        projectId,
        chapterId,
        kind,
        objectId,
      }),
    ),
  setObjectImportant: (
    projectId: string,
    chapterId: string,
    kind: WikiKind,
    objectId: string,
    important: boolean,
  ) =>
    mut(projectId, () =>
      invoke<ChapterMeta>("set_object_important", {
        projectId,
        chapterId,
        kind,
        objectId,
        important,
      }),
    ),
  setBlobNote: (
    projectId: string,
    chapterId: string,
    kind: WikiKind,
    objectId: string,
    note: string,
  ) =>
    invoke<ChapterMeta>("set_blob_note", {
      projectId,
      chapterId,
      kind,
      objectId,
      note,
    }),
  getAppearances: (projectId: string, kind: WikiKind, objectId: string) =>
    invoke<AppearanceNode[]>("get_appearances", {
      projectId,
      kind,
      objectId,
    }),
  runAutodiscover: (projectId: string) =>
    mut(projectId, () =>
      invoke<AutodiscoverResult[]>("run_autodiscover", { projectId }),
    ),
  importImage: (projectId: string, sourcePath: string) =>
    mut(projectId, () =>
      invoke<string>("import_image", { projectId, sourcePath }),
    ),
  getImageDataUrl: (projectId: string, filename: string) =>
    invoke<string>("get_image_data_url", { projectId, filename }),
  libraryPath: () => invoke<string>("library_path"),
  getDefaultBackupDir: (projectId: string) =>
    invoke<string>("get_default_backup_dir", { projectId }),
  updateBackupSettings: (projectId: string, settings: BackupSettings) =>
    invoke<BackupSettings>("update_backup_settings", { projectId, settings }),
  runBackup: (projectId: string) =>
    invoke<BackupResult>("run_backup", { projectId }),
  listProjectsDueForBackup: () =>
    invoke<string[]>("list_projects_due_for_backup"),
  getCoappearanceGraph: (projectId: string) =>
    invoke<CoappearanceGraph>("get_coappearance_graph", { projectId }),
  listTodos: (projectId: string) =>
    invoke<TodoItem[]>("list_todos", { projectId }),
  listTodosFor: (
    projectId: string,
    kind: TodoTargetKind,
    targetId: string,
  ) =>
    invoke<TodoItem[]>("list_todos_for", { projectId, kind, targetId }),
  createTodo: (projectId: string, title: string) =>
    invoke<TodoItem>("create_todo", { projectId, title }),
  updateTodo: (projectId: string, todo: TodoItem) =>
    invoke<TodoItem>("update_todo", { projectId, todo }),
  deleteTodo: (projectId: string, todoId: string) =>
    invoke<void>("delete_todo", { projectId, todoId }),
  listChapterNotes: (projectId: string, chapterId: string) =>
    invoke<ChapterNote[]>("list_chapter_notes", { projectId, chapterId }),
  createChapterNote: (
    projectId: string,
    chapterId: string,
    body: string,
  ) =>
    invoke<ChapterNote>("create_chapter_note", {
      projectId,
      chapterId,
      body,
    }),
  updateChapterNote: (
    projectId: string,
    chapterId: string,
    noteId: string,
    body: string,
  ) =>
    invoke<ChapterNote>("update_chapter_note", {
      projectId,
      chapterId,
      noteId,
      body,
    }),
  deleteChapterNote: (
    projectId: string,
    chapterId: string,
    noteId: string,
  ) =>
    invoke<void>("delete_chapter_note", {
      projectId,
      chapterId,
      noteId,
    }),
};
