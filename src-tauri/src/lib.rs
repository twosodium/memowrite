mod backup;
mod commands;
mod models;
mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_projects,
            commands::create_project,
            commands::open_project,
            commands::rename_project,
            commands::set_project_cover,
            commands::set_plot_summary,
            commands::delete_project,
            commands::get_project,
            commands::create_chapter,
            commands::get_chapter,
            commands::save_chapter_markdown,
            commands::update_chapter_meta,
            commands::reorder_chapters,
            commands::delete_chapter,
            commands::create_wiki_entry,
            commands::get_wiki_entry,
            commands::update_wiki_entry,
            commands::delete_wiki_entry,
            commands::list_wiki,
            commands::add_chapter_object,
            commands::remove_chapter_object,
            commands::set_object_important,
            commands::set_blob_note,
            commands::get_appearances,
            commands::run_autodiscover,
            commands::import_image,
            commands::get_image_data_url,
            commands::library_path,
            commands::get_default_backup_dir,
            commands::update_backup_settings,
            commands::run_backup,
            commands::list_projects_due_for_backup,
            commands::get_coappearance_graph,
            commands::list_todos,
            commands::list_todos_for,
            commands::create_todo,
            commands::update_todo,
            commands::delete_todo,
            commands::list_chapter_notes,
            commands::create_chapter_note,
            commands::update_chapter_note,
            commands::delete_chapter_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
