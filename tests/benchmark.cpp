#include "algorithms/planner.hpp"
#include "services/analytics.hpp"
#include "services/operations.hpp"
#include <iostream>
#include <numeric>
using namespace strata;
namespace {
Json summary(std::vector<double> values) {
    std::sort(values.begin(), values.end());
    size_t n = values.size();
    return {{"mean_us", std::accumulate(values.begin(), values.end(), 0.) / n},
            {"median_us", values[n / 2]},
            {"p95_us", values[(n * 95 - 1) / 100]}};
}
} // namespace
int main() {
    Database db(":memory:");
    db.initialize(true);
    Campus campus;
    Planner planner(campus);
    Operations ops(db, campus);
    std::vector<Candidate> jobs;
    for (auto &b : ops.bins())
        if (b["due"] == true)
            jobs.push_back({b["id"], b["node"], b["fill"], b["litres"], b["score"]});
    auto sample = ops.preview({{"vehicle_id", 1}, {"threshold", 80}});
    if (jobs.size() != 7 || sample["optimized"]["metres"] >= sample["baseline"]["metres"] ||
        sample["load"] > 1600)
        return 1;
    const int runs = 10000;
    std::vector<double> base, optimized;
    base.reserve(runs);
    optimized.reserve(runs);
    for (int i = -200; i < runs; i++) {
        auto result = planner.plan(jobs, 1600);
        if (i < 0)
            continue;
        base.push_back(result.baseline.micros);
        optimized.push_back(result.optimized.micros);
    }
    auto metrics = Analytics(db).report(14);
    Json result = {{"dataset", "synthetic 14-day campus, 80% threshold, vehicle 1"},
                   {"runs", runs},
                   {"warmup", 200},
                   {"baseline", summary(base)},
                   {"optimized", summary(optimized)},
                   {"load_l", sample["load"]},
                   {"savings_pct", sample["saving_pct"]},
                   {"linear_regression", metrics["regression"]},
                   {"moving_average", metrics["moving"]}};
    for (string k : {"baseline", "optimized"}) {
        result[k]["distance_m"] = sample[k]["metres"];
        result[k]["order"] = sample[k]["order"];
    }
    std::cout << result.dump(2) << '\n';
}
