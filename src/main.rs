use eframe::egui;
use egui_extras::TableBuilder;
use pulldown_cmark::{Alignment, Event, Options, Parser, Tag, TagEnd};
use std::collections::HashMap;
use std::ops::Range;
use std::path::PathBuf;

#[derive(Clone)]
struct Piece {
    text: String,
    bold: bool,
    italic: bool,
    code: bool,
}

#[derive(Clone)]
struct TableData {
    header: Vec<String>,
    rows: Vec<Vec<String>>,
    aligns: Vec<Alignment>,
}

#[derive(Clone)]
struct ImgInfo {
    alt: String,
    src: String,
    range: Range<usize>,
}

#[derive(Clone)]
struct TableInfo {
    data: TableData,
    range: Range<usize>,
}

struct TableEdit {
    data: TableData,
    range: Range<usize>,
}

struct AppState {
    source: String,
    file_path: Option<PathBuf>,
    dirty: bool,
    textures: HashMap<String, egui::TextureHandle>,
    images: Vec<ImgInfo>,
    tables: Vec<TableInfo>,
    editing_table: Option<TableEdit>,
    pending_image: Option<(Range<usize>, String)>,
    status: String,
}

impl AppState {
    fn new(initial: String) -> Self {
        Self {
            source: initial,
            file_path: None,
            dirty: false,
            textures: HashMap::new(),
            images: Vec::new(),
            tables: Vec::new(),
            editing_table: None,
            pending_image: None,
            status: "Ready".to_string(),
        }
    }

    fn load_texture(&mut self, ctx: &egui::Context, path: &str) -> Option<egui::TextureHandle> {
        if let Some(t) = self.textures.get(path) {
            return Some(t.clone());
        }
        let img = image::open(path).ok()?;
        let rgba = img.to_rgba8();
        let size = [rgba.width() as usize, rgba.height() as usize];
        let pixels = rgba.into_raw();
        let color_image = egui::ColorImage::from_rgba_unmultiplied(size, &pixels);
        let tex = ctx.load_texture(path, color_image, egui::TextureOptions::default());
        self.textures.insert(path.to_string(), tex.clone());
        Some(tex)
    }

    fn open_file(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("Markdown", &["md", "markdown", "mdown", "mkd"])
            .add_filter("All", &["*"])
            .pick_file()
        {
            match std::fs::read_to_string(&path) {
                Ok(s) => {
                    self.source = s;
                    self.file_path = Some(path);
                    self.dirty = false;
                    self.textures.clear();
                    self.status = "Opened".to_string();
                }
                Err(e) => self.status = format!("Open failed: {}", e),
            }
        }
    }

    fn save_file(&mut self) {
        if let Some(path) = &self.file_path {
            let path = path.clone();
            match std::fs::write(&path, &self.source) {
                Ok(()) => {
                    self.dirty = false;
                    self.status = format!("Saved {}", path.display());
                }
                Err(e) => self.status = format!("Save failed: {}", e),
            }
        } else {
            self.save_file_as();
        }
    }

    fn save_file_as(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("Markdown", &["md", "markdown"])
            .save_file()
        {
            match std::fs::write(&path, &self.source) {
                Ok(()) => {
                    self.file_path = Some(path.clone());
                    self.dirty = false;
                    self.status = format!("Saved {}", path.display());
                }
                Err(e) => self.status = format!("Save failed: {}", e),
            }
        }
    }

