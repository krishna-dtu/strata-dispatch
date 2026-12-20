#include "repositories/database.hpp"
namespace strata {
void seed(Database &db) {
    struct Fixture {
        const char *name, *type;
        int node, capacity, target;
    };
    static const Fixture bins[] = {
        {"Campus Gate", "plastic", 1, 120, 40},      {"Main Canteen", "food", 20, 240, 98},
        {"Library Walk", "mixed", 15, 120, 72},      {"Sports Complex", "plastic", 10, 180, 89},
        {"Engineering Block", "metal", 19, 140, 84}, {"North Gate", "mixed", 26, 180, 37},
        {"Dining Hall", "food", 8, 240, 100},        {"Design Studio", "mixed", 13, 120, 51},
        {"Administration", "plastic", 22, 120, 42},  {"Hostel West", "mixed", 7, 240, 93},
        {"Auditorium", "metal", 16, 140, 25},        {"East Gate", "plastic", 11, 180, 81},
        {"Innovation Lab", "metal", 18, 120, 60},    {"Central Plaza", "plastic", 14, 200, 87},
        {"Student Centre", "food", 9, 200, 62},      {"Science Block", "mixed", 21, 120, 30},
        {"North Parking", "metal", 29, 160, 54},     {"Bus Terminal", "mixed", 5, 200, 68}};
    constexpr int end = 13 * 24 + 14;
    db.rows("UPDATE lab SET hour=?", {end});
    db.script("INSERT INTO vehicles(name,capacity,maintenance) VALUES('SD-01 Atlas',1600,0),('SD-02 "
              "Finch',650,0),('SD-03 Orion',1100,1)");
    for (auto &b : bins) {
        int id = db.insert("INSERT INTO bins(name,type,node,capacity,fill) VALUES(?,?,?,?,?)",
                           {b.name, b.type, b.node, b.capacity, b.target});
        int cycle = 0;
        double level = (id * 11) % 54;
        const int start = end - 14 - id % 9;
        for (int h = 0; h <= end; ++h) {
            const int hour = h % 24;
            const double noise = ((id * 37 + h * 13 + h / 12 * 3) % 17) / 10.;
            if (h == start || (h < start && level >= 85 + id % 13)) {
                double qty = rounded(level * b.capacity / 100.);
                db.rows("INSERT INTO pickups(bin_id,name,type,hour,litres,recovered,source) "
                        "VALUES(?,?,?,?,?,?,'seed')",
                        {id, b.name, b.type, h, qty, rounded(qty * recovery(b.type))});
                ++cycle;
                level = 0;
            } else if (h > start) {
                double t = double(h - start) / (end - start);
                level = rounded(b.target * t + (h == end ? 0 : noise * .65));
            } else {
                double rate = hour < 6 ? .25 : ((hour == 12 || hour == 18) ? 6. : 2.6);
                level = std::min(100., rounded(level + rate * (.5 + .12 * (id % 7)) + noise));
            }
            db.rows("INSERT INTO readings(bin_id,hour,cycle,fill,source) VALUES(?,?,?,?,'seed')",
                    {id, h, cycle, level});
        }
        db.rows("UPDATE bins SET cycle=? WHERE id=?", {cycle, id});
    }
}
} // namespace strata
