# Progress

Update at the end of every session: tick what is done, set the current step, add a dated line to the session log.

**Current step:** Phase 6 — owner uses v1 for a season and reports fixes. All v1 screens built.

## Phase 0 — Setup
- [x] Requirements analysis and v1 scope agreed
- [x] Project scaffold: React + TS + Vite + Tailwind + Router + Supabase client
- [x] Claude Code memory: CLAUDE.md, docs/, slash commands
- [x] Supabase project `crop-season-app` (ref pwplyirgvgcnzugutirc, ap-southeast-1); migrations 0001 + 0002 applied; security advisor clean
- [x] Owner added GitHub secrets VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY
- [x] UI plan from reference app (docs/ui-plan.md) — awaiting owner approval
- [x] Git repository initialised; first commit made locally
- [x] Pushed to GitHub: https://github.com/bharathmit/crop-season-app
- [x] GitHub Pages deploy workflow (.github/workflows/deploy.yml)

## Phase 1 — Data model
- [x] Design tables, views, RLS in docs/data-model.md
- [x] Owner review and approval (v3)
- [x] Migration 0001_init.sql (tested locally: npm run test:db)
- [x] Seed: 0002_seed_defaults.sql — 26 categories, 105 items, 34 paddy guidance lines

## Phase 2 — Masters
- [x] Auth: email + password login / create account (src/pages/LoginPage.tsx, app/auth.tsx, RequireAuth)
- [x] Call seed_my_defaults() after login (once per page load; idempotent)
- [x] Responsive app shell: bottom bar + floating + (phone), icon sidebar (md), labelled sidebar (lg), quick-add sheet — checked at 360 / 768 / 1280
- [ ] Owner: set Supabase Auth Site URL + redirect URL to the GitHub Pages address; disable sign-ups after creating the account
- [x] Farms CRUD (Farm page: cards, add / edit / delete)
- [x] Machinery CRUD (type chips, cards on phone / table md+)
- [x] Crops CRUD (season, year, acres, harvest) + stage chips list + crop panel (current stage, expense / income / tasks / yield tiles with per acre) + stage editor (add / rename / reorder / hide / delete)
- [x] Migration 0004_crop_current_stage.sql — crops.current_stage_id (first stage on insert) — tested + applied
- [x] Settings: Categories & items editor (crop / farm / machine × expense / income; rename, hide, delete if unused, usual stage, default unit, add), Stage checklist editor (per crop name; Do / Watch / Save lines; start a checklist for another crop), Account (email, sign out)

## Phase 3 — Transactions
- [x] Expense / income entry for crop (stage chips, item default stage, current stage), farm and machinery — qty × rate, subsidy / bonus, live net + per acre, new item inline, Save & add more (TransactionForm; quick add /add/expense, /add/income)
- [x] Bill photo upload (private bills/<uid>/… ; signed link to open)
- [x] Crop panel: expense by stage bars + entries list (tap to edit / delete)
- [x] Farm and machinery entry lists (Farm card totals + /farm/:id/entries; Machinery expense / income / net + /machinery/:id/entries)
- [x] Entries page (EntriesPage) for crop / farm / machine: expense / income / net tiles with per acre, type toggle, stage or category chips with ₹ and ₹/ac, cards on phone / table md+, bill link, tap to edit

## Phase 4 — Tasks
- [x] Migration 0003_tasks.sql (tasks replace crop_checklist) — tested + applied to Supabase
- [x] Tasks page (/tasks): Open / Overdue / Due today / Next 7 days / Done chips, All / Crops / Farm / Machines, grouped by crop › stage, farm, machine; tick; add / edit / delete (TaskForm; quick add /add/task); crop panel 'This stage's tasks' + tasks tile → /tasks?crop=
- [x] Dashboard (Home): farm card + switcher, This month / This year / All time, net profit / income / expense with per acre, crop / farm / machinery net, expense by stage or category, expense vs income last 6 months, crops summary, overdue & due-soon tasks

- [x] Crop Summary: tap a row in Expense by stage / category → popup with that stage's entries grouped by category (or that category's entries grouped by stage), subtotals with per acre and %

## Phase 5 — Reports
- [x] Reports page: crop P&L (revenue, expense, profit with per acre, ROI, cost-benefit, net yield, avg price, profit / qtl, break-even yield + price)
- [x] Expense by stage table (v_crop_stage_summary) + crop panel / dashboard bars
- [x] By category table (v_category_summary) + crops compared per acre
- [x] Overall profit by year: crop + farm + machinery (v_overall_profit)
- [x] CSV download per table + all entries CSV (Excel-ready, UTF-8 BOM); print layout (nav hidden)

