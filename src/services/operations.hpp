#pragma once
#include "algorithms/planner.hpp"
#include "repositories/database.hpp"
namespace strata {
class Operations {
    Database &db_;
    const Campus &map_;
    Planner planner_;
    void record(int id, double fill, const string &source, bool newCycle = false);
    Json enrich(Json b);
    void setLeg(int id);

  public:
    Operations(Database &db, const Campus &map) : db_(db), map_(map), planner_(map) {}
    Json positions();
    Json lab();
    Json configure(const Json &j);
    void step();
    Json bins(int id = 0);
    Json vehicles(int id = 0);
    Json saveBin(int id, const Json &j);
    Json saveVehicle(int id, const Json &j);
    Json remove(int id, bool bin);
    Json fill(int id, const Json &j);
    Json preview(const Json &j);
    Json dispatch(const Json &j, int actor);
    Json trips(int id = 0);
    Json transition(int id, const string &action, const Json &j);
};
} // namespace strata
