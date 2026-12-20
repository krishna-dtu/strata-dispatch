#include "services/analytics.hpp"
#include "algorithms/forecast.hpp"
#include <sstream>
namespace strata {
Json Analytics::history(int id) {
    db_.one("SELECT 1 FROM bins WHERE id=?", {id});
    return db_.rows(
        "SELECT hour,fill,cycle,source FROM readings WHERE bin_id=? ORDER BY id DESC LIMIT 168", {id});
}
Json Analytics::report(int days) {
    require(days == 1 || days == 7 || days == 14 || days == 30, 422, "Choose 1, 7, 14 or 30 days");
    int now = db_.one("SELECT hour FROM lab")["hour"];
    int first = std::max(0, now / 24 - days + 1);
    Json daily = Json::array();
    for (int i = first; i <= now / 24; ++i)
        daily.push_back({{"day", i + 1}, {"litres", 0}, {"recovered", 0}, {"count", 0}});
    auto totals = db_.rows("SELECT hour/24 AS day,round(sum(litres),2) litres,round(sum(recovered),2) "
                           "recovered,count(*) count FROM pickups WHERE hour>=? GROUP BY hour/24",
                           {first * 24});
    for (auto &r : totals) {
        int d = r["day"];
        r["day"] = d + 1;
        daily.at(d - first) = r;
    }
    auto composition =
        db_.rows("SELECT type,round(sum(litres),2) litres,round(sum(recovered),2) recovered FROM "
                 "pickups WHERE hour>=? GROUP BY type ORDER BY litres DESC",
                 {first * 24});
    auto trends = db_.rows(
        R"SQL(SELECT hour,round(avg(fill),2) avg_fill,sum(fill>=80) due FROM readings WHERE id IN
        (SELECT max(id) FROM readings WHERE hour>=? GROUP BY bin_id,hour) GROUP BY hour ORDER BY hour)SQL",
        {now - 23});
    // Only the final reading in each simulated hour of a cycle is available at that forecast origin.
    auto points = db_.rows(R"SQL(SELECT bin_id,cycle,hour,fill FROM readings WHERE id IN
        (SELECT max(id) FROM readings WHERE hour>=? GROUP BY bin_id,cycle,hour) ORDER BY bin_id,cycle,hour)SQL",
                           {first * 24});
    Errors lr, ma;
    std::vector<Reading> series;
    int previous = -1, cycle = -1;
    for (auto &r : points) {
        if (r["bin_id"] != previous || r["cycle"] != cycle) {
            evaluate(series, lr, ma);
            series.clear();
            previous = r["bin_id"];
            cycle = r["cycle"];
        }
        series.push_back({r["hour"], r["fill"]});
    }
    evaluate(series, lr, ma);
    auto routes = db_.one(
        R"SQL(SELECT count(*) count,coalesce(round(sum(json_extract(plan,'$.baseline.metres')),2),0) baseline,
        coalesce(round(sum(json_extract(plan,'$.optimized.metres')),2),0) optimized FROM trips WHERE state='completed' AND finished>=?)SQL",
        {first * 24});
    return {{"days", days},         {"daily", daily},   {"composition", composition},
            {"hourly", trends},     {"routes", routes}, {"regression", lr.report()},
            {"moving", ma.report()}};
}
string Analytics::csv(const string &kind) {
    string query;
    if (kind == "pickups")
        query =
            "SELECT id,hour,trip_id,bin_id,name,type,litres,recovered,source FROM pickups ORDER BY id";
    else if (kind == "readings")
        query = "SELECT id,hour,bin_id,cycle,fill,source FROM readings ORDER BY id";
    else if (kind == "bins")
        query = "SELECT id,name,node,type,capacity,fill,archived FROM bins ORDER BY id";
    else if (kind == "routes")
        query = "SELECT id,vehicle_name,hour,finished,state,json_extract(plan,'$.baseline.metres') "
                "baseline_m,json_extract(plan,'$.optimized.metres') optimized_m FROM trips ORDER BY id";
    else
        throw Error(404, "Unknown export");
    // Keep spreadsheet text inert even for names starting with formula operators.
    auto quote = [](string s) {
        if (!s.empty() && string("=+-@\t\r").find(s.front()) != string::npos)
            s = "'" + s;
        for (size_t i = 0; (i = s.find('"', i)) != string::npos; i += 2)
            s.insert(i, 1, '"');
        return "\"" + s + "\"";
    };
    std::ostringstream out;
    Json empty = db_.one("SELECT * FROM (SELECT 1 AS stub) LEFT JOIN (" + query + " LIMIT 0) ON 1=1");
    empty.erase("stub");
    out << "dataset";
    for (auto &field : empty.items())
        out << ',' << field.key();
    out << "\r\n";
    for (int offset = 0;; offset += 500) {
        auto chunk = db_.rows(query + " LIMIT 500 OFFSET ?", {offset});
        for (auto &row : chunk) {
            out << "simulation";
            for (auto &cell : row) {
                out << ',';
                if (cell.is_string())
                    out << quote(cell.get<string>());
                else if (!cell.is_null())
                    out << cell.dump();
            }
            out << "\r\n";
        }
        if (chunk.size() < 500)
            break;
    }
    return out.str();
}
} // namespace strata
