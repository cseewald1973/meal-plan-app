# Meal plan app

A phone-first progressive web app (PWA) for one person to follow a 16:8 eating plan (eating window
10:00 to 18:00) and a 4-day training plan. It shows today's meals with gram weights,
the week planner, an auto-built shopping list, swaps by food group, the training session, a
pre-training blood sugar check, and a log of readings.

The owner is not a developer. Explain what you are doing in plain English, work in small steps, and
tell him exactly what to click to check each step. Ask before anything that costs money, creates an
account, or publishes something.

## Golden rules

1. **The Excel workbook is the database.** All plan content (meals, grams, recipes, week, Sunday prep,
   foods, swaps, rules, glucose thresholds, training, medicines) comes from `meal-app-data.xlsx`.
   Never hard-code plan content in the code.
2. **No personal data in the repository.** The repository is public because it is hosted on GitHub
   Pages. Never commit the real workbook, CSVs made from it, medicine names, readings, weights, the
   owner's name or anyone else's name (say "your dietitian", never a name). This file is committed
   too, so keep it free of personal details. The real workbook lives in `private/`, which is
   git-ignored. Tests use `sample-data/sample-workbook.xlsx`, generated with fake content by
   `npm run make-sample`. Show rule categories, medicines and check names exactly as the workbook
   has them, and never hard-code them.
3. **Show health rules, don't invent them.** Glucose actions come from the `GlucoseRules` sheet and
   rule text from `Rules`. Add no medical advice of your own. Show "This supports, and does not
   replace, the advice of your dietitian and doctor." on the Glucose and Settings screens.
4. **Offline first.** It must work in a shop with no signal: cache the app shell with the service
   worker and keep all data, ticks and logs in IndexedDB.
5. **Metric and local.** Grams and millilitres, mmol/L to one decimal, 24-hour times, time zone
   Africa/Johannesburg, Monday as the first day of the week.
6. **Phone first.** Design for a 390 px wide screen, big tap targets (at least 44 px), readable in
   sunlight, light and dark mode.
7. **Prove it works.** Run the tests and the build, and open the app, before saying a step is done.

## Stack

- Vite + React + TypeScript.
- `vite-plugin-pwa` for the service worker and web app manifest (installable, offline).
- IndexedDB through Dexie.
- Read `.xlsx` in the browser with SheetJS Community Edition, installed from cdn.sheetjs.com as
  docs.sheetjs.com describes. Do not install the `xlsx` package from npm: it is stuck on an old
  version with a known vulnerability.
- Vitest for unit tests.
- GitHub Pages through a GitHub Actions workflow. Set Vite `base` to `/<repo-name>/`.
- Phase 2 only: `@azure/msal-browser` and Microsoft Graph.

## Workbook contract

