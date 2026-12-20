#pragma once
#include "repositories/database.hpp"
namespace strata {
class Analytics {
    Database &db_;

  public:
    explicit Analytics(Database &db) : db_(db) {}
    Json report(int days);
    Json history(int id);
    string csv(const string &kind);
};
} // namespace strata