- [x] Reports v2: Crops / Machinery / Farm tabs. Crops: dates (season overlap), Active / Closed / All, crop tick list; reports Profit / loss, Compare 2 crops (per acre, A − B), Crops check list (tasks by stage). Machinery / Farm: period, In use / Not in use / All, tick list; Entries list. Every report downloads as PDF (jsPDF + autotable) and Excel (.xlsx, write-excel-file), loaded on demand

- [x] Migration 0006_crop_soil_yield_reason.sql — soil test report, expected vs actual yield (kg; net yield removed), why this crop; v_crop_profit yields in kg

## Phase 6 — Release
- [ ] Confirm live deploy on GitHub Pages with Supabase secrets set
- [ ] Use for one season; collect fixes

## Session log
- 2026-11-02 — Requirements agreed; stack chosen (React + Supabase); project scaffold and Claude Code memory files created. Build passes.
- 2026-11-02 — Added GitHub Pages auto-deploy workflow; router basename + Vite base path for Pages.
- 2026-11-02 — Pushed to GitHub. Pending: owner sets Settings → Pages → Source = GitHub Actions, then re-run the deploy workflow.
- 2026-11-03 — Default stage list agreed (Preparation → Sold, editable per crop). Paddy checklist remapped. Data model Part 1 drafted for review.
- 2026-11-03 — Data model redrafted from owner's Excel tracker: category/item + stage on each expense, subsidy, income with govt bonus, harvest moisture, P&L metrics. Expense item seed list added.
- 2026-11-03 — Rule added: per-acre value shown beside every amount, live in entry forms.
- 2026-11-03 — Data model v3: plots → farms; machinery added; crops/seasons/cycles/harvest merged into crops; expenses + incomes merged into transactions (scope crop/farm/machinery). Farm and machinery categories seeded.
- 2026-11-03 — Data model v3 approved. Wrote 0001_init.sql (9 tables, triggers, RLS, 4 views, bills bucket) and 0002_seed_defaults.sql; local PGlite test passes (figures match owner's Excel). Feature folders renamed to farms / machinery / transactions.
- 2026-11-03 — Created Supabase project crop-season-app (Singapore region); applied 0001_init + 0002_seed_defaults; 9 tables, 4 views, 9 RLS tables, bills bucket verified; advisor: no issues.
- 2026-11-03 — Reviewed owner's reference app (pannai.marutham.com); wrote docs/ui-plan.md (shell, 10 screens, v1 exclusions).
- 2026-11-03 — Added tasks (crop stage / farm / machinery) via 0003_tasks.sql; guidance checklist now copied as tasks; applied to Supabase, advisor clean.
- 2026-11-03 — Standing rule added: responsive UI on every screen (CLAUDE.md › Responsive UI).
- 2026-11-03 — Step 1 done: login + responsive shell (lucide-react icons). Dev-only VITE_UI_PREVIEW=1 skips login for screenshot checks.
- 2026-11-03 — Phase 2 screens: Farm, Machinery, Crops list + panel + stage editor; shared UI (Sheet, form, Chips, EmptyState, AmountWithPerAcre, lib/format, lib/perAcre, lib/useRows). Responsive check at 360/768/1280 with Playwright-mocked Supabase data; fixed stage editor wrap on phone and crop table columns.
- 2026-11-03 — Step 3: expense / income entry + crop panel spend by stage and entries. Live DB sample data loaded for the owner: Sorathur Farm (5 ac), Power Tiller, Paddy White Ponni Samba 2026 (5 ac, stage Seeding), 10 crop expenses from reference app / Excel (₹29,830), machinery diesel ₹2,000 + sample hire-out ₹3,000, sample farm land tax ₹600, 3 own tasks + 34 guidance tasks. Entries marked 'Sample entry' in remarks are invented.
- 2026-11-03 — Step 4: shared EntriesPage (crop / farm / machine), crop panel shows latest 5 + View all, Farm cards with farm totals, Machinery list with expense / income / net. Responsive check at 360/768/1280.
- 2026-11-03 — Step 5: Dashboard + Tasks. Tasks added to the sidebar (phone reaches it from Home and the crop panel). Responsive check at 360/768/1280.
- 2026-11-03 — Reports page with CSV export and print. Responsive check at 360/768/1280 (category table: badge under name, % hidden on phone).
- 2026-11-03 — Settings page done; v1 feature-complete. Responsive check at 360/768/1280 (fixed guidance row layout).
- 2026-11-03 — Fix: Edit expense/income sheet lost the saved item (category reset raced the lookups load). Known gap: entries whose item/category was deactivated still open with a blank item.
- 2026-11-03 — Owner changes: no per acre for farm / machinery; period filter (This month / This year / Custom / All, default This year) on Farm, Machinery and farm / machine entries; category dropdown replaces chips on farm / machine entries; entry form opened from a crop, farm or machine hides the Expense/Income and Crop/Farm/Machine toggles. Responsive check at 360/768/1280.
- 2026-11-03 — Landing pages: Farm / Machinery show current-year totals (period filter kept on entries pages only). 0005_farm_is_active applied to Supabase (advisor: only the existing leaked-password setting). Farm form has In use; Farm page shows active farms. Machinery tabs In use / Not in use. Responsive check at 360/768/1280.
- 2026-11-03 — Entry form farm picker lists farms in use only (plus the entry's own farm when editing / opened from that farm).
- 2026-11-03 — Crop and machine forms: farm picker lists farms in use only (plus the saved farm when editing).
- 2026-11-03 — Farm page: In use / Not in use tabs replace the show-inactive link. Responsive check at 360/768/1280.
- 2026-11-03 — Coloured money tiles (MoneyTiles) on Farm / Machinery / Crops lists; Crops table gets Expense / Income / Net. Home: Custom period, coloured tiles without per acre, Crops summary (active) moved above charts, row selects crop for charts, Net opens crop. Responsive check at 360/768/1280.
- 2026-11-03 — Home: default This year, tasks at end, stage chip in crops summary, chart amount axis. MoneyTiles restyled to owner's reference (crop panel colours, blue Net profit). Responsive check at 360/768/1280.
- 2026-11-03 — Home: tinted sections, coloured linked Crops / Farm / Machinery net tiles, switch-farm icon, Net profit label on two lines, multi-colour expense split. Responsive check at 360/768/1280.
- 2026-11-03 — Home: coloured task rows (overdue red, due soon amber), bold coloured section headings, Stage / Category toggle shows the selected one, coloured chart labels.
- 2026-11-03 — Home: bold tile labels, blue 'due soon', task rows with crop / farm / machine icon sorted by due date (overdue → today → upcoming), violet Crops summary, chart axis colours (months sky, amounts amber), fuchsia crop name, emerald caption.
- 2026-11-03 — Home: Crops summary shows per acre; tile amounts centred with space under the label. Crops list: date range (This month / This year / Custom / All, default This year) beside Add crop, Active / Closed tabs (stage chips removed). Crop page replaces the side panel: Summary (details, current stage with Move to next stage / tap a stage / Edit stages, Expense / Income / Tasks / Net yield / Cash profit tiles with per acre, Expense by stage and by category bars as on Home), Entries (shared EntriesPage, embedded) and Tasks (Open / Done / All, grouped by stage, current stage marked) tabs. Responsive check at 360/768/1280.
- 2026-11-04 — Crops list: period buttons removed (Active shows all active crops); Closed tab has a From / To date search (crop's sowing → harvest overlaps the dates) with Clear. Responsive check at 360/768/1280.
- 2026-11-04 — Amounts back to left-aligned (space under labels kept) on Home and crop page. Closed crops default to the last one year. Edit crop: Current stage picker. Crop Summary: compact details line + one-row current stage with Move to next and Edit stages (tap-a-stage chips removed); Expense by stage / category is one card with a Stage / Category toggle like Home. Responsive check at 360/768/1280.
- 2026-11-04 — Entry form: Stage and Category are dropdowns; stage defaults to the crop's current stage (item's usual stage no longer overrides); 'Others' stage option (created on the crop on first use, listed last, skipped by stage moves). Crop entries: stage dropdown with icon, collapsible stage panels (current stage open) with Expenses / Income sections, stage order then oldest date first; crops open on All. Summary: details line without sowing date / status; 'Change stage' opens a confirm sheet (no one-tap stage change). Responsive check at 360/768/1280.
- 2026-11-04 — Crop Tasks tab: row 1 Overdue / Open / Done, row 2 All + Add task; collapsible stage panels (current open, overdue badge) with Overdue / Open / Done sections. Task form from a crop: no Crop / Farm / Machine tabs, crop fixed, stage defaults to current with 'Others' option (created on first use). Responsive check at 360/768/1280.
- 2026-12-03 — Crop Summary: Expense by stage / category rows open a popup (ExpenseDrilldown) listing the row's entries grouped by the other split, with subtotal, per acre, % and bill link. Responsive check at 360/768/1280.
- 2026-12-03 — Reports rebuilt as Crops / Machinery / Farm tabs with filters, report list and PDF + Excel downloads (one report model → screen, PDF, xlsx). Replaced the old single page (CSV, print, Overall profit by year, all-entries CSV removed). PDF shows 'Rs' (no ₹ glyph in the PDF font). Responsive check at 360/768/1280; downloads checked.
- 2026-12-03 — Reports (owner changes): crop Status order All / Active / Closed (default All); crop tick list → dropdown (name · season · sown month, plus 'All crops in the list'); subtitle = acres · status · sowing to harvest dates; Crop details section (crop page fields); stage and category tables share one layout (amount, per acre, %, total) with income categories separate; headings carry the sowing month; graphs first (stage, category, month expense vs income, compare per acre), then tables, then the crop's entries list. Machinery / Farm entries get category and month graphs. Charts drawn in the PDF; Excel gets their numbers. Responsive check at 360/768/1280; PDF / Excel checked.
- 2026-12-03 — Profit / loss report reworked: crop name 'Paddy (White Ponni) · Samba Nov 2026' (season + sowing month) everywhere; crop details and profit / loss in one table (coloured groups, values right-aligned); stage / category graphs with a Total line, each followed by its table; income by category table before the month graph; expense entries grouped by stage (stage colours, date order) and income entries grouped by category, each with subtotals; final Total (expense, income, net with per acre). PDF / Excel carry the same groups and totals. Responsive check at 360/768/1280.
- 2026-12-04 — PDF redesigned (owner: too much space, full-width stretch): A4 portrait, brand bar + title block, headline tiles (expense, income, net, area), section headings without the crop name (crop banner only when several crops), light rules instead of grid, numbers kept on one line, stage / category tables with a Share bar column (duplicate graphs skipped in PDF and Excel), compact entry tables (item over category, qty × rate, supplier over remarks), running header and Page x of y footer. Screen view unchanged apart from the crop name prefix.
- 2026-12-04 — PDF round 2 (owner markup): report date only under the title; crop details as 4 columns; narrow profit / loss, stage, category and total tables; share bars removed; stage / category names underlined in their own colour, zero-amount stages left out of the PDF; month graph amounts in expense / income colours; group subtotal beside the stage / category name in its colour; zebra rows; table headers tinted by type (expense red, income green, summary blue).
- 2026-12-04 — PDF round 3: coloured headline tiles (expense red, income green, net blue, area amber); crop details compact with bold coloured keys; profit / loss and total tables narrow with bold coloured names; stage / category tables: bar after the name (length = amount, colour per row) instead of underline, same fixed column widths so Amount columns line up; entries tables with navy (expense) / dark green (income) headers, item name and Net in bold.
- 2026-12-04 — PDF round 4: tile per-acre lines bold; profit / loss table starts at ROI (revenue, expense, net are in the tiles); entry group rows bigger bold names and subtotals in one colour (navy / dark green) for every stage; clearer row lines, no vertical lines; Per acre bold; caption 'N entries, sorted by stage order and then by date.'
- 2026-12-04 — One document layout for screen, PDF and Excel (docSections): screen report now matches the PDF (title + report date only, coloured tiles, 4-column crop details, tinted headers by type, bars beside stage / category names, grouped entries with bold item / net / per acre, zebra rows); Excel rebuilt in the same layout (coloured headline cells, tinted headers, zebra rows, bold coloured labels, group rows, text bars, Rs number format, no gridlines). Screen-only graphs for stage / category removed (tables with bars replace them). Phone: bar column hidden, smaller table text.
- 2026-12-13 — Crop page additions (owner): Why this crop (text box), Soil test report (test date, lab, pH, EC, organic carbon, N / P / K, remarks), Harvest = Expected yield (kg) vs Actual yield (kg) with difference and %; gross yield, moisture loss and net yield removed from form, page and reports (columns kept, old gross yield copied into actual). Crop form gets the new fields (expected yield and reason also on Add crop); crop Summary shows a Yield tile (expected / actual / % of expected) and Why this crop + Soil test report cards with edit pencils. Reports: Profit / loss per kg (profit / kg, break-even yield kg / acre, break-even price / kg), new sections Harvest: expected vs actual yield, Soil test report, Why this crop (screen, PDF, Excel); Compare 2 crops gets expected / actual yield, % and reason + soil rows. Migration 0006 tested (npm run test:db) and applied. Responsive check at 360/768/1280; PDF / Excel checked.