Every sheet is an Excel table with the same name as the sheet. Find sheets by name and columns by
header text, never by position, and ignore columns you don't know. `*Exchanges` below means the
column whose header ends in `Exchanges` (the dietitian's exchange portions); label it "Exchanges"
in the app. Treat empty cells as empty, not 0,
except BuyQty and Batches, where empty means 0. Times are text like `10:00`.

| Sheet | Columns | Used for |
| --- | --- | --- |
| WeekPlan | Day, DayOrder, DayType, Slot, Time, MealID, Notes | The default 7-day planner |
| Meals | MealID, Meal, Slot, *Exchanges, Protein_g, Carbs_g, kcal, RecipeID, Optional, BudgetSwapMealID, Notes | Every meal the app can show or swap in |
| MealItems | MealID, Line, Kind (Food or Recipe), FoodID, RecipeID, Item, WeighOut, Unit, State, BuyQty, ComesFrom (Shop, Sunday prep or Freezer), Estimate, Note | What to weigh out, and what to buy |
| Recipes | RecipeID, Recipe, Type (Batch, Freezer, Flavour or Method), Makes, PortionSize, PortionUnit, *Exchanges, Protein_g, Carbs_g, kcal, FreezeMonths, PrepMin, CookMin, Method, SourceName, SourceURL, Notes | Method cards and batch recipes. Method is numbered lines separated by newlines |
| RecipeIngredients | RecipeID, Line, Kind, FoodID, ComponentRecipeID, Item, Qty, Unit, BuyQty, Estimate, Note | Full batch ingredient lists |
| PrepPlan | Day, RecipeID, Batches, Notes | Sunday batch cooking |
| Foods | FoodID, Food, FoodGroup, ShopAs (Weekly, Stock or Pantry), Unit, PackSize, PackLabel, Optional, KeepInStock, Notes | Ingredients, packs and shop behaviour |
| FoodGroups | FoodGroup, Order, PortionRule, Notes | The 7 groups in shop order |
| ExtraItems | Item, FoodID, FoodGroup, Quantity, Unit, EveryWeek, Notes | The owner's standing extra items |
| Swaps | FoodGroup, Food, Size, Amount, Unit, Note | The dietitian's exchange list |
| Timetable | Time, Slot, *Exchanges, MedicinesAndSupplements, Days | The daily timetable |
| Medications | MedID, Medicine, Dose, Time, TakeWith, Days, Notes | Tablets and supplements |
| GlucoseRules | RuleID, Check, FromMmol, BelowMmol, Action, Source | Blood sugar thresholds |
| Rules | RuleID, Category, Rule, Source | Daily, medicine, training-day, hypo, veg, freezer and prep rules, grouped by Category |
| Settings | Key, Value, Unit, Notes | Eating window, training time, block start date, targets |
| TrainingWeek | Day, DayOrder, SessionID, Session, Covers, Minutes | Which session on which day |
| Sessions | SessionID, Format, Finisher | How each session runs |
| Moves | SessionID, Order, Move, Prescription, Rest, Easier, Harder, FormTip | Moves for sessions A to D |
| TrainingWeeks | Week, MonThu, TueCircuit, SatCircuit, RestDayWalk | The 8-week progression |
| WarmUpCoolDown | Part, Order, Step | Warm-up and cool-down |
| Ladders | Ladder, Step, Level, MoveOnWhen | Push-up and burpee ladders |
| Tests | TestID, Test, Unit, When | Re-tests and the waist check |
| Log | Date, Time, Type, Value, Unit, Context, Note | Readings (phase 2 writes here) |
| ShoppingAuto | Excel formulas | Ignore in the app; use its values to check the shopping maths |
| ShoppingMaster | Reference list from the master plan | Ignore in the app |

On load, validate links: every MealID in WeekPlan exists in Meals, every FoodID in MealItems,
RecipeIngredients and ExtraItems exists in Foods, every RecipeID exists in Recipes, and number
columns hold numbers. Show problems as a readable list, for example "MealItems row 34: FoodID XYZ is
not in Foods", and keep using the last good copy of the plan.

## Screens

Bottom tab bar: Today, Week, Shop, Train, Log. Settings sits behind a gear icon.

1. **Today**: date, day type (training, rest, or rest and prep) and an eating-window bar ("Fasting
   until 10:00", "Window open, closes 18:00 in 2 h 10 min"). A timeline of slots with times, each a
   card showing the meal name and its weigh-out list, with a Done tick. Medicine chips at their times
   with a Taken tick. On training days: the gym bag checklist, a "Check sugar before training" button,
   the session card and the recovery snack. A water counter (8 taps of 250 ml) and a "Log sugar"
   button. A red "Hypo help" button is always visible.
2. **Meal detail**: weigh-out list grouped by food group, each line with grams, state (raw, cooked,
   dry, drained), a "from Sunday prep" or "from the freezer" badge, and an "estimate" mark. Exchanges,
   protein, carbs and kcal where known. The method card and a link to the online source.
   A "Swap" button.
3. **Week**: 7 days by slot, training days marked. Tap a slot to open the meal, or swap it for
   another meal of the same slot, a freezer meal (suppers) or the budget swap. Swaps apply to the
   current week only, with "Reset to plan". A "Budget week" switch swaps every optional pricier meal
   for its BudgetSwapMealID.
4. **Shop** (full shopping list management):
   - Auto-built from this week's meals after swaps, plus Sunday prep and ExtraItems (algorithm
     below), grouped by food group in FoodGroups order. Sections inside each group: To buy, Check
     stock, Check the cupboard.
   - Each line: food, amount needed and what to buy ("Buy 3 x carrot (about 80 g)"), an Optional or
     "Optional, pricier" tag, and "Used in" (the meals that need it, on tap).
   - Tick items off while shopping; ticked items move to the bottom of their group, dimmed.
   - Add your own item (name, food group, quantity, unit, "every week" or "this week only").
   - Edit a quantity, or remove an item for this week. Edits survive a rebuild.
   - Hide or show optional items with one switch.
   - "Clear ticked" and "Start a new week": the new week rebuilds the list from the plan, keeps
     every-week extras and resets ticks and one-off items.
   - Share the unticked list as plain text through the phone's share sheet.
   - Works fully offline.
5. **Prep and freezer**: the Sunday prep checklist from PrepPlan with each recipe's ingredients and
   method; freezer stock counters per freezer recipe (add portions after a batch, subtract when a
   freezer meal is eaten).
6. **Swaps**: pick a food group to see the exchange portions by size. From a meal line, "Swap this" lists
   same-group foods at the equivalent portion.
7. **Train**: today's session from TrainingWeek, with the warm-up, the moves (sets and reps for this
   week from TrainingWeeks), easier and harder options, form tips, the finisher and the cool-down. A
   work/rest interval timer for sessions B and D. A "Session done" tick.