    fn render_markdown(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        self.images.clear();
        self.tables.clear();

        let source = self.source.clone();
        let options = Options::all();
        let parser = Parser::new_ext(&source, options).into_offset_iter();

        // Style flags
        let mut bold = false;
        let mut italic = false;
        let mut code_inline = false;
        let mut pieces: Vec<Piece> = Vec::new();
        let mut heading_level: Option<u8> = None;
        let mut heading_text = String::new();
        let mut in_para = false;
        let mut in_code_block = false;
        let mut code_block_text = String::new();
        let mut code_block_lang = String::new();
        let mut list_depth: usize = 0;
        let mut in_item = false;
        let mut item_pieces: Vec<Piece> = Vec::new();
        let mut in_blockquote = false;

        // table state
        let mut table_aligns: Vec<Alignment> = Vec::new();
        let mut table_header: Vec<String> = Vec::new();
        let mut table_rows: Vec<Vec<String>> = Vec::new();
        let mut current_row: Vec<String> = Vec::new();
        let mut current_cell = String::new();
        let mut in_cell = false;
        let mut in_table_head = false;
        let mut in_table = false;
        let mut table_range_start: usize = 0;
        let mut in_image = false;
        let mut image_alt = String::new();
        let mut image_src = String::new();
        let mut image_range_start: usize = 0;

        for (event, range) in parser {
            match event {
                Event::Start(Tag::Heading { level, .. }) => {
                    heading_level = Some(level as u8);
                    heading_text.clear();
                }
                Event::End(TagEnd::Heading(_)) => {
                    if let Some(lvl) = heading_level.take() {
                        let size = match lvl {
                            1 => 24.0,
                            2 => 20.0,
                            3 => 17.0,
                            _ => 15.0,
                        };
                        ui.label(egui::RichText::new(&heading_text).size(size).strong());
                        ui.add_space(4.0);
                    }
                }
                Event::Start(Tag::Paragraph) => {
                    in_para = true;
                    pieces.clear();
                }
                Event::End(TagEnd::Paragraph) => {
                    in_para = false;
                    let pieces = std::mem::take(&mut pieces);
                    ui.horizontal_wrapped(|ui| {
                        for p in &pieces {
                            let mut rt = egui::RichText::new(&p.text);
                            if p.bold { rt = rt.strong(); }
                            if p.italic { rt = rt.italics(); }
                            if p.code { rt = rt.monospace().background_color(egui::Color32::from_gray(40)); }
                            ui.label(rt);
                        }
                    });
                    ui.add_space(6.0);
                }
                Event::Start(Tag::Strong) => bold = true,
                Event::End(TagEnd::Strong) => bold = false,
                Event::Start(Tag::Emphasis) => italic = true,
                Event::End(TagEnd::Emphasis) => italic = false,
                Event::Start(Tag::Link { .. }) => {}
                Event::End(TagEnd::Link) => {}
                Event::Start(Tag::Image { dest_url, .. }) => {
                    in_image = true;
                    image_alt.clear();
                    image_src = dest_url.to_string();
                    image_range_start = range.start;
                }
                Event::End(TagEnd::Image) => {
                    in_image = false;
                    let info = ImgInfo {
                        alt: image_alt.clone(),
                        src: image_src.clone(),
                        range: image_range_start..range.end,
                    };
                    let idx = self.images.len();
                    self.images.push(info.clone());

                    // render
                    if let Some(tex) = self.load_texture(ctx, &image_src) {
                        let size = tex.size_vec2();
                        let scale = (400.0 / size.x).min(1.0);
                        ui.add(egui::Image::new(&tex).fit_to_exact_size(size * scale));
                    } else {
                        ui.label(format!("[image not found: {}]", image_src));
                    }
                    ui.horizontal(|ui| {
                        if ui.small_button("Change…").clicked() {
                            self.pending_image = Some((info.range.clone(), info.alt.clone()));
                        }
                        ui.small(format!("{}", image_src));
                    });
                    ui.add_space(6.0);
                }
                Event::Start(Tag::List(_)) => {
                    list_depth += 1;
                }
                Event::End(TagEnd::List(_)) => {
                    if list_depth > 0 { list_depth -= 1; }
                    ui.add_space(4.0);
                }
                Event::Start(Tag::Item) => {
                    in_item = true;
                    item_pieces.clear();
                }
                Event::End(TagEnd::Item) => {
                    in_item = false;
                    let indent = list_depth.saturating_sub(1) * 16;
                    ui.horizontal(|ui| {
                        ui.add_space(indent as f32);
                        ui.label("•");
                        let pieces = std::mem::take(&mut item_pieces);
                        ui.horizontal_wrapped(|ui| {
                            for p in &pieces {
                                let mut rt = egui::RichText::new(&p.text);
                                if p.bold { rt = rt.strong(); }
                                if p.italic { rt = rt.italics(); }
                                if p.code { rt = rt.monospace(); }
                                ui.label(rt);
                            }
                        });
                    });
                }
                Event::Start(Tag::BlockQuote(_)) => {
                    in_blockquote = true;
                }
                Event::End(TagEnd::BlockQuote(_)) => {
                    in_blockquote = false;
                }
                Event::Start(Tag::CodeBlock(kind)) => {
                    in_code_block = true;
                    code_block_text.clear();
                    code_block_lang = match kind {
                        pulldown_cmark::CodeBlockKind::Fenced(l) => l.to_string(),
                        _ => String::new(),
                    };
                }
                Event::End(TagEnd::CodeBlock) => {
                    in_code_block = false;
                    egui::Frame::default()
                        .fill(egui::Color32::from_gray(30))
                        .inner_margin(8.0)
                        .show(ui, |ui| {
                            ui.label(egui::RichText::new(&code_block_text).monospace().size(12.0));
                        });
                    ui.add_space(6.0);
                }
                Event::Start(Tag::Table(aligns)) => {
                    in_table = true;
                    table_aligns = aligns;
                    table_header.clear();
                    table_rows.clear();
                    table_range_start = range.start;
                }
                Event::Start(Tag::TableHead) => {
                    in_table_head = true;
                }
                Event::End(TagEnd::TableHead) => {
                    in_table_head = false;
                }
                Event::Start(Tag::TableRow) => {
                    current_row.clear();
                }
                Event::End(TagEnd::TableRow) => {
                    if in_table_head {
                        table_header = std::mem::take(&mut current_row);
                    } else {
                        table_rows.push(std::mem::take(&mut current_row));
                    }
                }
                Event::Start(Tag::TableCell) => {
                    in_cell = true;
                    current_cell.clear();
                }
                Event::End(TagEnd::TableCell) => {
                    in_cell = false;
                    current_row.push(std::mem::take(&mut current_cell));
                }
                Event::End(TagEnd::Table) => {
                    in_table = false;
                    let data = TableData {
                        header: table_header.clone(),
                        rows: table_rows.clone(),
                        aligns: table_aligns.clone(),
                    };
                    let info = TableInfo {
                        data: data.clone(),
                        range: table_range_start..range.end,
                    };
                    let idx = self.tables.len();
                    self.tables.push(info.clone());

                    // render table
                    if !data.header.is_empty() {
                        let mut tb = TableBuilder::new(ui).striped(true).resizable(true);
                        for _ in &data.header {
                            tb = tb.column(egui_extras::Column::auto());
                        }
                        let table = tb.header(20.0, |mut h| {
                            for c in &data.header {
                                h.col(|ui| { ui.strong(c); });
                            }
                        });
                        table.body(|mut body| {
                            for row in &data.rows {
                                body.row(18.0, |mut r| {
                                    for c in row {
                                        r.col(|ui| { ui.label(c); });
                                    }
                                });
                            }
                        });
                    }
                    ui.horizontal(|ui| {
                        if ui.small_button("Edit table").clicked() {
                            self.editing_table = Some(TableEdit {
                                data: data.clone(),
                                range: info.range.clone(),
                            });
                        }
                    });
                    ui.add_space(6.0);
                }
                Event::Rule => {
                    ui.separator();
                    ui.add_space(4.0);
                }
                Event::Text(t) => {
                    if in_image {
                        image_alt.push_str(&t);
                    } else if in_cell {
                        current_cell.push_str(&t);
                    } else if in_code_block {
                        code_block_text.push_str(&t);
                    } else if heading_level.is_some() {
                        heading_text.push_str(&t);
                    } else if in_para {
                        let piece = Piece {
                            text: t.to_string(),
                            bold,
                            italic,
                            code: code_inline,
                        };
                        if in_item {
                            item_pieces.push(piece);
                        } else {
                            pieces.push(piece);
                        }
                    }
                }
                Event::SoftBreak | Event::HardBreak => {
                    if in_cell {
                        current_cell.push(' ');
                    } else if in_para {
                        let piece = Piece {
                            text: " ".to_string(),
                            bold,
                            italic,
                            code: code_inline,
                        };
                        if in_item { item_pieces.push(piece); } else { pieces.push(piece); }
                    }
                }
                Event::Code(t) => {
                    let piece = Piece {
                        text: t.to_string(),
                        bold,
                        italic,
                        code: true,
                    };
                    if in_cell {
                        current_cell.push_str(&t);
                    } else if heading_level.is_some() {
                        heading_text.push_str(&t);
                    } else if in_para {
                        if in_item { item_pieces.push(piece); } else { pieces.push(piece); }
                    }
                }
                _ => {}
            }
            let _ = in_blockquote;
            let _ = list_depth;
            let _ = in_table;
            let _ = in_table_head;
        }
    }
}

