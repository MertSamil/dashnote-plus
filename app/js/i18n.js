/* Tiny i18n: DN.t(key, vars). Languages: tr, en. Missing keys fall back to en, then to the key itself. */
(function (root) {
  const DN = root.DN = root.DN || {};

  const en = {
    // generic
    close: 'Close', cancel: 'Cancel', ok: 'OK', save: 'Save', undo: 'Undo', add: 'Add', delete: 'Delete', edit: 'Edit', preview: 'Preview', split: 'Split',
    back: 'Back', more: 'More', copied: 'Copied', copy_md: 'Copy as Markdown', export_md: 'Export as Markdown', untitled: 'Untitled', title: 'Title',
    status: 'Status', priority: 'Priority', due: 'Due', due_time: 'Time', project: 'Project', tags: 'Tags', description: 'Description', created: 'Created',
    updated: 'Updated', completed: 'Completed', remove: 'Remove', view: 'View', sort: 'Sort', enable: 'Enable', optional: 'Optional', restore: 'Restore', restored: 'Restored',
    projects: 'Projects', folders: 'Folders', rename: 'Rename', search: 'Search', loading: 'Loading…', skip_to_content: 'Skip to content',
    // nav
    nav_tasks: 'Tasks', nav_notes: 'Notes', nav_stickies: 'Sticky notes', nav_trash: 'Trash', nav_settings: 'Settings',
    // tasks
    ado_push_failed: 'Could not update Azure DevOps: {err}', task_deleted: 'Task deleted', f_all: 'All', f_today: 'Today', f_week: 'This week', f_done: 'Done', f_inbox: 'Inbox',
    mark_open: 'Mark as not done', mark_done: 'Mark as done',
    quick_ph: 'Add a task… (#tag @project !high)', quick_ph_short: 'Add a task…', quick_hint: 'Enter to add · #tag @project !high tomorrow', drop_here: 'Drop here', filter_ph: 'Filter…',
    s_todo: 'To do', s_doing: 'In progress', s_done: 'Done', p_low: 'Low', p_normal: 'Normal', p_high: 'High', p_urgent: 'Urgent',
    v_list: 'List', v_kanban: 'Board', sort_manual: 'Manual', sort_due: 'Due date', sort_priority: 'Priority', sort_created: 'Newest',
    no_results: 'Nothing found', no_results_hint: 'Try a different search.',
    empty_tasks_title: 'No tasks yet', empty_tasks_text: 'Type above and press Enter to add your first task.',
    empty_today_title: 'Nothing due today', empty_today_text: 'Enjoy the calm, or plan something.',
    empty_done_title: 'Nothing completed yet', empty_done_text: 'Finished tasks show up here.',
    empty_list_title: 'No tasks here', empty_list_text: 'Add one using the box above.',
    task_details: 'Task details', d_today: 'Today', d_tomorrow: 'Tomorrow', d_nextweek: 'Next week', d_clear: 'Clear', no_project: 'No project', add_tag: 'Add tag…',
    desc_ph: 'Add details (Markdown supported)…', nothing_yet: 'Nothing here yet.', open_in_ado: 'Open in Azure DevOps', err_generic: 'Something went wrong.',
    // notes
    n_pinned: 'Pinned', n_all: 'All notes', n_unfiled: 'Unfiled', ed_link_text: 'link text', ed_bold: 'Bold', ed_italic: 'Italic', ed_heading: 'Heading', ed_list: 'List',
    to_note: 'Convert to note', to_sticky: 'Send to a sticky note', duplicate: 'Duplicate', duplicated: 'Duplicated', copy_suffix: '(copy)', sticky_to_note_done: 'Sticky converted to a note', note_to_sticky_done: 'Sent to a new sticky note', open: 'Open',
    rte_underline: 'Underline', rte_strike: 'Strikethrough', rte_highlight: 'Highlight', rte_color: 'Text colour', rte_style: 'Paragraph style', rte_h_normal: 'Normal text', rte_h1: 'Heading 1', rte_h2: 'Heading 2', rte_h3: 'Heading 3', rte_ol: 'Numbered list', rte_table: 'Table', rte_image: 'Insert image', rte_hr: 'Divider', rte_undo: 'Undo', rte_redo: 'Redo', rte_clear: 'Clear formatting', rte_img_big: 'That image is too large (limit 25 MB, GIF 4 MB).', rte_img_fail: 'Could not read that image.', rte_img_missing: 'Image not available', rte_bad_link: 'Only http(s) and mail links are allowed.', rte_row_add: 'Add row below', rte_col_add: 'Add column right', rte_row_del: 'Delete row', rte_col_del: 'Delete column', rte_table_del: 'Delete table', rte_c_default: 'Default', rte_c_none: 'None', rte_c_red: 'Red', rte_c_orange: 'Orange', rte_c_green: 'Green', rte_c_blue: 'Blue', rte_c_purple: 'Purple', rte_c_gray: 'Gray', rte_c_yellow: 'Yellow', rte_c_pink: 'Pink',
    ed_check: 'Checklist', ed_quote: 'Quote', ed_code: 'Code', ed_link: 'Link', formatting: 'Formatting',
    note_title_ph: 'Note title', note_body_ph: 'Write in Markdown…', pin: 'Pin', unpin: 'Unpin', note_deleted: 'Note deleted', new_note: 'New note', templates: 'Templates',
    tpl_blank: 'Blank note', tpl_meeting: 'Meeting notes', tpl_standup: 'Daily stand-up', tpl_retro: 'Retrospective', tpl_one: '1:1 meeting', tpl_tech: 'Technical doc', tpl_project: 'Project details',
    upcoming: 'Upcoming meetings', meeting_note: 'Meeting note', empty_notes_title: 'No notes yet', empty_notes_text: 'Capture meetings, docs and ideas in Markdown.',
    pick_note_title: 'Select a note', pick_note_text: 'Choose a note from the list or create a new one.',
    // stickies
    new_sticky: 'New sticky', sticky: 'Sticky note', sticky_ph: 'Type a quick note…', sticky_deleted: 'Sticky deleted', sticky_converted: 'Converted to task',
    minimize: 'Minimize', close_sticky: 'Close window (keeps the sticky)', popout: 'Pop out (always on top)', popout_desktop_only: 'Pop-out works in the desktop app.', to_task: 'Convert to task', sticky_gone: 'This sticky no longer exists.',
    empty_stickies_title: 'No sticky notes', empty_stickies_text: 'Jot down something quick. Pin it to keep it on top.',
    // trash
    empty_trash: 'Empty trash', empty_trash_confirm: 'Permanently delete {n} item(s)? This cannot be undone.', empty_trash_title: 'Trash is empty', empty_trash_text: 'Deleted items stay here until you empty the trash.',
    delete_forever: 'Delete forever', delete_forever_confirm: 'This item will be permanently deleted. This cannot be undone.',
    // settings
    set_general: 'General', set_theme: 'Appearance', set_skin: 'Theme', skin_classic: 'Classic', skin_paper: 'Notepad', skin_paper_d: 'Ruled paper', skin_violet: 'Violet', skin_violet_d: 'Notebook, OneNote-like', skin_graphite: 'Graphite', skin_graphite_d: 'Neutral and focused', skin_sepia: 'Sepia', skin_sepia_d: 'Warm, easy on eyes', skin_contrast: 'High contrast', skin_contrast_d: 'Maximum legibility', skin_aurora: 'Aurora', skin_ink: 'Ink', skin_forest: 'Forest', skin_liquid: 'Liquid glass', skin_classic_d: 'Calm and neutral', skin_aurora_d: 'Calm indigo glass', skin_ink_d: 'Editorial monochrome', skin_forest_d: 'Warm and natural', skin_liquid_d: 'Clear, water-like glass', pal_skin: 'Next theme', set_language: 'Language', set_motion: 'Animations', set_motion_d: 'Soft transitions when switching views and opening menus', theme_system: 'System', theme_light: 'Light', theme_dark: 'Dark',
    set_data: 'Data & backup', data_where_browser: 'Your data is stored locally in this browser. Export regularly to keep a backup file.',
    data_where_desktop: 'Your data is stored in the "data" folder next to the app, with automatic backups.',
    export_json: 'Export JSON', export_md_all: 'Export Markdown', import: 'Import', export_note: 'JSON is a full backup you can import on another computer. Your Azure DevOps token is never exported.',
    last_export: 'Last export', exported: 'Exported', open_data_folder: 'Open data folder',
    import_counts: 'File contains {tasks} tasks, {notes} notes, {stickies} stickies.', import_merge: 'Merge into current data', import_replace: 'Replace current data',
    import_replace_confirm: 'All current data will be replaced by the file. Continue?', imported: 'Import complete',
    wipe: 'Delete all data', wipe_confirm: 'Delete every task, note and sticky? Export first if you need a backup.', wiped: 'All data deleted',
    set_ado: 'Azure DevOps', set_ado_desc: 'Optional. Pull your work items as tasks. Off by default; nothing is sent anywhere until you enable it.',
    ado_org: 'Organization', ado_org_hint: 'Name or full URL, e.g. contoso or https://dev.azure.com/contoso', ado_project: 'Project', ado_pat: 'Personal access token',
    ado_pat_hint: 'Needs Work Items (Read; Read & write for status push).', ado_wiql: 'Query (WIQL)', ado_wiql_hint: 'Leave empty to use items assigned to you.',
    ado_push: 'Push status changes', ado_push_hint: 'When you change a linked task, update the work item state.', ado_states: 'State names',
    ado_pat_storage: 'The token is stored only on this device and is excluded from exports.', test_connection: 'Test connection', testing: 'Testing…', ado_connected: 'Connected.',
    sync_now: 'Sync now', syncing: 'Working…', sync_done: 'Sync complete: {added} added, {updated} updated.', last_sync: 'Last sync',
    set_ics: 'Calendar (ICS) & meetings', set_ics_desc: 'Optional. Load an ICS feed to create meeting notes from upcoming events.', ics_url: 'ICS URL', ics_url_hint: 'A public or secret .ics link.',
    ics_fetch: 'Fetch calendar', ics_paste: 'Or paste ICS text', ics_paste_hint: 'Useful when the URL is blocked from this app.', ics_load_text: 'Load pasted text',
    ics_loaded: '{n} event(s) loaded.', ics_count: '{n} events',
    set_shortcuts: 'Keyboard shortcuts', sc_palette: 'Command palette', sc_new: 'New item in current view', sc_new_sticky: 'New sticky note', sc_views: 'Switch view', sc_search: 'Focus search', sc_close: 'Close panel / dialog', sc_global: 'New sticky from anywhere (desktop app)',
    // errors
    err_invalid_json: 'This file is not valid JSON.', err_invalid_format: 'This file is not a DashNote+ export.', err_network: 'Network error',
    err_ado_no_org: 'Enter your organization first.', err_ado_no_pat: 'Enter your personal access token first.', err_ado_auth: 'Authentication failed. Check the token and organization.',
    err_ado_forbidden: 'Access denied. The token lacks the needed scope.', err_ado_notfound: 'Organization or project not found.', err_ado_http_n: 'Azure DevOps returned HTTP {n}.',
    set_cloud: 'Cloud backup', set_cloud_desc: 'Optional. Back up your data to your own Google Drive or OneDrive in the background. Off by default; the app works fully offline without it. Only the app\'s private cloud folder is used.',
    cloud_provider: 'Provider', cloud_google: 'Google Drive', cloud_microsoft: 'OneDrive', cloud_client_id: 'OAuth Client ID', cloud_client_id_hint: 'Create your own in the Google Cloud / Microsoft Entra console (desktop app). Stored encrypted on this device.',
    cloud_client_secret: 'Client secret', cloud_client_secret_hint: 'Google only. Stored encrypted on this device.', cloud_save_client: 'Save credentials', cloud_saved: 'Saved. Now sign in.',
    cloud_connect: 'Sign in', cloud_waiting: 'Finish signing in in your browser…', cloud_connected: 'Connected.', cloud_disconnect: 'Disconnect', cloud_backup_now: 'Back up now', cloud_backed_up: 'Backed up.',
    cloud_auto: 'Automatic backup', cloud_auto_hint: 'Every 15 minutes while the app is open, only when data changed. Keeps a daily copy for 7 days.', cloud_last: 'Last backup', cloud_never: 'never',
    cloud_restore: 'Restore', cloud_restore_pick: 'Backup to restore', cloud_load_list: 'Show backups', cloud_restore_confirm: 'Replace all current data with this backup? A local safety copy is made first.', cloud_restored: 'Restored.', cloud_none: 'No backups found.',
    cloud_browser_only: 'Cloud backup is available in the desktop app.', cloud_note: 'Tokens never leave this device and are excluded from exports. The Azure DevOps token is not uploaded.',
    err_cloud_no_encryption: 'This device has no secure key store; cloud sign-in is disabled.', err_cloud_bad_client: 'Check the Client ID (and secret for Google).', err_cloud_no_client: 'Save your Client ID first.',
    err_cloud_login_timeout: 'Sign-in timed out.', err_cloud_not_connected: 'Not connected.', err_cloud_notfound: 'Backup not found.', err_cloud_no_refresh_token: 'No long-lived token was granted; retry sign-in.', err_invalid_backup: 'That backup file is not valid.',
    err_ics_url: 'Enter a valid http(s) URL.', err_ics_invalid: 'That is not a valid ICS calendar.', err_ics_http_n: 'Calendar server returned HTTP {n}.',
    // shell
    nav_projects: 'Projects', nav_folders: 'Folders', color: 'Color', color_yellow: 'Yellow', color_green: 'Green', color_blue: 'Blue', color_pink: 'Pink', color_purple: 'Purple', color_orange: 'Orange', color_gray: 'Gray', new_project: 'New project', new_folder: 'New folder', project_name: 'Project name', folder_name: 'Folder name', delete_project: 'Delete project', delete_folder: 'Delete folder',
    project_deleted: 'Project deleted', folder_deleted: 'Folder deleted', tags_hdr: 'Tags', saving: 'Saving…', saved: 'Saved', save_error: 'Save failed',
    palette_ph: 'Type a command or search…', palette_empty: 'No matches', pal_go_tasks: 'Go to Tasks', pal_go_notes: 'Go to Notes', pal_go_stickies: 'Go to Sticky notes',
    pal_go_trash: 'Go to Trash', pal_go_settings: 'Open Settings', pal_new_task: 'New task', new_task: 'New task', pal_new_note: 'New note', pal_new_sticky: 'New sticky note',
    pal_theme: 'Toggle theme', pal_lang: 'Switch language', pal_export: 'Export JSON backup', pal_group_actions: 'Actions', pal_group_tasks: 'Tasks', pal_group_notes: 'Notes', pal_group_stickies: 'Stickies',
    search_all: 'Search everything', toggle_sidebar: 'Toggle sidebar', stickies_open: 'Sticky notes', app_name: 'DashNote+', welcome_back: 'Welcome back',
    storage_warn: 'Browser storage is unavailable. Changes will be lost when you close this tab. Export to keep your data.', delete_task_confirm: 'Delete this task?'
  };

  const tr = {
    close: 'Kapat', cancel: 'Vazgeç', ok: 'Tamam', save: 'Kaydet', undo: 'Geri al', add: 'Ekle', delete: 'Sil', edit: 'Düzenle', preview: 'Önizleme', split: 'Bölünmüş',
    back: 'Geri', more: 'Diğer', copied: 'Kopyalandı', copy_md: 'Markdown olarak kopyala', export_md: 'Markdown olarak dışa aktar', untitled: 'Başlıksız', title: 'Başlık',
    status: 'Durum', priority: 'Öncelik', due: 'Son tarih', due_time: 'Saat', project: 'Proje', tags: 'Etiketler', description: 'Açıklama', created: 'Oluşturuldu',
    updated: 'Güncellendi', completed: 'Tamamlandı', remove: 'Kaldır', view: 'Görünüm', sort: 'Sırala', enable: 'Etkinleştir', optional: 'İsteğe bağlı', restore: 'Geri yükle', restored: 'Geri yüklendi',
    projects: 'Projeler', folders: 'Klasörler', rename: 'Yeniden adlandır', search: 'Ara', loading: 'Yükleniyor…', skip_to_content: 'İçeriğe geç',
    nav_tasks: 'Görevler', nav_notes: 'Notlar', nav_stickies: 'Yapışkan notlar', nav_trash: 'Çöp kutusu', nav_settings: 'Ayarlar',
    ado_push_failed: 'Azure DevOps güncellenemedi: {err}', task_deleted: 'Görev silindi', f_all: 'Tümü', f_today: 'Bugün', f_week: 'Bu hafta', f_done: 'Tamamlanan', f_inbox: 'Gelen kutusu',
    mark_open: 'Tamamlanmadı olarak işaretle', mark_done: 'Tamamlandı olarak işaretle',
    quick_ph: 'Görev ekle… (#etiket @proje !yüksek)', quick_ph_short: 'Görev ekle…', quick_hint: 'Eklemek için Enter · #etiket @proje !yüksek yarın', drop_here: 'Buraya bırak', filter_ph: 'Filtrele…',
    s_todo: 'Yapılacak', s_doing: 'Sürüyor', s_done: 'Bitti', p_low: 'Düşük', p_normal: 'Normal', p_high: 'Yüksek', p_urgent: 'Acil',
    v_list: 'Liste', v_kanban: 'Pano', sort_manual: 'Elle', sort_due: 'Son tarih', sort_priority: 'Öncelik', sort_created: 'En yeni',
    no_results: 'Sonuç bulunamadı', no_results_hint: 'Başka bir arama deneyin.',
    empty_tasks_title: 'Henüz görev yok', empty_tasks_text: 'Yukarıya yazıp Enter\'a basarak ilk görevini ekle.',
    empty_today_title: 'Bugün için bir şey yok', empty_today_text: 'Sakin günün tadını çıkar ya da bir plan yap.',
    empty_done_title: 'Henüz tamamlanan yok', empty_done_text: 'Bitirdiğin görevler burada görünür.',
    empty_list_title: 'Burada görev yok', empty_list_text: 'Yukarıdaki kutuyla bir tane ekle.',
    task_details: 'Görev ayrıntıları', d_today: 'Bugün', d_tomorrow: 'Yarın', d_nextweek: 'Gelecek hafta', d_clear: 'Temizle', no_project: 'Proje yok', add_tag: 'Etiket ekle…',
    desc_ph: 'Ayrıntı ekle (Markdown desteklenir)…', nothing_yet: 'Henüz bir şey yok.', open_in_ado: 'Azure DevOps\'ta aç', err_generic: 'Bir şeyler ters gitti.',
    n_pinned: 'Sabitlenen', n_all: 'Tüm notlar', n_unfiled: 'Klasörsüz', ed_link_text: 'bağlantı metni', ed_bold: 'Kalın', ed_italic: 'İtalik', ed_heading: 'Başlık', ed_list: 'Liste',
    to_note: 'Nota dönüştür', to_sticky: 'Yapışkan nota gönder', duplicate: 'Çoğalt', duplicated: 'Çoğaltıldı', copy_suffix: '(kopya)', sticky_to_note_done: 'Yapışkan not, nota dönüştürüldü', note_to_sticky_done: 'Yeni yapışkan nota gönderildi', open: 'Aç',
    rte_underline: 'Altı çizili', rte_strike: 'Üstü çizili', rte_highlight: 'Vurgula', rte_color: 'Yazı rengi', rte_style: 'Paragraf stili', rte_h_normal: 'Normal metin', rte_h1: 'Başlık 1', rte_h2: 'Başlık 2', rte_h3: 'Başlık 3', rte_ol: 'Numaralı liste', rte_table: 'Tablo', rte_image: 'Görsel ekle', rte_hr: 'Ayırıcı çizgi', rte_undo: 'Geri al', rte_redo: 'Yinele', rte_clear: 'Biçimi temizle', rte_img_big: 'Görsel çok büyük (sınır 25 MB, GIF 4 MB).', rte_img_fail: 'Görsel okunamadı.', rte_img_missing: 'Görsel bulunamadı', rte_bad_link: 'Yalnızca http(s) ve e-posta bağlantılarına izin verilir.', rte_row_add: 'Altına satır ekle', rte_col_add: 'Sağına sütun ekle', rte_row_del: 'Satırı sil', rte_col_del: 'Sütunu sil', rte_table_del: 'Tabloyu sil', rte_c_default: 'Varsayılan', rte_c_none: 'Yok', rte_c_red: 'Kırmızı', rte_c_orange: 'Turuncu', rte_c_green: 'Yeşil', rte_c_blue: 'Mavi', rte_c_purple: 'Mor', rte_c_gray: 'Gri', rte_c_yellow: 'Sarı', rte_c_pink: 'Pembe',
    ed_check: 'Kontrol listesi', ed_quote: 'Alıntı', ed_code: 'Kod', ed_link: 'Bağlantı', formatting: 'Biçimlendirme',
    note_title_ph: 'Not başlığı', note_body_ph: 'Markdown ile yaz…', pin: 'Sabitle', unpin: 'Sabitlemeyi kaldır', note_deleted: 'Not silindi', new_note: 'Yeni not', templates: 'Şablonlar',
    tpl_blank: 'Boş not', tpl_meeting: 'Toplantı notu', tpl_standup: 'Günlük stand-up', tpl_retro: 'Retrospektif', tpl_one: 'Birebir görüşme', tpl_tech: 'Teknik doküman', tpl_project: 'Proje detayları',
    upcoming: 'Yaklaşan toplantılar', meeting_note: 'Toplantı notu', empty_notes_title: 'Henüz not yok', empty_notes_text: 'Toplantı, doküman ve fikirlerini Markdown ile kaydet.',
    pick_note_title: 'Bir not seç', pick_note_text: 'Listeden bir not seç ya da yenisini oluştur.',
    new_sticky: 'Yeni yapışkan', sticky: 'Yapışkan not', sticky_ph: 'Hızlı bir not yaz…', sticky_deleted: 'Yapışkan silindi', sticky_converted: 'Göreve dönüştürüldü',
    minimize: 'Küçült', close_sticky: 'Pencereyi kapat (not silinmez)', popout: 'Ayır (her zaman üstte)', popout_desktop_only: 'Ayırma özelliği masaüstü uygulamasında çalışır.', to_task: 'Göreve dönüştür', sticky_gone: 'Bu yapışkan not artık yok.',
    empty_stickies_title: 'Yapışkan not yok', empty_stickies_text: 'Hızlıca bir şey not al. Üstte kalması için sabitle.',
    empty_trash: 'Çöpü boşalt', empty_trash_confirm: '{n} öğe kalıcı olarak silinsin mi? Bu geri alınamaz.', empty_trash_title: 'Çöp kutusu boş', empty_trash_text: 'Silinenler, çöpü boşaltana kadar burada kalır.',
    delete_forever: 'Kalıcı olarak sil', delete_forever_confirm: 'Bu öğe kalıcı olarak silinecek. Bu geri alınamaz.',
    set_general: 'Genel', set_theme: 'Görünüm', set_skin: 'Tema', skin_classic: 'Klasik', skin_paper: 'Not defteri', skin_paper_d: 'Çizgili kâğıt', skin_violet: 'Mor defter', skin_violet_d: 'OneNote havasında', skin_graphite: 'Grafit', skin_graphite_d: 'Nötr ve odaklı', skin_sepia: 'Sepya', skin_sepia_d: 'Sıcak, gözü yormaz', skin_contrast: 'Yüksek karşıtlık', skin_contrast_d: 'En okunaklı', skin_aurora: 'Aurora', skin_ink: 'Mürekkep', skin_forest: 'Orman', skin_liquid: 'Sıvı cam', skin_classic_d: 'Sakin ve nötr', skin_aurora_d: 'Sakin çivit cam', skin_ink_d: 'Editoryal siyah-beyaz', skin_forest_d: 'Sıcak ve doğal', skin_liquid_d: 'Saydam, su gibi cam', pal_skin: 'Sonraki tema', set_language: 'Dil', set_motion: 'Animasyonlar', set_motion_d: 'Ekran geçişlerinde ve menülerde yumuşak geçiş', theme_system: 'Sistem', theme_light: 'Açık', theme_dark: 'Koyu',
    set_data: 'Veri ve yedek', data_where_browser: 'Verilerin bu tarayıcıda yerel olarak saklanır. Yedek için düzenli dışa aktar.',
    data_where_desktop: 'Verilerin uygulamanın yanındaki "data" klasöründe, otomatik yedeklerle saklanır.',
    export_json: 'JSON dışa aktar', export_md_all: 'Markdown dışa aktar', import: 'İçe aktar', export_note: 'JSON tam yedektir; başka bir bilgisayarda içe aktarabilirsin. Azure DevOps token\'ı asla dışa aktarılmaz.',
    last_export: 'Son dışa aktarma', exported: 'Dışa aktarıldı', open_data_folder: 'Veri klasörünü aç',
    import_counts: 'Dosyada {tasks} görev, {notes} not, {stickies} yapışkan var.', import_merge: 'Mevcut verilerle birleştir', import_replace: 'Mevcut verilerin yerine koy',
    import_replace_confirm: 'Tüm mevcut veriler dosyadakiyle değiştirilecek. Devam edilsin mi?', imported: 'İçe aktarma tamam',
    wipe: 'Tüm verileri sil', wipe_confirm: 'Tüm görev, not ve yapışkanlar silinsin mi? Yedek gerekiyorsa önce dışa aktar.', wiped: 'Tüm veriler silindi',
    set_ado: 'Azure DevOps', set_ado_desc: 'İsteğe bağlı. İş öğelerini görev olarak çek. Varsayılan kapalı; sen açana kadar hiçbir yere veri gitmez.',
    ado_org: 'Organizasyon', ado_org_hint: 'Ad veya tam URL, örn. contoso ya da https://dev.azure.com/contoso', ado_project: 'Proje', ado_pat: 'Kişisel erişim token\'ı',
    ado_pat_hint: 'Work Items (Okuma; durum göndermek için Okuma ve yazma) yetkisi gerekir.', ado_wiql: 'Sorgu (WIQL)', ado_wiql_hint: 'Boş bırakırsan sana atanan öğeler çekilir.',
    ado_push: 'Durum değişikliklerini gönder', ado_push_hint: 'Bağlı görevi değiştirdiğinde iş öğesinin durumunu günceller.', ado_states: 'Durum adları',
    ado_pat_storage: 'Token yalnızca bu cihazda saklanır ve dışa aktarmaya dahil edilmez.', test_connection: 'Bağlantıyı dene', testing: 'Deneniyor…', ado_connected: 'Bağlandı.',
    sync_now: 'Şimdi eşitle', syncing: 'Çalışıyor…', sync_done: 'Eşitleme tamam: {added} eklendi, {updated} güncellendi.', last_sync: 'Son eşitleme',
    set_ics: 'Takvim (ICS) ve toplantılar', set_ics_desc: 'İsteğe bağlı. Yaklaşan etkinliklerden toplantı notu üretmek için ICS yükle.', ics_url: 'ICS URL', ics_url_hint: 'Genel veya gizli bir .ics bağlantısı.',
    ics_fetch: 'Takvimi getir', ics_paste: 'Ya da ICS metnini yapıştır', ics_paste_hint: 'URL bu uygulamadan engelleniyorsa işe yarar.', ics_load_text: 'Yapıştırılanı yükle',
    ics_loaded: '{n} etkinlik yüklendi.', ics_count: '{n} etkinlik',
    set_shortcuts: 'Klavye kısayolları', sc_palette: 'Komut paleti', sc_new: 'Bu görünümde yeni öğe', sc_new_sticky: 'Yeni yapışkan not', sc_views: 'Görünüm değiştir', sc_search: 'Aramaya odaklan', sc_close: 'Paneli / pencereyi kapat', sc_global: 'Her yerden yeni yapışkan (masaüstü uygulaması)',
    err_invalid_json: 'Bu dosya geçerli bir JSON değil.', err_invalid_format: 'Bu dosya bir DashNote+ dışa aktarımı değil.', err_network: 'Ağ hatası',
    err_ado_no_org: 'Önce organizasyonu gir.', err_ado_no_pat: 'Önce kişisel erişim token\'ını gir.', err_ado_auth: 'Kimlik doğrulanamadı. Token ve organizasyonu kontrol et.',
    err_ado_forbidden: 'Erişim reddedildi. Token\'da gerekli yetki yok.', err_ado_notfound: 'Organizasyon veya proje bulunamadı.', err_ado_http_n: 'Azure DevOps HTTP {n} döndürdü.',
    set_cloud: 'Bulut yedeği', set_cloud_desc: 'İsteğe bağlı. Verini arka planda kendi Google Drive ya da OneDrive hesabına yedekle. Varsayılan kapalı; olmadan da uygulama tamamen çevrimdışı çalışır. Yalnızca uygulamaya özel gizli klasör kullanılır.',
    cloud_provider: 'Sağlayıcı', cloud_google: 'Google Drive', cloud_microsoft: 'OneDrive', cloud_client_id: 'OAuth Client ID', cloud_client_id_hint: 'Google Cloud / Microsoft Entra konsolunda kendin oluştur (masaüstü uygulaması). Bu cihazda şifreli saklanır.',
    cloud_client_secret: 'Client secret', cloud_client_secret_hint: 'Yalnızca Google. Bu cihazda şifreli saklanır.', cloud_save_client: 'Bilgileri kaydet', cloud_saved: 'Kaydedildi. Şimdi giriş yap.',
    cloud_connect: 'Giriş yap', cloud_waiting: 'Tarayıcıda girişi tamamla…', cloud_connected: 'Bağlandı.', cloud_disconnect: 'Bağlantıyı kes', cloud_backup_now: 'Şimdi yedekle', cloud_backed_up: 'Yedeklendi.',
    cloud_auto: 'Otomatik yedek', cloud_auto_hint: 'Uygulama açıkken 15 dakikada bir, yalnızca veri değiştiyse. 7 gün boyunca günlük kopya tutar.', cloud_last: 'Son yedek', cloud_never: 'hiç',
    cloud_restore: 'Geri yükle', cloud_restore_pick: 'Geri yüklenecek yedek', cloud_load_list: 'Yedekleri göster', cloud_restore_confirm: 'Mevcut tüm veri bu yedekle değiştirilsin mi? Önce yerel bir güvenlik kopyası alınır.', cloud_restored: 'Geri yüklendi.', cloud_none: 'Yedek bulunamadı.',
    cloud_browser_only: 'Bulut yedeği masaüstü uygulamasında kullanılabilir.', cloud_note: 'Token\'lar bu cihazdan çıkmaz ve dışa aktarmaya dahil edilmez. Azure DevOps token\'ı yüklenmez.',
    err_cloud_no_encryption: 'Bu cihazda güvenli anahtar deposu yok; bulut girişi kapalı.', err_cloud_bad_client: 'Client ID\'yi (Google için secret\'ı da) kontrol et.', err_cloud_no_client: 'Önce Client ID\'ni kaydet.',
    err_cloud_login_timeout: 'Giriş zaman aşımına uğradı.', err_cloud_not_connected: 'Bağlı değil.', err_cloud_notfound: 'Yedek bulunamadı.', err_cloud_no_refresh_token: 'Kalıcı token verilmedi; girişi yeniden dene.', err_invalid_backup: 'Bu yedek dosyası geçerli değil.',
    err_ics_url: 'Geçerli bir http(s) URL gir.', err_ics_invalid: 'Bu geçerli bir ICS takvimi değil.', err_ics_http_n: 'Takvim sunucusu HTTP {n} döndürdü.',
    nav_projects: 'Projeler', nav_folders: 'Klasörler', color: 'Renk', color_yellow: 'Sarı', color_green: 'Yeşil', color_blue: 'Mavi', color_pink: 'Pembe', color_purple: 'Mor', color_orange: 'Turuncu', color_gray: 'Gri', new_project: 'Yeni proje', new_folder: 'Yeni klasör', project_name: 'Proje adı', folder_name: 'Klasör adı', delete_project: 'Projeyi sil', delete_folder: 'Klasörü sil',
    project_deleted: 'Proje silindi', folder_deleted: 'Klasör silindi', tags_hdr: 'Etiketler', saving: 'Kaydediliyor…', saved: 'Kaydedildi', save_error: 'Kaydedilemedi',
    palette_ph: 'Komut yaz ya da ara…', palette_empty: 'Eşleşme yok', pal_go_tasks: 'Görevlere git', pal_go_notes: 'Notlara git', pal_go_stickies: 'Yapışkan notlara git',
    pal_go_trash: 'Çöp kutusuna git', pal_go_settings: 'Ayarları aç', pal_new_task: 'Yeni görev', new_task: 'Yeni görev', pal_new_note: 'Yeni not', pal_new_sticky: 'Yeni yapışkan not',
    pal_theme: 'Temayı değiştir', pal_lang: 'Dili değiştir', pal_export: 'JSON yedeği dışa aktar', pal_group_actions: 'Eylemler', pal_group_tasks: 'Görevler', pal_group_notes: 'Notlar', pal_group_stickies: 'Yapışkanlar',
    search_all: 'Her şeyde ara', toggle_sidebar: 'Kenar çubuğunu aç/kapat', stickies_open: 'Yapışkan notlar', app_name: 'DashNote+', welcome_back: 'Tekrar hoş geldin',
    storage_warn: 'Tarayıcı depolaması kullanılamıyor. Sekmeyi kapatınca değişiklikler kaybolur. Verini korumak için dışa aktar.', delete_task_confirm: 'Bu görev silinsin mi?'
  };

  const dicts = { en: en, tr: tr };
  const I = DN.i18n = { lang: 'en', dicts: dicts };
  I.set = function (lang) { I.lang = dicts[lang] ? lang : 'en'; try { document.documentElement.lang = I.lang; } catch (e) { /* no DOM */ } };
  DN.t = function (key, vars) {
    let s = (dicts[I.lang] && dicts[I.lang][key]);
    if (s == null) s = dicts.en[key];
    if (s == null) return key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
    return s;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = I;
})(typeof window !== 'undefined' ? window : globalThis);
