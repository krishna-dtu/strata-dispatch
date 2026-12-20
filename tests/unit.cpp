#include "algorithms/forecast.hpp"
#include "algorithms/planner.hpp"
#include "repositories/database.hpp"
#include "services/analytics.hpp"
#include "services/operations.hpp"
#include <iostream>
#include <numeric>
#include <random>
using namespace strata;
namespace {
int checks = 0;
void check(bool value, const char *label) {
    if (!value)
        throw std::runtime_error(label);
    ++checks;
}
bool near(double a, double b) {
    return std::abs(a - b) < 1e-6;
}
void testRoads() {
    Campus graph({{0, 0, "depot"}, {3, 4, "one"}, {6, 8, "two"}, {6, 0, "three"}, {0, 1, "isolated"}},
                 {{0, 3}, {3, 2}, {0, 1}, {1, 2}});
    check(near(graph.distance(0, 2), 10), "Shortest path length");
    check(graph.path(2, 0) == std::vector<int>({2, 1, 0}), "Expand intermediate junctions");
    check(graph.path(1, 1) == std::vector<int>{1}, "Same node");
    check(!std::isfinite(graph.distance(0, 4)), "Unreachable point");
    Planner planner(graph);
    auto p = planner.plan(
        {{1, 1, 82, 25, 82}, {2, 2, 100, 100, 130}, {3, 4, 99, 20, 120}, {4, 3, 90, 20, 90}}, 120);
    check(p.deferred == std::vector<int>({3, 1}), "Unreachable and over limit");
    check(p.load == 120 && p.optimized.order.size() == 2, "Priority and exact capacity");
    check(planner.plan({}, 10).optimized.metres == 0, "Empty");
    check(planner.plan({{1, 1, 100, 120, 130}}, 119).optimized.order.empty(), "Too big");
    bool rejected = false;
    try {
        planner.plan({{1, 1, 20, 10, 20}, {1, 2, 30, 5, 30}}, 50);
    } catch (const Error &) {
        rejected = true;
    }
    check(rejected, "Duplicate pickup");
    Campus campus;
    Planner campusPlanner(campus);
    std::mt19937 rng(42);
    for (int run = 0; run < 100; ++run) {
        std::vector<Candidate> jobs;
        for (int node = 1; node < 30; ++node)
            jobs.push_back({node, node, 95., double(40 + rng() % 200), double(rng() % 125)});
        double cap = 100 + rng() % 4000;
        auto plan = campusPlanner.plan(jobs, cap);
        auto &route = plan.optimized;
        check(plan.load <= cap, "Capacity invariant");
        auto sorted = route.order;
        std::sort(sorted.begin(), sorted.end());
        check(sorted == plan.baseline.order && sorted.size() + plan.deferred.size() == jobs.size(),
              "Same manifest");
        check(route.metres <= plan.baseline.metres + 1e-6, "No regression");
        check(route.path.front() == 0 && route.path.back() == 0, "Depot return");
        double total = 0;
        for (size_t i = 1; i < route.path.size(); ++i)
            total += campus.distance(route.path[i - 1], route.path[i]);
        check(near(total, route.metres), "Road polyline equals distance");
    }
}
void testForecast() {
    std::vector<Reading> series = {{0, 20}, {1, 25}, {2, 30}, {3, 35}, {4, 40}, {5, 45}};
    auto p = predict(series);
    check(near(p.regression, 50) && near(p.moving, 50) && p.hours == 11, "Linear series");
    check(predict({}).hours == -1 && predict({{1, 20}}).hours == -1, "Insufficient data");
    check(predict({{0, 50}, {1, 50}}).hours == -1, "Flat level");
    check(predict({{0, 80}, {2, 100}}).hours == 0, "Overflow");
    check(predict({{1, 60}, {2, 95}}).moving == 100, "Clip");
    check(urgency(100, 0) > urgency(99, 10) && urgency(85, 3) > urgency(90, 0), "Queue scoring");
    Errors a, b;
    evaluate(series, a, b);
    check(a.count == 2 && a.absolute == 0 && b.squared == 0, "Walk forward without leakage");
    a.add(2, 0);
    a.add(6, 2);
    check(a.report()["mae"] == 1.5 && a.report()["rmse"] == 2.24, "MAE/RMSE");
    Errors x, y;
    evaluate({{0, 1}, {1, 2}, {2, 3}, {3, 4}, {5, 6}}, x, y);
    check(!x.count && x.report()["mae"].is_null(), "Skip gaps");
}
void testStorage() {
    Database db(":memory:");
    db.initialize(false);
    Campus campus;
    Operations ops(db, campus);
    Analytics analytics(db);
    check(ops.bins().empty() && analytics.report(7)["daily"].size() == 1, "Empty installation");
    {
        Transaction tx(db);
        db.script("INSERT INTO vehicles(name,capacity) VALUES('A',45)");
    }
    check(ops.vehicles().empty(), "RAII rollback");
    auto b = ops.saveBin(
        0, {{"name", "North"}, {"node", 1}, {"capacity", 150}, {"type", "food"}, {"fill", 79}});
    check(!b["due"].get<bool>() && b["recovered"] == 47.4, "Composition");
    b = ops.fill(1, {{"amount", 1}});
    check(b["due"] == true && b["recovered"] == 48 && b["residual"] == 72, "Threshold and sorting");
    b = ops.fill(1, {{"amount", 35}});
    check(b["fill"] == 100 && b["forecast"]["hours"] == 0, "Clamp addition");
    ops.remove(1, true);
    check(ops.bins().empty() && analytics.history(1).size() == 3, "Soft deletion preserves history");
    check(db.one("PRAGMA integrity_check")["integrity_check"] == "ok" &&
              db.rows("PRAGMA foreign_key_check").empty(),
          "Database integrity");
}
} // namespace
int main() {
    try {
        testRoads();
        testForecast();
        testStorage();
        std::cout << checks << " assertions passed, including 100 generated manifests\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
