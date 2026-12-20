#include "services/operations.hpp"
#include <chrono>
namespace strata {
namespace {
long long epochMs() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}
} // namespace
// Called in the same transaction as the state change. A reopened database keeps its last leg.
void Operations::setLeg(int id) {
    db_.rows("DELETE FROM live_legs WHERE trip_id=?", {id});
    db_.rows(
        "INSERT INTO live_legs(trip_id,started_ms) SELECT id,? FROM trips WHERE id=? AND state='active'",
        {epochMs(), id});
}
Json Operations::positions() {
    // Trip travel is an accelerated illustration. No pickup is inferred from position.
    constexpr double metresPerSecond = 36.;
    const auto now = epochMs();
    auto legs = db_.rows(R"SQL(
       SELECT t.id trip_id,t.vehicle_id,l.started_ms,s.bin_id,s.seq,
              json_extract(t.plan, '$.optimized.sites[' || (s.seq-1) || ']') destination,
              CASE WHEN s.seq=1 THEN 0
                   ELSE json_extract(t.plan, '$.optimized.sites[' || (s.seq-2) || ']') END origin
       FROM trips t JOIN stops s ON s.trip_id=t.id AND s.state='pending'
       LEFT JOIN live_legs l ON l.trip_id=t.id
       WHERE t.state='active' AND s.seq=(SELECT min(seq) FROM stops WHERE trip_id=t.id AND state='pending')
       ORDER BY t.id)SQL");
    auto out = Json::array();
    for (const auto &leg : legs) {
        int from = leg["origin"], to = leg["destination"];
        const auto path = map_.path(from, to);
        const double length = map_.distance(from, to);
        const double elapsed = leg["started_ms"].is_null()
                                   ? length / metresPerSecond
                                   : std::max(0., (now - leg["started_ms"].get<long long>()) / 1000.);
        double travelled = std::min(length, elapsed * metresPerSecond);
        double remaining = length - travelled;
        double x = map_.node(to).x, y = map_.node(to).y;
        for (size_t i = 1; i < path.size(); ++i) {
            const double distance = map_.distance(path[i - 1], path[i]);
            if (travelled < distance) {
                auto &a = map_.node(path[i - 1]);
                auto &b = map_.node(path[i]);
                const double part = travelled / distance;
                x = a.x + (b.x - a.x) * part;
                y = a.y + (b.y - a.y) * part;
                break;
            }
            travelled -= distance;
        }
        out.push_back({{"trip_id", leg["trip_id"]},
                       {"vehicle_id", leg["vehicle_id"]},
                       {"bin_id", leg["bin_id"]},
                       {"seq", leg["seq"]},
                       {"x", rounded(x)},
                       {"y", rounded(y)},
                       {"remaining_m", rounded(remaining)},
                       {"arrived", remaining < .01},
                       {"simulated", true}});
    }
    return out;
}
} // namespace strata
