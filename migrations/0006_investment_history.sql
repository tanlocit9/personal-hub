-- One investment book per private data directory. The revision guards against
-- concurrent overwrites from other tabs.
CREATE TABLE financial_investment_book (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    revision INTEGER NOT NULL,
    events TEXT NOT NULL CHECK(json_valid(events))
);
CREATE TABLE financial_closes (
    session TEXT PRIMARY KEY,
    prices TEXT NOT NULL CHECK(json_valid(prices)),
    vn_index REAL CHECK(vn_index > 0)
);
