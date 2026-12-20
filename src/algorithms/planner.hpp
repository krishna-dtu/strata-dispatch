#pragma once
#include "models/domain.hpp"
#include <utility>
namespace strata {
struct Node {
    int x, y;
    string name;
};
class Campus {
    std::vector<Node> nodes_;
    std::vector<std::pair<int, int>> edges_;
    std::vector<std::vector<double>> dist_;
    std::vector<std::vector<int>> previous_;
    void index();

  public:
    Campus();
    Campus(std::vector<Node> nodes, std::vector<std::pair<int, int>> edges);
    double distance(int a, int b) const { return dist_.at(a).at(b); }
    std::vector<int> path(int a, int b) const;
    size_t size() const { return nodes_.size(); }
    const Node &node(int id) const { return nodes_.at(id); }
    Json describe() const;
};
class Planner {
    const Campus &map_;
    Tour solve(std::vector<Candidate> stops, bool optimize) const;

  public:
    explicit Planner(const Campus &map) : map_(map) {}
    Plan plan(const std::vector<Candidate> &jobs, double capacity) const;
};
} // namespace strata
