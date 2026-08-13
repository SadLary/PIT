use tauri::{
  menu::{Menu, MenuItem},
  tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
  AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_sql::{Migration, MigrationKind};

#[tauri::command]
fn open_pdf_file(path: String) -> Result<(), String> {
  #[cfg(target_os = "windows")]
  {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    // FileProtocolHandler delegates the file to the user's default PDF viewer.
    // CREATE_NO_WINDOW prevents a console window from flashing for this helper.
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    Command::new("rundll32.exe")
      .args(["url.dll,FileProtocolHandler", &path])
      .creation_flags(CREATE_NO_WINDOW)
      .spawn()
      .map_err(|error| format!("Не удалось открыть PDF: {error}"))?;
    return Ok(());
  }

  #[cfg(not(target_os = "windows"))]
  Err("Автоматическое открытие PDF пока поддерживается только в Windows.".to_string())
}

#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
  app
    .get_webview_window("main")
    .ok_or_else(|| "Главное окно PIT не найдено.".to_string())?
    .hide()
    .map_err(|error| format!("Не удалось свернуть PIT в трей: {error}"))
}

#[tauri::command]
fn quit_application(app: AppHandle) {
  app.exit(0);
}

#[tauri::command]
fn get_idle_seconds() -> Result<u64, String> {
  #[cfg(target_os = "windows")]
  {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    let mut info = LASTINPUTINFO {
      cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
      dwTime: 0,
    };
    if unsafe { GetLastInputInfo(&mut info) } == 0 {
      return Err("Не удалось получить время последней активности Windows.".to_string());
    }
    return Ok((unsafe { GetTickCount() }.wrapping_sub(info.dwTime) / 1000) as u64);
  }

  #[cfg(not(target_os = "windows"))]
  Err("Контроль простоя пока поддерживается только в Windows.".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // PIT is local-first: the frontend gets only the narrowly scoped capabilities below, including local backup restores.
  let migrations = vec![Migration {
    version: 1,
    description: "create_initial_schema",
    sql: r#"
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        country_code TEXT,
        billing_details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#C4F05D',
        billing_type TEXT NOT NULL DEFAULT 'hourly',
        hourly_rate INTEGER,
        currency_code TEXT NOT NULL DEFAULT 'RUB',
        budget_amount INTEGER,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS time_entries (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        hourly_rate INTEGER,
        currency_code TEXT NOT NULL DEFAULT 'RUB',
        amount INTEGER NOT NULL DEFAULT 0,
        description TEXT,
        is_billable INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        number TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'draft',
        currency_code TEXT NOT NULL DEFAULT 'RUB',
        issue_date TEXT NOT NULL,
        due_date TEXT,
        subtotal INTEGER NOT NULL DEFAULT 0,
        tax_amount INTEGER NOT NULL DEFAULT 0,
        total_amount INTEGER NOT NULL DEFAULT 0,
        document_snapshot_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS invoice_time_entries (
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        time_entry_id TEXT NOT NULL REFERENCES time_entries(id) ON DELETE RESTRICT,
        PRIMARY KEY (invoice_id, time_entry_id)
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY NOT NULL,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL,
        currency_code TEXT NOT NULL DEFAULT 'RUB',
        paid_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_projects_client_id ON projects(client_id);
      CREATE INDEX IF NOT EXISTS idx_time_entries_project_id ON time_entries(project_id);
      CREATE INDEX IF NOT EXISTS idx_time_entries_started_at ON time_entries(started_at);
      CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON invoices(client_id);
      CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id);
    "#,
    kind: MigrationKind::Up,
  }, Migration {
    version: 2,
    description: "add_project_rate_history",
    sql: r#"
      CREATE TABLE IF NOT EXISTS project_rate_history (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        hourly_rate INTEGER NOT NULL,
        currency_code TEXT NOT NULL DEFAULT 'RUB',
        effective_from TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_project_rate_history_project_id
        ON project_rate_history(project_id, effective_from DESC);
    "#,
    kind: MigrationKind::Up,
  }, Migration {
    version: 3,
    description: "add_document_types",
    sql: r#"
      ALTER TABLE invoices ADD COLUMN document_type TEXT NOT NULL DEFAULT 'invoice';
      ALTER TABLE invoices ADD COLUMN source_invoice_id TEXT;

      CREATE INDEX IF NOT EXISTS idx_invoices_document_type
        ON invoices(document_type, created_at DESC);
    "#,
    kind: MigrationKind::Up,
  }];

  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .plugin(
      tauri_plugin_sql::Builder::default()
        .add_migrations("sqlite:pit.db", migrations)
        .build(),
    )
    .invoke_handler(tauri::generate_handler![get_idle_seconds, open_pdf_file, hide_main_window, quit_application])
    .setup(|app| {
      let show = MenuItem::with_id(app, "show", "Открыть PIT", true, None::<&str>)?;
      let quit = MenuItem::with_id(app, "quit", "Выйти из PIT", true, None::<&str>)?;
      let menu = Menu::with_items(app, &[&show, &quit])?;
      let icon = app.default_window_icon().cloned().expect("Не найдена иконка PIT");

      TrayIconBuilder::with_id("pit-tray")
        .icon(icon)
        .tooltip("PIT — учёт времени")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
          "show" => {
            if let Some(window) = app.get_webview_window("main") {
              let _ = window.show();
              let _ = window.set_focus();
            }
          }
          "quit" => app.exit(0),
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } = event {
            if let Some(window) = tray.app_handle().get_webview_window("main") {
              let _ = window.show();
              let _ = window.set_focus();
            }
          }
        })
        .build(app)?;

      if let Some(main_window) = app.get_webview_window("main") {
        let window_to_hide = main_window.clone();
        main_window.on_window_event(move |event| {
          if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_to_hide.emit("pit:close-requested", ());
          }
        });
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running PIT")
}
