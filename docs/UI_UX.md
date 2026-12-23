# UI and UX

Owns interaction and presentation rules that are not obvious from the running app. [Product](PRODUCT.md) defines scope, [Database](DATABASE.md) data semantics, [Architecture](ARCHITECTURE.md) implementation, and [Testing](TESTING.md) verification. Exact dimensions, colors, layout, and translations live in source.

## Shared presentation

- Text uses locally bundled Manrope. Light mode uses cream/beige surfaces with mahogany accents; dark mode uses warm charcoal with cream text. Appearance supports System, Light, and Dark.
- Respect safe areas, large text, narrow screens, and Reduce Motion; keep feedback immediate and motion restrained.
- The Home/Calendar/Insights/More footer persists on detail/editor screens, selecting Insights/Home respectively. Destinations dismiss those routes subject to draft guards.
- Destructive confirmations identify the affected habits/records.

## Home

- Show five day columns, initially today into the past. Swipe horizontally on the date header or any check or value to move dates and values together. Habit labels stay fixed and vertical swipes scroll the list. Movement beyond tap tolerance cancels cell actions even if the swipe is too short to scroll or returns to its starting point. While a check saves, repeat taps on that cell are ignored and checks on other cells queue in tap order. Older dates load as needed. A Today shortcut appears after scrolling into the past. Accessibility actions also navigate dates.
- Indentation expresses hierarchy. Indentation, tint, and name-size reduction cap after four levels; value font sizes stay constant.
- The three-dot menu offers **Add habit**, **Reorder habits** when two or more roots or siblings are available, and **Expand all** when any visible branch is collapsed. When all branches are expanded, it offers **Collapse all** instead. Omit the expansion action when no visible habit has children.
- Tap a habit name to open Insights or hold it to enter reorder mode. Separate chevrons expand groups. Reorder mode disables day editing and shows handles only on habits with visible siblings. If all reorderable siblings are collapsed, entering the mode expands the tree. Each drag stays within the current parent. Dragging or using accessibility actions moves expanded descendants together and saves automatically. Failed saves retain the previous order. **Done**, Android Back, or leaving Home exits reorder mode.
- Boolean leaves and parents with only direct activity toggle immediately. A Boolean parent with active descendant records, or a number/duration parent with any descendant records (including zero), opens the branch day editor. Other number/duration cells use the shared entry form.
- Touch and hold any day cell (or use its accessibility action) to review or move its records.

### Branch day editor

Show the habit, date, one row per record with a switch or numeric input, and a compact **Now → After saving** preview. Ancestry labels disambiguate names; direct records show as “Direct entry.”

Switch off records or use **Clear day**; **Save** atomically updates retained values and deletes disabled records. Zero is valid; other branches/dates stay unchanged. Cancel, Close, Back, and backdrop discard drafts. An unchanged quantity/duration draft can open the parent’s direct-entry form inside the same modal.

**Move day** opens a month picker with future dates disabled. Save moves retained records and deletes disabled ones atomically. Destination conflicts, including zero, block Save without merging or overwriting; choose another date or cancel to edit the destination.

