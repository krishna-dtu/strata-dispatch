#include "repositories/database.hpp"
namespace strata {
namespace {
[[noreturn]] void fail(sqlite3 *db) {
    if (sqlite3_errcode(db) == SQLITE_CONSTRAINT)
        throw Error(409, "Record conflicts with an existing name, location or reservation");
    throw std::runtime_error(sqlite3_errmsg(db));
}
} // namespace
Database::Database(const string &path) {
    sqlite3 *raw = nullptr;
    int rc = sqlite3_open_v2(
        path.c_str(), &raw, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr);
    handle_.reset(raw);
    if (rc != SQLITE_OK)
        throw std::runtime_error("Cannot open SQLite database: " + path);
    sqlite3_busy_timeout(raw, 4000);
    script("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA "
           "trusted_schema=OFF;");
}
void Database::script(const char *sql) {
    if (sqlite3_exec(handle_.get(), sql, nullptr, nullptr, nullptr) != SQLITE_OK)
        fail(handle_.get());
}
Json Database::rows(const string &sql, Params params) {
    auto db = handle_.get();
    sqlite3_stmt *raw = nullptr;
    int status = sqlite3_prepare_v2(db, sql.c_str(), -1, &raw, nullptr);
    std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)> statement(raw, sqlite3_finalize);
    if (status != SQLITE_OK)
        fail(db);
    if (sqlite3_bind_parameter_count(raw) != int(params.size()))
        throw std::logic_error("SQL binding count");
    int k = 0;
    for (auto &p : params) {
        ++k;
        int rc;
        if (p.is_string()) {
            auto &value = p.get_ref<const string &>();
            rc = sqlite3_bind_text(raw, k, value.data(), int(value.size()), SQLITE_TRANSIENT);
        } else if (p.is_number_integer())
            rc = sqlite3_bind_int64(raw, k, p.get<sqlite3_int64>());
        else if (p.is_boolean())
            rc = sqlite3_bind_int(raw, k, p.get<bool>());
        else if (p.is_number_float())
            rc = sqlite3_bind_double(raw, k, p.get<double>());
        else if (p.is_null())
            rc = sqlite3_bind_null(raw, k);
        else
            throw std::logic_error("SQL value type");
        if (rc != SQLITE_OK)
            fail(db);
    }
    auto records = Json::array();
    while ((status = sqlite3_step(raw)) == SQLITE_ROW) {
        Json row = Json::object();
        for (int i = 0; i < sqlite3_column_count(raw); i++) {
            const char *key = sqlite3_column_name(raw, i);
            switch (sqlite3_column_type(raw, i)) {
            case SQLITE_INTEGER:
                row[key] = sqlite3_column_int64(raw, i);
                break;
            case SQLITE_FLOAT:
                row[key] = sqlite3_column_double(raw, i);
                break;
            case SQLITE_TEXT:
                row[key] = string(reinterpret_cast<const char *>(sqlite3_column_text(raw, i)),
                                  sqlite3_column_bytes(raw, i));
                break;
            default:
                row[key] = nullptr;
            }
        }
        records.push_back(std::move(row));
    }
    if (status != SQLITE_DONE)
        fail(db);
    return records;
}
Json Database::one(const string &sql, Params params) {
    auto result = rows(sql, params);
    require(!result.empty(), 404, "Record not found");
    return result.front();
}
int Database::insert(const string &sql, Params params) {
    rows(sql, params);
    return int(sqlite3_last_insert_rowid(handle_.get()));
}
void Database::initialize(bool demo) {
    Transaction tx(*this);
    const int version = one("PRAGMA user_version").at("user_version");
    if (version > 1)
        throw std::runtime_error("Database belongs to a newer release");
    if (!version) {
        script(R"SQL(
CREATE TABLE users(
 id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL,
 salt TEXT NOT NULL, digest TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','operator','viewer')), enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE lab(
 id INTEGER PRIMARY KEY CHECK(id=1), hour INTEGER NOT NULL DEFAULT 0, scenario TEXT NOT NULL DEFAULT 'normal',
 running INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 10, revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO lab(id) VALUES(1);
CREATE TABLE bins(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE, node INTEGER NOT NULL CHECK(node BETWEEN 1 AND 29),
 type TEXT NOT NULL CHECK(type IN ('plastic','metal','food','mixed')), capacity INTEGER NOT NULL CHECK(capacity BETWEEN 10 AND 2000),
 fill REAL NOT NULL CHECK(fill BETWEEN 0 AND 100), cycle INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX bin_site ON bins(node) WHERE archived=0;
CREATE UNIQUE INDEX bin_name ON bins(name) WHERE archived=0;
CREATE TABLE vehicles(id INTEGER PRIMARY KEY,name TEXT COLLATE NOCASE NOT NULL,capacity INTEGER NOT NULL CHECK(capacity BETWEEN 10 AND 50000),
 maintenance INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX vehicle_name ON vehicles(name) WHERE archived=0;
CREATE TABLE readings(
 id INTEGER PRIMARY KEY, bin_id INTEGER NOT NULL REFERENCES bins, hour INTEGER NOT NULL, cycle INTEGER NOT NULL,
 fill REAL NOT NULL CHECK(fill BETWEEN 0 AND 100), source TEXT NOT NULL
);
CREATE INDEX history ON readings(bin_id,cycle,hour DESC,id DESC);
CREATE INDEX by_time ON readings(hour);
CREATE TABLE trips(
 id INTEGER PRIMARY KEY, vehicle_id INTEGER NOT NULL REFERENCES vehicles, vehicle_name TEXT NOT NULL, hour INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('planned','active','completed','cancelled')),
 plan TEXT NOT NULL, finished INTEGER, created_by INTEGER REFERENCES users
);
CREATE UNIQUE INDEX one_trip ON trips(vehicle_id) WHERE state IN ('planned','active');
CREATE TABLE stops(
 trip_id INTEGER NOT NULL REFERENCES trips, seq INTEGER NOT NULL, bin_id INTEGER NOT NULL REFERENCES bins, name TEXT NOT NULL,
 litres REAL NOT NULL, state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','collected','skipped')),
 PRIMARY KEY(trip_id,seq), UNIQUE(trip_id,bin_id)
);
CREATE UNIQUE INDEX reservation ON stops(bin_id) WHERE state='pending';
CREATE TABLE pickups(
 id INTEGER PRIMARY KEY, trip_id INTEGER REFERENCES trips, bin_id INTEGER NOT NULL REFERENCES bins, name TEXT NOT NULL,
 type TEXT NOT NULL, hour INTEGER NOT NULL, litres REAL NOT NULL, recovered REAL NOT NULL, source TEXT NOT NULL,
 UNIQUE(trip_id,bin_id)
);
CREATE INDEX pickup_time ON pickups(hour);
CREATE TABLE audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, hour INTEGER NOT NULL,
 at_utc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
PRAGMA user_version=1;
)SQL");
        if (demo)
            seed(*this);
    }
    script("CREATE TABLE IF NOT EXISTS live_legs(trip_id INTEGER PRIMARY KEY REFERENCES trips, "
           "started_ms INTEGER NOT NULL)");
    // Relaunch is deliberately paused to prevent unattended changes.
    script("UPDATE lab SET running=0");
    tx.commit();
}
} // namespace strata
