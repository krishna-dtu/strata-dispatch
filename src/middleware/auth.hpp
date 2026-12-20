#pragma once
#include "repositories/database.hpp"
#include <chrono>
#include <deque>
#include <unordered_map>
namespace strata {
class Auth {
    using Clock = std::chrono::steady_clock;
    struct Session {
        Json user;
        Clock::time_point expires;
    };
    Database &db_;
    string setup_;
    std::unordered_map<string, Session> sessions_;
    std::deque<Clock::time_point> failures_;
    void checkRate();
    void invalidate(int id);

  public:
    explicit Auth(Database &db);
    const string &setupCode() const { return setup_; }
    Json login(const Json &body, bool setup, string &cookie);
    void logout(const string &token) { sessions_.erase(token); }
    bool active(const string &token) const;
    Json current(const string &token) const;
    Json users();
    Json create(const Json &body, bool first = false);
    Json update(int id, const Json &body, int actor, bool remove);
    void changePassword(const Json &body, int id);
};
} // namespace strata
