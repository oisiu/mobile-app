# Architecture

## Repository ownership

| Path | Responsibility |
| --- | --- |
| `app/` | Expo Router screens and navigation |
| `src/domain/` | Pure types, validation, tree rules, aggregation, and analytics |
| `src/data/` | SQLite schema, migrations, and repository operations |
| `src/features/` | UI coordination, shared components, and feature logic |
| `src/{i18n,theme,utils}/` | Application-wide support code |
| `tests/` | Automated mobile tests |

The root owns the single Expo app, manifest, lockfile, CI, and documentation. Runtime assets live in `assets/`, marketplace material in `store/`, and public policies/support in the separate `oisiu/legal` repository. Do not scaffold empty future directories.

## Runtime boundaries

Current flow: **screens/components → AppProvider or HabitRepository → Expo SQLite**.

- **Persistence:** `HabitRepository` is the persistence and application-operation boundary. SQL stays in `src/data/`; domain code imports no React, Expo, SQLite, or Drizzle modules. Drizzle declares schema; explicit SQL migrations upgrade it. `data/habitRows.ts` owns row mapping, habit inserts, sibling normalization, and the General-child transitions shared by the repository and hierarchy saves.
- **Hierarchy saves:** `data/treeWrites.ts` owns one transaction covering updates, preorder creations with temporary parent keys, staged deletions, attachments, historical conversions, and final sibling order (`data/treeOrder.ts`, planned by the pure `domain/siblingOrder.ts`). `domain/treeAttachments.ts` validates attachments; `domain/habitTypeChange.ts` plans conversions. [Database](DATABASE.md) owns integrity guarantees.
- **Snapshots:** `AppProvider` opens/migrates SQLite and publishes habit/entry snapshots together in one state update. Entry saves reload only affected dates, including both ends of a move, and retain the habit array. Habit edits retain entries, indexes and pending history when IDs, parent links, types and General roles match. Structural changes and recovery after a failed read reload the full snapshot. Refresh requests run in order, so older reads cannot overwrite newer publications; a failed request does not block later ones. Startup and post-import refresh read all habits and the latest 60 local days. An indexed lookup finds the last older record. Readiness requires the initial snapshot; failed startup connections close before a guarded retry.
- **Activity snapshots:** `HabitRepository.activity` reads only habit ID, local date and numeric value into `ActivityEntry` for all dates, including startup, refreshes and single-day patches. Explicit zero and absence remain distinct. String sharing is local to each SQLite read. Editors retrieve full `Entry` metadata for the selected day or conversion branch before review, then validate the reviewed records again inside the write transaction. Exports read complete records from SQLite.
- **Progressive history:** `provider/historyLoader.ts` tracks inclusive gaps. It reads up to 90 days per turn, skips empty intervals using the date index and prioritizes short visible ranges registered by `useHistoryRange` before longer requests. Uninterrupted streaks double their requested window while readiness checks use the exact required dates. Background work uses the same queue as refreshes. Each private batch contains only unpublished dates and joins the latest editable snapshot when a requested range completes, loading finishes or a read fails. Entries and gaps publish together. A complete refresh discards staged data. Background publication reuses existing day arrays and unaffected habit indexes and preserves the write retry revision.
- **Write recovery:** entry writes run in order. A committed entry write whose refresh fails retries publication only while the same snapshot is current. A later successful publication expires that retry so a new edit can write the same value again. `useEntryWrites` and `useHabitMutation` provide this for entries and the habit editor; the Home, Calendar, and Insights day editors share it through `features/useRetryableEntryWrite.ts`. More guards imports from picking through publication against overlapping transfers/deletion. Navigation guards repeated pushes until focus returns.
- **Appearance:** System/Light/Dark lives in separate Expo SQLite key-value storage. Serialized writes preserve selection order; a failed latest write restores the saved mode; read failures use System. The native splash stays until the ready/recovery layout; see [Startup](UI_UX.md#startup).
- **Moving habits:** Both the editor and Insights use `features/HabitPicker.tsx` for search, rows and actions. `features/HabitActionsMenu.tsx` lists destinations from `domain/moveDestinations.ts` and commits through `HabitRepository.move` from Insights. `data/habitMoves.ts` owns the transaction and its guarded undo.
- **Navigation:** the root renders one `AppBar` below the route stack; nested Tabs hide their own bar. Insights detail uses `/insight/[id]`. Habit creation uses `/habit` and editing uses `/habit/[id]`. Use `habitRoutePath` for routes with habit IDs to preserve imported IDs through Expo Router’s path decoding.
- **Habit editor:** `habitEditor/confirmTypeChange.ts` validates the conversion input and prepares the reviewed snapshot. After a successful save, `useDraftGuard` clears the router's removal prevention before dismissal. The form keeps its native container mounted while input is locked, so Android can finish the navigation transition without reparenting text inputs.
- **Popovers:** `features/AnchoredPopover.tsx` handles trigger measurement, safe-area bounds, and the keyboard; callers own selection, drafts, and write guards.

## Rendering and analytics

Display values are derived and memoized, never persisted. Constraints that are easy to break:

- **Home:** the horizontal `Animated.ScrollView` holds only the date header; its native offset translates clipped value tracks in a separate virtualized habit list, so labels stay fixed. `home/useHomeDates` keeps a bounded mounted window of 20-day chunks, two behind and three ahead of the visible one; `HomeDayCells` memoizes each chunk, so a window shift mounts only the entering chunk and a fast fling cannot outrun rendering. Horizontal pans on value rows scroll that same header. Vertical movement before activation leaves scrolling to the habit list. Keep native subview clipping disabled on the habit list so translated tracks remain attached. Category dragging cancels when the hierarchy changes. Each mounted row calculates its own values. Home and the Insights progress list prefetch detail routes after rows remain visible for 180 ms. The overview keeps the summary and pie in the list header and the comparison charts in its footer.
- **Calendars:** the main Calendar prepares two years of month grids, virtualizes them vertically, and reuses their date arrays when adding older years. Only mounted grids request markers, which are cached by day record array. Insight calendars initially prepare two years of date keys (more when opening an older selection) and virtualize the week columns. Weeks outside the buffered viewport use numbered placeholders. Activity is calculated for nearby weeks and cached by Monday for the current selection, analysis inputs, and original records. Older dates prepend in yearly batches. Keep the initial scroll index fixed for the mounted timeline and native subview clipping disabled so prepended weeks remain attached.
- **Insights charts:** `insights/ContributionPie.tsx` computes slice geometry once for both sectors and labels. `insights/StrengthChart.tsx` coordinates data, animation and scrolling, and `insights/StrengthPlot.tsx` draws the axis and tiles.
- **Chart timelines:** Consistency and History retain bucket identity across prepends and cache scores and contributions per bucket for the current selection and data snapshot. History reads the shared day index. Consistency caches scores at active dates for each immutable branch and applies decay from the most recent active day at or before the requested date. Both charts draw as fixed-width SVG tiles (`insights/timelineTiles.ts`) and mount only those near the viewport. Android rasterizes each SVG into one bitmap and crashes above 100 MB, so never draw a history-length SVG.
- **Aggregation:** `domain/entryIndex.ts` indexes each immutable entry snapshot by day and habit. Entry saves replace touched days, copy changed habit maps and retain unchanged activity sets. The provider publishes one flat array of all loaded entries. Missing dates inside gaps are unknown. Filtered tab views share the same visible index, while temporarily revealed branches remain local to the detail route. `domain/aggregation.ts` caches leaves and branch activity unions. `domain/insightsOverview.ts` and Home’s daily aggregation and tap handling reuse them. Ancestor and inherited color lookups share an ID map across saves until the habit array changes. Archived roots’ children are not promoted.
- **Insight detail:** `InsightDetailScreen` coordinates selection filters and the calendar editor. `insights/detail/DetailTimelines` owns the independent Consistency and History timelines. `useDetailSectionReadiness` waits for the opening transition before preparing the calendar during idle time and revealing lower sections near the viewport. [Insights](UI_UX.md#insights) owns loading presentation.
- **Shared chart pieces:** `features/useRevealAnimation.ts` owns the Reduce Motion-aware reveal used by the Consistency line and calendar fills; `insights/chartShared.ts` owns highlight dimming and year/month label rules.
- **Trees:** `domain/tree.ts` traversal and sorting are iterative, so deep hierarchies cannot overflow the stack.
- **Habit appearance:** `domain/habitAppearance.ts` owns emoji validation and nearest-ancestor color inheritance; palette values live in `theme/habitColors.ts`. Only explicit color choices are persisted.
- **Activity mode:** `domain/booleanAnalysis.ts` derives an immutable Activity snapshot for the selected branch and shares it across the quantity/duration Calendar, History, streaks, and Frequency. Consistency and threshold intensity use original values.
- **Thresholds:** `domain/calendarThreshold.ts` validates per-habit thresholds and derives fill intensity; only the preference is persisted.

Analytics ownership:

| Module | Responsibility |
| --- | --- |
| `domain/analytics.ts` | Calendar periods and all-history streaks through today |
| `domain/chartTimeline.ts` | Detail Day/Week/Month/Quarter/Year buckets |
| `domain/habitStrength.ts` | Daily exponential strength and bucket averages |
| `domain/history.ts` | History totals and axes |
| `domain/frequency.ts` | Monthly weekday frequencies using elapsed-date denominators |
| `features/insights/historyLayout.ts` | History bar/label spacing and fixed-axis overflow |
| `features/insights/useCalendarNavigation.ts` | Measured calendar positioning, overlapping history-request guards, and bounded month navigation |
| `features/insights/useTimelineScroll.ts` | Concurrent history-request guards; viewport preserved on prepends |

Feature components render derived results with native views and `react-native-svg`.

## Visibility

- Root-only overview visibility excludes categories from general rankings/comparisons while retaining tree and individual analytics.
- `domain/habitVisibility.ts` removes completely hidden branches/entries from Calendar and Insights display snapshots. Exports always read SQLite directly. Structural editors and deletion summaries require complete history.
- Home’s revealed hidden-habit list passes an explicit detail-route flag that exempts only that root from the detail snapshot’s hiding filter, without changing saved visibility. `home/useHiddenCategoriesReveal` holds that temporary state.
- `HabitRepository.setHidden` plus refresh restores a root; descendants inherit visibility without stored flags.

## Settings and localization

The Settings tab re-exports `settings/SettingsScreen`. `useSettingsData` owns the shared operation guards, confirmation order, and refresh recovery; `transferCache` owns transfer-file cleanup.

`i18n/index.ts` owns locale selection and interpolation. Message groups under `i18n/messages/` keep English and Spanish together; the catalog enforces the English key set for Spanish.
