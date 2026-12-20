#pragma once
#include "middleware/auth.hpp"
#include "services/analytics.hpp"
#include "services/operations.hpp"
#include <optional>
namespace strata {
struct Reply {
    Json data;
    int status = 200;
    std::optional<string> session;
    string download;
    bool changed = false;
    Reply(Json data, int status = 200) : data(std::move(data)), status(status) {}
};
// The transport serializes calls into this application boundary, including timer events.
class Api {
    Database &db_;
    Campus campus_;
    Auth auth_;
    Operations ops_;
    Analytics analytics_;
    using Clock = std::chrono::steady_clock;
    Clock::time_point next_ = Clock::now();

  public:
    explicit Api(Database &db) : db_(db), auth_(db), ops_(db, campus_), analytics_(db) {}
    string code() const { return auth_.setupCode(); }
    bool active(const string &token) const { return auth_.active(token); }
    Reply handle(const string &method, const string &path, const Json &body, const string &token);
    Json snapshot();
    Json positions() { return ops_.positions(); }
    bool tick();
};
} // namespace strata