impl eframe::App for AppState {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // Menu bar
        egui::TopBottomPanel::top("menu").show(ctx, |ui| {
            egui::menu::bar(ui, |ui| {
                ui.menu_button("File", |ui| {
                    if ui.button("Open…").clicked() {
                        self.open_file();
                        ui.close_menu();
                    }
                    if ui.button("Save").clicked() {
                        self.save_file();
                        ui.close_menu();
                    }
                    if ui.button("Save As…").clicked() {
                        self.save_file_as();
                        ui.close_menu();
                    }
                });
                ui.label(&self.status);
                if self.dirty {
                    ui.label("(unsaved)");
                }
                if let Some(p) = &self.file_path {
                    ui.label(p.display().to_string());
                }
            });
        });

        // Table edit window
        let mut apply = false;
        let mut cancel = false;
        if let Some(edit) = &mut self.editing_table {
            let mut open = true;
            egui::Window::new("Edit table").open(&mut open).show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if ui.button("Add row").clicked() {
                        let n = edit.data.header.len();
                        edit.data.rows.push(vec![String::new(); n]);
                    }
                    if ui.button("Add column").clicked() {
                        edit.data.header.push(format!("Col {}", edit.data.header.len() + 1));
                        for r in &mut edit.data.rows {
                            r.push(String::new());
                        }
                        edit.data.aligns.push(Alignment::None);
                    }
                });
                // header
                ui.horizontal(|ui| {
                    for c in edit.data.header.iter_mut() {
                        ui.add(egui::TextEdit::singleline(c).desired_width(100.0));
                    }
                });
                for row in edit.data.rows.iter_mut() {
                    ui.horizontal(|ui| {
                        for c in row.iter_mut() {
                            ui.add(egui::TextEdit::singleline(c).desired_width(100.0));
                        }
                    });
                }
                ui.horizontal(|ui| {
                    if ui.button("Apply").clicked() { apply = true; }
                    if ui.button("Cancel").clicked() { cancel = true; }
                });
            });
            if !open { cancel = true; }
        }
        if cancel {
            self.editing_table = None;
        }
        if apply {
            if let Some(edit) = self.editing_table.take() {
                let md = table_to_markdown(&edit.data);
                self.source.replace_range(edit.range.clone(), &md);
                self.dirty = true;
                self.status = "Table updated".to_string();
            }
        }

        // Pending image change
        if let Some((range, _alt)) = self.pending_image.take() {
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("Images", &["png", "jpg", "jpeg", "gif", "bmp", "webp", "svg"])
                .pick_file()
            {
                let new_src = path.display().to_string().replace('\\', "/");
                let new_construct = format!("![image]({})", new_src);
                // find matching image construct? use range
                self.source.replace_range(range, &new_construct);
                self.dirty = true;
                self.status = "Image updated".to_string();
            }
        }

        // Main split
        egui::CentralPanel::default().show(ctx, |ui| {
            ui.columns(2, |cols| {
                // Left: source editor
                cols[0].vertical(|ui| {
                    ui.label("Source (Markdown)");
                    let resp = ui.add(
                        egui::TextEdit::multiline(&mut self.source)
                            .code_editor()
                            .desired_width(f32::INFINITY)
                            .desired_rows(40),
                    );
                    if resp.changed() {
                        self.dirty = true;
                    }
                });
                // Right: preview
                cols[1].vertical(|ui| {
                    ui.label("Preview");
                    egui::ScrollArea::vertical().show(ui, |ui| {
                        self.render_markdown(ui, ctx);
                    });
                });
            });
        });

        // track dirty? already
        let _ = &mut self.source;
    }
}

