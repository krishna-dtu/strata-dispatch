#include "services/operations.hpp"
#include "algorithms/forecast.hpp"
#include "middleware/validation.hpp"
namespace strata {
Json Operations::lab() {
    return db_.one("SELECT hour,scenario,seconds,running,revision FROM lab");
}
Json Operations::configure(const Json &j) {
    fields(j, {"scenario", "seconds", "running"});
    db_.rows("UPDATE lab SET scenario=?,seconds=?,running=?",
             {choice(j, "scenario", {"normal", "festival", "quiet", "lunch"}),
              integer(j, "seconds", 2, 300), boolean(j, "running")});
    return lab();
}
void Operations::record(int id, double level, const string &source, bool newCycle) {
    db_.rows("UPDATE bins SET fill=?,cycle=cycle+? WHERE id=?", {level, newCycle, id});
    db_.rows("INSERT INTO readings(bin_id,hour,cycle,fill,source) SELECT bins.id,hour,cycle,fill,? FROM "
             "bins,lab WHERE bins.id=?",
             {source, id});
}
void Operations::step() {
    db_.script("UPDATE lab SET hour=hour+1");
    auto settings = lab();
    int hour = settings["hour"];
    string scenario = settings["scenario"];
    for (auto &b : db_.rows("SELECT id,type,fill FROM bins WHERE archived=0 AND id NOT IN (SELECT "
                            "bin_id FROM stops WHERE state='pending')")) {
        int id = b["id"];
        double level = b["fill"];
        const double base = .65 + ((id * 17LL + hour * 31LL + hour / 3) % 19) * .17;
        double factor = hour % 24 < 6 ? .3 : 1.;
        if (scenario == "festival")
            factor = 3.5;
        if (scenario == "quiet")
            factor = .18;
        if (scenario == "lunch")
            factor = b["type"] == "food" ? 5. : 1.3;
        record(id, std::min(100., rounded(level + base * factor)), scenario);
    }
}
Json Operations::enrich(Json b) {
    std::vector<Reading> points;
    auto readings = db_.rows(R"SQL(SELECT hour,fill FROM readings WHERE id IN
      (SELECT max(id) FROM readings WHERE bin_id=? AND cycle=? GROUP BY hour ORDER BY hour DESC LIMIT 12) ORDER BY hour DESC)SQL",
                             {b["id"], b["cycle"]});
    for (auto i = readings.rbegin(); i != readings.rend(); ++i)
        points.push_back({i->at("hour"), i->at("fill")});
    auto p = predict(points);
    const double level = b["fill"], capacity = b["capacity"], litres = rounded(level * capacity / 100);
    b["litres"] = litres;
    b["recovered"] = rounded(litres * recovery(b["type"]));
    b["residual"] = rounded(litres - b["recovered"].get<double>());
    b["due"] = level >= 80;
    b["score"] = urgency(level, p.rate);
    b["forecast"] = {{"hours", p.hours < 0 ? Json(nullptr) : Json(p.hours)},
                     {"rate", rounded(p.rate)},
                     {"samples", p.samples},
                     {"regression", p.samples < 2 ? Json(nullptr) : Json(rounded(p.regression))},
                     {"moving", p.samples < 2 ? Json(nullptr) : Json(rounded(p.moving))}};
    return b;
}
Json Operations::bins(int id) {
    auto rows = db_.rows(R"SQL(SELECT b.id,b.name,b.node,b.type,b.capacity,b.fill,b.cycle,s.trip_id
       FROM bins b LEFT JOIN stops s ON s.bin_id=b.id AND s.state='pending'
       WHERE b.archived=0 AND (?=0 OR b.id=?) ORDER BY b.id)SQL",
                         {id, id});
    for (auto &b : rows)
        b = enrich(std::move(b));
    if (id) {
        require(!rows.empty(), 404, "Bin not found");
        return rows.front();
    }
    return rows;
}
Json Operations::vehicles(int id) {
    auto rows =
        db_.rows(R"SQL(SELECT v.id,v.name,v.capacity,v.maintenance,t.id AS trip_id FROM vehicles v
     LEFT JOIN trips t ON t.vehicle_id=v.id AND t.state IN ('planned','active')
     WHERE v.archived=0 AND (?=0 OR v.id=?) ORDER BY v.id)SQL",
                 {id, id});
    if (id) {
        require(!rows.empty(), 404, "Vehicle not found");
        return rows.front();
    }
    return rows;
}
Json Operations::saveBin(int id, const Json &j) {
    fields(j, {"name", "node", "type", "capacity", "fill", "previous_fill"});
    if (j.contains("previous_fill")) {
        require(id > 0, 422, "Previous fill only applies to an edit");
        require(number(j, "previous_fill", 0, 100) == bins(id)["fill"].get<double>(), 409,
                "New sensor reading. Reopen the bin to edit.");
    }
    auto name = text(j, "name", 60), type = choice(j, "type", {"plastic", "food", "metal", "mixed"});
    int node = integer(j, "node", 1, int(map_.size()) - 1), capacity = integer(j, "capacity", 10, 2000);
    double level = rounded(number(j, "fill", 0, 100));
    if (id) {
        auto old = bins(id);
        require(old["trip_id"].is_null(), 409, "Bin is reserved by a trip");
        db_.rows("UPDATE bins SET name=?,node=?,type=?,capacity=? WHERE id=?",
                 {name, node, type, capacity, id});
        if (old["fill"] != level || old["capacity"] != capacity || old["node"] != node ||
            old["type"] != type)
            record(id, level, "calibration", true);
    } else {
        id = db_.insert("INSERT INTO bins(name,node,type,capacity,fill) VALUES(?,?,?,?,?)",
                        {name, node, type, capacity, level});
        record(id, level, "manual");
    }
    return bins(id);
}
Json Operations::saveVehicle(int id, const Json &j) {
    fields(j, {"name", "capacity", "maintenance"});
    auto name = text(j, "name", 48);
    int capacity = integer(j, "capacity", 10, 50000);
    bool maintenance = boolean(j, "maintenance");
    if (id) {
        require(vehicles(id)["trip_id"].is_null(), 409, "Vehicle is assigned to a trip");
        db_.rows("UPDATE vehicles SET name=?,capacity=?,maintenance=? WHERE id=?",
                 {name, capacity, maintenance, id});
    } else
        id = db_.insert("INSERT INTO vehicles(name,capacity,maintenance) VALUES(?,?,?)",
                        {name, capacity, maintenance});
    return vehicles(id);
}
Json Operations::remove(int id, bool bin) {
    auto item = bin ? bins(id) : vehicles(id);
    require(item["trip_id"].is_null(), 409, "Asset is assigned to a trip");
    db_.rows(bin ? "UPDATE bins SET archived=1 WHERE id=?" : "UPDATE vehicles SET archived=1 WHERE id=?",
             {id});
    return {{"archived", id}};
}
Json Operations::fill(int id, const Json &j) {
    fields(j, {"amount"});
    auto b = bins(id);
    require(b["trip_id"].is_null(), 409, "Bin is reserved by a trip");
    double amount = j.contains("amount") ? number(j, "amount", .01, 100) : 10;
    record(id, std::min(100., rounded(b["fill"].get<double>() + amount)), "manual");
    return bins(id);
}
Json Operations::preview(const Json &j) {
    fields(j, {"vehicle_id", "threshold"});
    auto v = vehicles(integer(j, "vehicle_id"));
    const int threshold = integer(j, "threshold", 1, 100);
    require(v["trip_id"].is_null() && v["maintenance"] == 0, 409, "Choose an available vehicle");
    std::vector<Candidate> jobs;
    for (auto &b : bins()) {
        if (b["trip_id"].is_null() && b["fill"] >= threshold)
            jobs.push_back({b["id"], b["node"], b["fill"], b["litres"], b["score"]});
    }
    auto p = planner_.plan(jobs, v["capacity"]);
    auto tour = [&](const Tour &r) -> Json {
        // Keep the historical stop geometry even when an asset moves or is retired.
        std::vector<int> sites;
        for (int id : r.order) {
            auto found = std::find_if(jobs.begin(), jobs.end(), [&](auto &job) { return job.id == id; });
            sites.push_back(found->node);
        }
        return {{"sites", sites},
                {"order", r.order},
                {"path", r.path},
                {"metres", rounded(r.metres)},
                {"us", r.micros}};
    };
    return {{"vehicle_id", v["id"]},
            {"capacity", v["capacity"]},
            {"revision", lab()["revision"]},
            {"threshold", threshold},
            {"load", rounded(p.load)},
            {"deferred", p.deferred},
            {"baseline", tour(p.baseline)},
            {"optimized", tour(p.optimized)},
            {"saving_pct",
             p.baseline.metres ? rounded(100 * (1 - p.optimized.metres / p.baseline.metres)) : 0.}};
}
Json Operations::dispatch(const Json &j, int actor) {
    fields(j, {"vehicle_id", "threshold", "revision"});
    auto settings = lab();
    require(integer(j, "revision", 0) == settings["revision"], 409,
            "The campus changed. Preview the route again.");
    auto request = j;
    request.erase("revision");
    auto plan = preview(request);
    auto v = vehicles(plan["vehicle_id"]);
    require(!plan["optimized"]["order"].empty(), 409, "No pickups fit this route");
    int id = db_.insert("INSERT INTO trips(vehicle_id,vehicle_name,hour,state,plan,created_by) "
                        "VALUES(?,?,?,'planned',?,?)",
                        {v["id"], v["name"], settings["hour"], plan.dump(), actor});
    int seq = 0;
    for (int bin : plan["optimized"]["order"]) {
        auto b = bins(bin);
        db_.rows("INSERT INTO stops(trip_id,seq,bin_id,name,litres) VALUES(?,?,?,?,?)",
                 {id, ++seq, bin, b["name"], b["litres"]});
    }
    return trips(id);
}
Json Operations::trips(int id) {
    auto rows = db_.rows(
        R"SQL(SELECT id,vehicle_id,vehicle_name,hour,state,plan,finished FROM trips WHERE ?=0 OR id=?
       ORDER BY state IN ('active','planned') DESC,id DESC LIMIT 50)SQL",
        {id, id});
    for (auto &t : rows) {
        t["plan"] = Json::parse(t["plan"].get<string>());
        t["stops"] = db_.rows(
            "SELECT seq,bin_id,name,litres,state FROM stops WHERE trip_id=? ORDER BY seq", {t["id"]});
    }
    if (id) {
        require(!rows.empty(), 404, "Trip not found");
        return rows.front();
    }
    return rows;
}
Json Operations::transition(int id, const string &action, const Json &j) {
    auto t = trips(id);
    if (action == "start") {
        fields(j, {});
        require(t["state"] == "planned", 409, "Only planned trips can start");
        db_.rows("UPDATE trips SET state='active' WHERE id=?", {id});
    } else if (action == "cancel") {
        fields(j, {});
        require(t["state"] == "planned" || t["state"] == "active", 409, "This trip is closed");
        db_.rows("UPDATE stops SET state='skipped' WHERE trip_id=? AND state='pending'", {id});
        db_.rows("UPDATE trips SET state='cancelled',finished=(SELECT hour FROM lab) WHERE id=?", {id});
    } else if (action == "collect") {
        fields(j, {"bin_id"});
        require(t["state"] == "active", 409, "Start this trip before collecting");
        auto next = db_.one(
            "SELECT * FROM stops WHERE trip_id=? AND state='pending' ORDER BY seq LIMIT 1", {id});
        int bin = integer(j, "bin_id");
        require(bin == next["bin_id"], 409, "Collect the next scheduled stop");
        auto b = bins(bin);
        db_.rows("INSERT INTO pickups(trip_id,bin_id,name,type,hour,litres,recovered,source) "
                 "VALUES(?,?,?,?,?,?,?,'trip')",
                 {id, bin, b["name"], b["type"], lab()["hour"], next["litres"], b["recovered"]});
        record(bin, 0, "pickup", true);
        db_.rows("UPDATE stops SET state='collected' WHERE trip_id=? AND bin_id=?", {id, bin});
        db_.rows("UPDATE trips SET state='completed',finished=(SELECT hour FROM lab) WHERE id=? AND NOT "
                 "EXISTS(SELECT 1 FROM stops WHERE trip_id=? AND state='pending')",
                 {id, id});
    } else
        throw Error(404, "Unknown trip action");
    setLeg(id);
    return trips(id);
}
} // namespace strata
