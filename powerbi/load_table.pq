(name as text) as table =>
let
    // Change this one line if you move the fpl-tool folder. Keep the last backslash.
    Folder = "C:\fpl-tool\data\powerbi\",
    TextColumns = {"name", "full_name", "pos", "status", "news", "label", "club", "team_name", "team_short", "opponent"},
    DateColumns = {"date", "deadline_utc"},
    Raw = Csv.Document(File.Contents(Folder & name & ".csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Raw, [PromoteAllScalars = true]),
    Blanks = Table.ReplaceValue(Headers, "", null, Replacer.ReplaceValue, Table.ColumnNames(Headers)),
    Columns = Table.ColumnNames(Blanks),
    Types = List.Transform(Columns, each {_,
        if List.Contains(TextColumns, _) then type text
        else if List.Contains(DateColumns, _) then type datetime
        else type number}),
    // "en-US" matters: the files use 4.5, while Finnish Windows expects 4,5
    Typed = Table.TransformColumnTypes(Blanks, Types, "en-US")
in
    Typed