fn table_to_markdown(t: &TableData) -> String {
    let mut s = String::new();
    // header
    s.push('|');
    for c in &t.header {
        s.push_str(&format!(" {} |", c.replace('|', "\\|")));
    }
    s.push('\n');
    // separator
    s.push('|');
    for a in &t.aligns {
        let m = match a {
            Alignment::Left => ":---",
            Alignment::Right => "---:",
            Alignment::Center => ":---:",
            Alignment::None => "---",
        };
        s.push_str(&format!(" {} |", m));
    }
    // ensure aligns count matches header
    if t.aligns.len() < t.header.len() {
        for _ in t.aligns.len()..t.header.len() {
            s.push_str(" --- |");
        }
    }
    s.push('\n');
    for row in &t.rows {
        s.push('|');
        for c in row {
            s.push_str(&format!(" {} |", c.replace('|', "\\|")));
        }
        s.push('\n');
    }
    s
}

fn main() -> eframe::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let initial = if args.len() > 1 {
        std::fs::read_to_string(&args[1]).unwrap_or_default()
    } else {
        String::from("# Untitled\n\nStart typing Markdown on the left.\n")
    };
    let mut app = AppState::new(initial);
    if args.len() > 1 {
        app.file_path = Some(PathBuf::from(&args[1]));
    }

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([1200.0, 800.0]),
        ..Default::default()
    };
    eframe::run_native("Markdown Viewer", options, Box::new(|_cc| Ok(Box::new(app))))
}