8. **Glucose check**: enter a reading and context (on waking, before training, after training, before
   supper, before bed, before driving). Show the matching GlucoseRules action. For "under 6.0 before
   training", start a 15-minute recheck timer. Save every reading to the log.
9. **Log**: readings list and simple charts: sugar over the last 14 days with 4.0 and 7.0 lines,
   weight trend, waist every 2 weeks, re-tests. Export to .xlsx (a Log sheet in the same columns as the
   workbook) so the owner can save it to OneDrive.
10. **Settings**: Load or reload my plan (file picker), last loaded date, training start time and
    block start date (stored on the phone, overriding Settings), medicines as loaded, export and
    import a backup, and the disclaimer.

## Logic

**Shopping list.** For the current week:

```
need[food] =
    sum over WeekPlan rows (after this week's swaps) of
        sum of BuyQty over that meal's MealItems where Kind = Food and ComesFrom = Shop
  + sum over PrepPlan rows (after edits) of
        Batches x sum of BuyQty over that recipe's RecipeIngredients where Kind = Food
  + sum of Quantity over ExtraItems where EveryWeek = Y and FoodID is set
```

Then for each food with need > 0, by ShopAs:

- Weekly and PackSize <= 1: "Buy {ceil(need)} {Unit}" (leave out the unit when it is "each").
- Weekly and PackSize > 1: "Buy {ceil(need / PackSize)} x {PackLabel}".
- Stock: "Check you have {need} {Unit}", plus "(if not, buy {ceil(need / PackSize)} x {PackLabel})"
  when PackSize > 1.
- Pantry: "Check the cupboard".
- need = 0 and KeepInStock = Y: "Keep some in stock". Otherwise leave it off the list.

ExtraItems without a FoodID, and items the owner adds in the app, are listed as typed. The default
week must give exactly the NeedThisWeek values in the workbook's ShoppingAuto sheet: add a script
`npm run check-private` that loads `private/meal-app-data.xlsx` and compares with the cached
ShoppingAuto values, and unit tests on the sample workbook with hand-checked expected totals.

**Glucose rules.** Pick the GlucoseRules row whose Check matches and where
FromMmol <= reading < BelowMmol. Also show "Any time" rules (under 4.0 is a hypo) for every context.
Rule WEEK1: 2 or more readings under 4.0 in the last 7 days shows a "see your doctor" banner.

**Training week number.** From TrainingBlockStart: week = floor(days since start / 7) + 1, limited to
1 to 8. After week 8, show "Re-test, then start a new block from week 4".

**Times.** The eating window comes from Settings. Training starts at TrainingStart, and Saturday starts
SaturdayStartEarlier minutes earlier. Pre-training fruit is 15 to 30 minutes before the start; the
recovery snack is within 30 minutes of the end. If supper is more than 90 minutes after the session
ends, show rule T3.

## Data kept on the phone (IndexedDB)

- `plan`: the last good parsed workbook, its file name and load time.
- `weekOverrides`: swaps per ISO week.
- `shopping`: per ISO week, ticks, quantity edits, removed items, added items and the optional switch.
- `freezer`: portions per freezer recipe.
- `log`: readings.
- `doneTicks`: meals done, medicines taken and sessions done, per day.

"Export my data" writes an .xlsx backup with the log and a JSON backup of everything else; "Import"
restores it.

## Commands

- `npm run dev`: run locally.
- `npm test`: unit tests.
- `npm run build`: production build.
- `npm run make-sample`: generate `sample-data/sample-workbook.xlsx` with fake content in the same
  sheets and columns.
- `npm run check-private`: compare the shopping maths with ShoppingAuto in the real workbook (local
  only).

## Done means

Works offline after the first load, keeps data after a reload, tests pass, the build passes, no
console errors, and it looks right on a 390 px wide phone screen.

## Phase 2: OneDrive sync (only when the owner asks)

Microsoft sign-in with MSAL (redirect URI is the GitHub Pages URL, SPA platform). Delegated
permissions: User.Read and Files.ReadWrite. Download the workbook from
`/me/drive/root:/Meal plan app/meal-app-data.xlsx:/content` and parse it as in phase 1. Append
readings to the Log table with `POST /me/drive/items/{item-id}/workbook/tables/Log/rows`. Walk the
owner through the Microsoft Entra app registration one click at a time.
