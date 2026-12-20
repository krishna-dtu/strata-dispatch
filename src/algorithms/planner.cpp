#include "algorithms/planner.hpp"
#include <chrono>
#include <limits>
#include <queue>
#include <set>
#include <tuple>
namespace strata {
// Coordinates in metres, origin at the north-west corner of the schematic.
Campus::Campus()
    : nodes_{
          {85, 603, "Service depot"},   {255, 603, "South gate"},        {440, 603, "Hostel courtyard"},
          {620, 603, "Residence east"}, {812, 603, "Fitness centre"},    {1010, 603, "Bus terminal"},
          {85, 462, "Recycling yard"},  {255, 462, "Hostel west"},       {440, 462, "Dining hall"},
          {620, 462, "Student centre"}, {812, 462, "Sports complex"},    {1010, 462, "East gate"},
          {85, 310, "Workshop"},        {255, 310, "Design studio"},     {440, 310, "Central plaza"},
          {620, 310, "Library"},        {812, 310, "Auditorium"},        {1010, 310, "Visitor parking"},
          {85, 164, "Innovation lab"},  {255, 164, "Engineering block"}, {440, 164, "Main canteen"},
          {620, 164, "Science block"},  {812, 164, "Administration"},    {1010, 164, "Medical centre"},
          {85, 48, "West gate"},        {255, 48, "Research park"},      {440, 48, "North gate"},
          {620, 48, "Lecture halls"},   {812, 48, "Faculty housing"},    {1010, 48, "North parking"}} {
    const std::set<int> skipRight = {7, 10, 15, 19, 22};
    const std::set<int> skipUp = {2, 4, 7, 10, 12, 15, 19, 22};
    for (int i = 0; i < 30; ++i) {
        if (i % 6 != 5 && !skipRight.count(i))
            edges_.emplace_back(i, i + 1);
        if (i < 24 && !skipUp.count(i))
            edges_.emplace_back(i, i + 6);
    }
    edges_.emplace_back(1, 8);
    edges_.emplace_back(9, 16);
    edges_.emplace_back(16, 23);
    index();
}
Campus::Campus(std::vector<Node> nodes, std::vector<std::pair<int, int>> edges)
    : nodes_(std::move(nodes)), edges_(std::move(edges)) {
    index();
}
void Campus::index() {
    using Item = std::pair<double, int>;
    std::vector<std::vector<Item>> adjacency(size());
    for (auto [a, b] : edges_) {
        auto &u = nodes_.at(a), &v = nodes_.at(b);
        double w = std::hypot(double(u.x) - v.x, double(u.y) - v.y);
        adjacency[a].emplace_back(w, b);
        adjacency[b].emplace_back(w, a);
    }
    dist_.assign(size(), std::vector<double>(size(), std::numeric_limits<double>::infinity()));
    previous_.assign(size(), std::vector<int>(size(), -1));
    for (int source = 0; source < int(size()); ++source) {
        auto &d = dist_[source];
        d[source] = 0;
        std::priority_queue<Item, std::vector<Item>, std::greater<Item>> q;
        q.push({0, source});
        while (!q.empty()) {
            auto [cost, u] = q.top();
            q.pop();
            if (cost > d[u])
                continue;
            for (auto [weight, v] : adjacency[u])
                if (d[v] > cost + weight) {
                    d[v] = cost + weight;
                    previous_[source][v] = u;
                    q.emplace(d[v], v);
                }
        }
    }
}
std::vector<int> Campus::path(int a, int b) const {
    require(std::isfinite(distance(a, b)), 422, "Unreachable road node");
    std::vector<int> out;
    while (b != a) {
        out.push_back(b);
        b = previous_[a][b];
    }
    out.push_back(a);
    std::reverse(out.begin(), out.end());
    return out;
}
Json Campus::describe() const {
    Json nodes = Json::array();
    for (auto &n : nodes_)
        nodes.push_back({{"x", n.x}, {"y", n.y}, {"name", n.name}});
    return {{"nodes", nodes}, {"edges", edges_}, {"width", 1100}, {"height", 660}};
}
Tour Planner::solve(std::vector<Candidate> jobs, bool optimize) const {
    using Clock = std::chrono::steady_clock;
    auto then = Clock::now();
    Tour out;
    const auto byId = [](const auto &a, const auto &b) { return a.id < b.id; };
    std::sort(jobs.begin(), jobs.end(), byId);
    auto node = [&](size_t i) { return i == 0 || i > jobs.size() ? 0 : jobs[i - 1].node; };
    auto cost = [&](size_t i, size_t j) { return map_.distance(node(i), node(j)); };
    if (optimize) {
        // Nearest neighbour with deterministic tie-breaking, followed by 2-opt on a closed tour.
        for (size_t i = 0; i < jobs.size(); ++i) {
            int here = node(i);
            auto best = std::min_element(jobs.begin() + i, jobs.end(), [&](auto &a, auto &b) {
                return std::make_pair(map_.distance(here, a.node), a.id) <
                       std::make_pair(map_.distance(here, b.node), b.id);
            });
            std::iter_swap(jobs.begin() + i, best);
        }
        bool improved = true;
        while (improved) {
            improved = false;
            for (size_t i = 1; i < jobs.size(); ++i)
                for (size_t j = i + 1; j <= jobs.size(); ++j) {
                    if (cost(i - 1, j) + cost(i, j + 1) + 1e-8 < cost(i - 1, i) + cost(j, j + 1)) {
                        std::reverse(jobs.begin() + i - 1, jobs.begin() + j);
                        improved = true;
                    }
                }
        }
    }
    out.path.push_back(0);
    for (size_t i = 0; i <= jobs.size(); ++i) {
        if (i < jobs.size())
            out.order.push_back(jobs[i].id);
        auto part = map_.path(node(i), node(i + 1));
        out.metres += cost(i, i + 1);
        out.path.insert(out.path.end(), part.begin() + 1, part.end());
    }
    out.micros = std::chrono::duration<double, std::micro>(Clock::now() - then).count();
    return out;
}
Plan Planner::plan(const std::vector<Candidate> &jobs, double capacity) const {
    require(capacity > 0 && std::isfinite(capacity), 422, "Invalid vehicle capacity");
    auto lower = [](const Candidate &a, const Candidate &b) {
        if (a.score != b.score)
            return a.score < b.score;
        return a.id > b.id;
    };
    std::priority_queue<Candidate, std::vector<Candidate>, decltype(lower)> queue(lower);
    std::set<int> ids;
    for (const auto &job : jobs) {
        require(job.node > 0 && job.node < int(map_.size()) && ids.insert(job.id).second &&
                    job.litres > 0 && std::isfinite(job.litres) && std::isfinite(job.score),
                422, "Invalid pickup");
        queue.push(job);
    }
    Plan result;
    std::vector<Candidate> selected;
    while (!queue.empty()) {
        auto job = queue.top();
        queue.pop();
        if (!std::isfinite(map_.distance(0, job.node)) || result.load + job.litres > capacity + 1e-8) {
            result.deferred.push_back(job.id);
            continue;
        }
        result.load += job.litres;
        selected.push_back(job);
    }
    result.baseline = solve(selected, false);
    result.optimized = solve(selected, true);
    if (result.baseline.metres < result.optimized.metres) {
        double elapsed = result.optimized.micros;
        result.optimized = result.baseline;
        result.optimized.micros = elapsed;
    }
    return result;
}
} // namespace strata