Apply [shared write recovery](#entry-editing-and-sheets). Stale source records require reopening the draft.

## Habit editor

- Descendant editing opens the root hierarchy; new sub-habits inherit its type. The plus buttons beside **Sub-habits** and on each editable sub-habit row offer **Create new** for a blank row and **Add existing…** for a compatible habit from another branch. Both insert first under the selected parent, including an unsaved sub-habit.
- The picker names the selected parent using its draft name. Both pickers show the habit name first, with its ancestor path on a separate line only for nested choices. Hidden branches are labeled. Nested picker headings and Insights detail titles show the ancestor path above the title. Both **Add existing…** and **Move to…** use a searchable bottom sheet for seven or more choices. Search stays above the list and the sheet resizes above the keyboard. It excludes the edited tree, archived branches, General, and branches overlapping pending moves. Saving moves each selected branch with its history and applies the destination’s visibility. Pending moves can be reordered or undone without deleting the source. Undo pending moves before changing type.
- The sub-habit list and each branch open expanded. A chevron with the child count collapses or expands each group independently. Adding a child reveals it. Expansion stays local to the editor and never changes the draft.
- Each sub-habit card groups its fields with labeled buttons to add a child, reorder the subtree among siblings, and delete it. A divider separates Delete from the other actions. Nested cards sit outside the parent card. Everything stays a draft until Save.
- New and saved habits share the same three labeled type icons. Show conversion guidance when a change affects saved records. See [Moving a habit](#moving-a-habit) for changing a parent.
- Names allow 1–25 Unicode code points after trimming; a counter appears within five characters of the limit. Emoji input accepts empty or one complete emoji, including flags, skin tones, keycaps, and joined sequences. Reject invalid input without truncating or discarding drafts; unchanged legacy names/emojis remain valid.
- New roots default to Automatic color, which inherits the nearest ancestor or root default; children can override. The palette offers thirteen colors.
- The collapsed **Visibility** row shows any active hiding setting. Expand it for **Hide from overview** and **Hide completely**. See [Category visibility](#category-visibility).
- Quantity/duration habits may set a positive, non-inherited calendar threshold, with help available from its info button. Blank removes it; duration uses value-preserving Minutes/Hours and rejects fractional seconds instead of rounding.
- Confirm impact before staging descendant deletions; summaries exclude General identities but include their records.
- Active roots have no Archive action; use Hide completely. Previously archived roots retain Restore, which acts on saved data and confirms discarding a changed draft.
- **Back**, native gestures, and footer navigation confirm discarding changed drafts. Unchanged or reverted drafts leave without prompting. **Save**, restoration, deletion, and the editor’s **Back** button return Home and dismiss intermediate routes.

### Changing a habit type

Root **Change habit type** offers Yes/No, Quantity, and Duration. It applies to the original branch, including General/archived descendants, and clears thresholds; reverting restores draft thresholds.

Conversion value rules belong in [Database](DATABASE.md#transactions-and-integrity). Branches without records need no conversion value. Warn that conversion to Boolean loses original numeric values permanently.

Save requires a localized warning naming category, branch/record counts, target type, and conversion value; dismissing writes nothing. Conversion and hierarchy changes commit together; stale membership/records show a localized rejection.

### Moving a habit

**Move to…** in the Insights detail header’s three-dot menu changes the parent of the active habit shown on screen, at any depth.

- List **Top level** (unless already there) followed by compatible destinations with their full path: same type, active, outside the habit’s own branch, and not its current parent. Count **Top level** toward the bottom sheet threshold.
- Selecting a destination previews the old and new path and how many sub-habits and records move with it. **Move** stays disabled until then and becomes unavailable if the selected destination is no longer eligible.
- Moving is immediate, not a draft: it commits in one transaction, appends the habit after the destination’s existing sub-habits, refreshes, and shows a success message. A failed write keeps the picker and selection. If the move succeeds but refresh fails, only **Try again** is available and retries the refresh alone.
- Hidden destinations and their descendants are labeled. Selecting one previews the visibility change and a successful move returns Home. The habit takes the destination’s visibility; root-only visibility flags are cleared when it leaves the top level.
- After a move, the success toast offers **Undo** for eight seconds or until another message replaces it. Undo restores the previous parent, sibling position and visibility. The action is hidden in the habit editor to protect drafts. Refresh retries never repeat the undo.

## Entry editing and sheets

- Direct parent input targets General and preserves descendants, so deleting it may leave parent activity.
- Number/duration editors offer Save, existing-record Delete, and Cancel/Back. Zero is valid. Duration accepts decimal Minutes/Hours with value-preserving conversion; whole hours initially use Hours, otherwise Minutes.
- Writes block duplicate submission, conflicting dismissal, and filter changes. Failures retain drafts with localized errors.
- After a commit whose refresh fails, explain that data is saved, lock mutation controls (including for accessibility navigation), and let Save retry publication only. Habit Save, restoration, and deletion use the same recovery.
- Calendar editing, filters, moving a habit, export, and conversion guidance share anchored popovers. Close/Cancel, outside tap, Android Back, or accessibility escape dismiss unless a write is pending. In Calendar drafts, Back/escape first returns to the day list.

## Calendar tab

Months scroll vertically into older history with Monday-first weekdays, a Today shortcut, and an outlined current day. Future dates are disabled. Positive activity fills cells at 30% opacity using overview root colors; multiple roots form equal radial sectors. Zero adds no color. Accessible names identify all contributing roots.

### Selected day

Open all visible roots collapsed, including inactive ones. Only parent arrows toggle one level; labels neither expand nor edit. Totals include descendants/General. Switching/reopening resets expansion; Save/Delete retains it. Boolean toggles immediately; number/duration uses shared editing. No habit creation or hierarchy editing here.

## Insights

### Overview

- Defaults to Month with shared Week/Month/Year navigation. Next stops at the current period; switching tabs resets there. Weeks start Monday; current periods end today; outside/future records are excluded.
- The pie uses root active days, counting each branch once per date, so mixed types never sum quantities with seconds. Selected roots’ combined active days form the denominator. Omit zero sectors and explain empty periods. If any positive slice is smaller than 10%, show all percentages in the tappable legend to avoid overlapping labels.
- Above the charts, the summary counts unique positive activity dates across overview roots and averages their consistency scores at the end of the selected period (today for current periods). Below the pie, compact habit rows in saved order show emoji, name, progress and active/elapsed days. Tap anywhere on a row to open detail.
- The summary and habit rows compare active days over the same number of days from the start of both periods, capped by elapsed days and the shorter period. Divide the difference by the previous active days. Show increases in green with an up arrow and decreases in muted red with a down arrow. The summary shows neutral 0% when unchanged and a dash when the previous count is zero. Rows omit both cases and keep a full-width progress bar. These cards are independent of chart filters.
- The information button toggles inline help. **Today** appears when browsing older periods and returns to the current period without changing the selected scale.
- Consistency compares root strength curves; History stacks root active-day counts with a combined total above each nonzero bar. In Year view, both comparison charts show twelve months ending in the current month for this year or December for a past year, including after navigating back and forward. When totals need more room, History scrolls horizontally with a fixed value axis.
- Pie, Consistency, and History each have an independent one/several/all-root filter: default all, at least one retained, reset to all if selected roots disappear. Period navigation does not change selections.
- Tapping a sector, curve, segment, or legend highlights that category in that chart only; tap again to clear. Highlights never change filters/values.

### Detail

The header holds Back, the habit title, and a three-dot menu with **Edit habit** and, for eligible habits, **Move to…**. Opening detail immediately exposes accessible progress and rejects repeated taps. Sections appear in this order:

| Section | Behavior |
| --- | --- |
| Summary | Current and best streaks in days, active days this month over elapsed days, and the monthly total in Quantity or Duration mode. An unfinished day keeps yesterday’s streak until the day ends. |
| Consistency | Habit strength from 0–100%, rising with activity and decaying on missed days. |
| Calendar | Activity timeline whose day boxes open a larger calendar for day editing. |
| Sub-habits | Direct active children in saved order with the same monthly counts, percentage trends and bars as the overview. Tap a row to open its details. Omit this card for leaves. |
| History | One stacked bar per period. Records belong to the deepest selected habit; parents retain only contributions not assigned to selected descendants. Boolean dates count once, split equally among active selected segments. |
| Best streaks | Up to five longest active-date ranges across all recorded history through today. |
| Frequency | Weekday activity across all recorded history, grouped into monthly columns. |

- **Mode:** quantity/duration detail starts in its typed mode and offers Activity, which counts any stored record, including zero, once per branch/date. Mode applies to Calendar, History, streaks, Frequency, and the enlarged Calendar; it preserves periods/selections and resets on another habit. Consistency always uses original positive records. Boolean habits have no mode selector.
- **Grouping:** Consistency and History have independent Day/Week/Month/Quarter/Year menus. Consistency opens in Day and History in Month. Both reset when opening another habit. Best streaks/Frequency use all history without period controls.
- **Selection:** Consistency, Calendar, and History have independent multi-selection, initially the opened habit, retaining at least one. Selectors list parents followed by complete visible subtrees in saved order and omit General/archived branches. Unavailable selections fall back to the opened root; restoration does not reselect.
- **Timelines:** open at the latest data and request older periods as a horizontal swipe approaches the oldest visible data. Preserve the visible date when inserting earlier periods, including when wider totals change bar spacing. Axes and legends stay outside scrolling. Current buckets end today. Home, Calendar, and Insights update the local date at midnight and on resume. The Insights overview follows the current period unless the user selected an earlier one.
- **History:** sums typed values or unique Boolean dates, including direct entries at all depths and archived descendants without duplication. Narrow bars leave room for one total per nonzero stack. The lower axis row marks month and year changes in Day and year changes in Week, Month, and Quarter. Quarter uses the first month of each quarter. Year shows one row of years.
- **Help:** every chart except Calendar has an information button that toggles initially collapsed inline help, in equivalent English/Spanish. No help alerts.
- **Loading:** the header, Consistency axes, Calendar dates, and fixed-height placeholders show during the opening transition. Consistency/Calendar become interactive first; Calendar editing stays disabled with an accessible busy state until activity is ready. Lower sections mount in order as scrolling approaches. Reduce Motion skips the line draw and fades.

### Consistency timeline

Consistency starts at zero and counts positive branch activity once per day for every type, including direct/archived descendants. Exponential smoothing has a thirteen-day half-life: thirteen active days reach 50% from zero; thirteen missed days halve the score. Scores carry across periods without targets/schedules.

Points show daily strength or elapsed daily averages for Monday–Sunday weeks, natural months, quarters, and years. Tap a point or its column to show the date or elapsed range and the selected habits’ scores. Tap again or scroll the timeline to dismiss. Values remain accessible.

Above the plot, show the opened habit’s current strength, signed percentage-point changes since 30/365 days ago, and total unique active dates. Summaries stay anchored to today while browsing/comparing.

### Detail Calendar

- The compact timeline ends with the current Monday–Sunday week and adds a column each Monday. At rollover, follow the newest week only if the user was already at the end. Preserve the viewport while browsing history. The enlarged calendar runs through the final week of the current month. Future dates cannot be edited.
- Combine selected branches’ activity. Explicit active descendant colors take priority over parent fallback; simultaneous colors form sectors. Deduplicate overlapping branches and identical colors.
- Any compact box opens the enlarged calendar centered on the tapped week without mutating data. Future boxes may open the dialog but cannot be edited.
- Both calendars show numbered boxes and month labels before nearby activity is ready. New fills fade in without replaying the animation on adjacent weeks. Pending dates stay disabled and do not announce an inactive status.
- Only the enlarged dialog edits, with an explicit editing habit when several are selected. Boolean toggles direct input; number/duration uses the shared form within the same modal. Back exits the form before the dialog.
- Thresholds: original aggregated activity strictly below the threshold gets 30% fill; at/above gets full fill, in both calendars and both modes. Thresholds affect appearance only.

### Frequency timeline

Monthly columns cover at least the current month and eleven preceding months, extending to the selected branch’s first recorded month, including child/archived records. Denominators use complete past months and elapsed weekdays through today in the current month. Circle size and shade reflect the share of active days. The timeline opens at the latest month beside a fixed weekday axis. Virtualized columns compute weekday cells near the viewport as the user scrolls. Circles are non-interactive, and accessibility labels give the month, year, weekday, and counts.

## More

Group More into Appearance, Data, and Help & about.

- Export opens a cancelable all-selected root selector including hidden/archived roots. Disable empty export and block selection/dismissal while sharing. [Database](DATABASE.md#import-and-export) owns format and cache cleanup.
- Help & about credits PalFly and links terms, privacy, support, and GitHub. Legal/support links follow device locale and open only on tap, with failure guidance.
- AI conversion happens outside the app; its guidance explains privacy. Copy and instructions use Spanish for Spanish locales, English otherwise; JSON keys/enums stay unchanged.
- Large transfers show the number of records processed. Import confirmation shows habit and record counts before merging. After a restore, older dates and statistics use the same loading indicators and coverage checks as startup.
- File/import errors show localized guidance, never raw platform/validation details. A failed refresh after a successful merge explains that records were saved.
- Advanced settings starts collapsed and holds Delete all data, which requires three cancelable confirmations; final counts exclude General identities. Appearance and externally exported copies remain.

## Category visibility

Root-only **Hide from overview** defaults off. It excludes roots from the overview summary, progress rows, charts and filters while preserving Home and individual analysis.

Independent root-only **Hide completely** also defaults off. It excludes the whole branch from Home, all analysis/filter views, and Calendar cells/day sheets. Direct hidden Insight routes show unavailable unless opened from Home’s revealed list; that detail view adds only the opened hidden branch and changes no stored visibility. Records stay stored/exportable; archive rules still apply.

More → Data shows a collapsed Hidden categories card, omitted when empty. Names open editing; eye buttons permanently restore while preserving overview-only preferences. Failures retain rows and block duplicates.

Three taps on Home’s Oi Siu title, at most half a second apart, toggle a collapsed Hidden categories row below the list; an accessibility action does the same. A localized toast announces the toggle, not the contents. Opening Insights from a revealed row keeps the reveal for Back; leaving for another tab, the editor, or the next ordinary departure from Home clears it. Only the editor’s switch hides a restored habit again.

## Success messages

After successful habit/record changes, show a brief non-blocking localized toast with emoji, name, and action; General changes identify the parent. Announce politely above the footer/active sheet, replacing older success messages.

## Startup

Hold the native splash until appearance, habits and the most recent 60 days are ready, then show the app without a second logo/spinner. On failure, hide it after the localized recovery layout. Try again stays visible, disabled with progress while pending, and rejects duplicates. [Development](DEVELOPMENT.md#generated-android-files-and-assets) owns branding/rebuild guidance.


Home accepts checks on loaded dates while older activity loads in the background. Swiping to an unloaded date prioritizes that range. Keep dates visible, show placeholders, and prevent edits and branch moves until their dates are loaded. A history failure leaves loaded days usable and offers a localized retry.

Show period totals only for complete windows and trends only after the comparison dates are known. Current streaks require the preceding missed day or the beginning of history. Best streaks, frequency and all-time totals wait for full history. Consistency requires all activity through its endpoint. Retain the chart skeletons and calendar reveal animations while waiting. The habit editor, moves, import and data deletion wait for complete history. Exports remain available from SQLite.
