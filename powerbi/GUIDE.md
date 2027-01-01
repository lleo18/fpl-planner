# Your first Power BI report, step by step

Takes one two-hour session. The web app and this report read the same predictions.
Run `run.bat` once before you start, so that the folder `data\powerbi` has files in it.

## 1. Install
Install **Power BI Desktop** from the Microsoft Store (free). You can skip signing in.

## 2. Load the data
1. **Home > Get data > Blank query**. The Power Query window opens.
2. **Home > Advanced Editor**. Delete what is there and paste everything from `load_table.pq`.
3. Check the `Folder` line. It must point to your own `data\powerbi` folder and end with `\`. Click **Done**.
4. On the left, rename the query to `load_table`.
5. It now shows a box called `name`. Type `dim_player` and click **Invoke**. A table appears. Rename that query to `dim_player`.
6. Do the same for `dim_gameweek`, `dim_team`, `fact_prediction`, `fact_match`, `fact_vs_opponent`, `fact_model_test`, `fact_my_pick` and `fact_my_gameweek`.
7. **Home > Close & Apply**.

*What you learned:* Power Query is where data is cleaned. A function saves you from doing the same steps nine times.

## 3. Connect the tables
Open **Model view** (left edge). Power BI may draw some lines itself; delete any that are not in this list, then drag to make these:

| From (one) | To (many) |
|---|---|
| dim_player[player] | fact_prediction[player] |
| dim_player[player] | fact_match[player] |
| dim_player[player] | fact_vs_opponent[player] |
| dim_player[player] | fact_model_test[player] |
| dim_gameweek[gw] | fact_prediction[gw] |
| dim_gameweek[gw] | fact_match[gw] |
| dim_gameweek[gw] | fact_model_test[gw] |
| dim_player[player] | fact_my_pick[player] |
| dim_gameweek[gw] | fact_my_pick[gw] |
| dim_gameweek[gw] | fact_my_gameweek[gw] |
| dim_team[team] | dim_player[team] |

*What you learned:* this is a **star schema**. `dim_` tables describe things, `fact_` tables hold numbers. Employers ask about this one.

## 4. Add measures
Right-click `fact_prediction` > **New measure**, and paste one formula at a time from `measures.dax`.

*What you learned:* a measure is a formula that recalculates for whatever is filtered.

## 5. Build the first page
**View > Themes > Browse for themes** and pick `theme.json`. Then:

1. **Slicers:** `dim_player[pos]`, `dim_player[price]` and `dim_gameweek[gw]`.
2. **Matrix:** rows `dim_player[label]`, columns `dim_gameweek[gw]`, values `Predicted points`. Turn on **Cell elements > Background colour**.
3. **Scatter chart:** X `dim_player[price]` (Don't summarize), Y `Predicted points`, Values `dim_player[label]`. Good value sits at the top left.
4. **Bar chart:** `dim_player[label]` by `Differential score`, with the filter `dim_player[owned]` is less than 10 and Top N = 15.

Set the page filter `dim_player[in_my_team]` to 1 on a copy of the page, and you have your own squad.

## 6. Build a season review page
Add a new page. Right-click `fact_my_pick` > **New measure** for the last four formulas in `measures.dax`.

1. **Cards:** `My points`, `My predicted points` and `Against prediction`.
2. **Line and clustered column chart:** X `dim_gameweek[gw]`, columns `My points`, line `My predicted points`.
3. **Bar chart:** `dim_player[label]` by `Against prediction`. This shows who carried you and who let you down.
4. **Line chart:** X `dim_gameweek[gw]`, Y `fact_my_gameweek[overall_rank]` (Average). In **Y axis > Range**, turn on **Invert range**, because rank 1 is best.

Filter on `fact_my_gameweek[predictions]` to see only predictions that were saved before the deadline.

*What you learned:* comparing a plan with what happened is called **variance analysis**, and most business reports are built on it.

## 7. Refresh
Run `run.bat`, then click **Refresh** in Power BI.

## Good to know
- In `dim_team`, `attack` above 1 is better than average and `defence` **below** 1 is better than average.
- In `fact_match`, a double gameweek's numbers are split evenly over the two matches.
