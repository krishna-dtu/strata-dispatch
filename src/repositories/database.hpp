#pragma once
#include "models/domain.hpp"
#include <memory>
#include <sqlite3.h>
namespace strata {
using Params = std::initializer_list<Json>;
class Database {
    std::unique_ptr<sqlite3, decltype(&sqlite3_close_v2)> handle_{nullptr, sqlite3_close_v2};

  public:
    explicit Database(const string &path);
    void script(const char *sql);
    Json rows(const string &sql, Params params = {});
    Json one(const string &sql, Params params = {});
    int insert(const string &sql, Params params = {});
    void initialize(bool demo);
};
class Transaction {
    Database &db_;
    bool committed_ = false;

  public:
    explicit Transaction(Database &db) : db_(db) { db_.script("BEGIN IMMEDIATE"); }
    Transaction(const Transaction &) = delete;
    Transaction &operator=(const Transaction &) = delete;
    void commit() {
        db_.script("COMMIT");
        committed_ = true;
    }
    ~Transaction() {
        if (!committed_) {
            try {
                db_.script("ROLLBACK");
            } catch (...) {
            }
        }
    }
};
void seed(Database &db);
} // namespace strata
