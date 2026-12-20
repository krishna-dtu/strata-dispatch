#pragma once
#include "controllers/api.hpp"
#include <crow.h>
#include <memory>
namespace strata {
using Socket = crow::websocket::connection;
using WebSocket = crow::websocket::Connection<crow::SocketAdaptor, crow::SimpleApp>;
struct Subscription {
    string token;
    bool stream;
};
// Transport and timer share the application's lock. All subscribers see commits in the same order.
// Snapshot and deltas are restricted to the common, authenticated read model (no account data).
class Live {
    struct Peer {
        std::weak_ptr<Socket> socket;
        Subscription sub;
    };
    std::vector<Peer> clients_;
    Json latest_, lastPositions_;
    using Clock = std::chrono::steady_clock;
    Clock::time_point pulse_ = Clock::now();
    int revision() const { return latest_["lab"]["revision"]; }

  public:
    bool full() const { return clients_.size() >= 128; }
    void join(Socket &conn, Subscription sub, Api &api) {
        if (!api.active(sub.token)) {
            conn.close("Session expired", 1008);
            return;
        }
        if (sub.stream) {
            if (latest_.is_null())
                latest_ = api.snapshot();
            const auto points = api.positions();
            if (lastPositions_.is_null())
                lastPositions_ = points;
            conn.send_text(Json{{"event", "snapshot"},
                                {"revision", revision()},
                                {"data", latest_},
                                {"positions", points}}
                               .dump());
        } else
            conn.send_text(R"({"event":"ready"})");
        clients_.push_back({static_cast<WebSocket &>(conn).shared_from_this(), std::move(sub)});
    }
    void publish(Api &api, bool changed) {
        bool any = false;
        clients_.erase(std::remove_if(clients_.begin(), clients_.end(),
                                      [&](auto &p) {
                                          auto socket = p.socket.lock();
                                          if (!socket)
                                              return true;
                                          if (!api.active(p.sub.token)) {
                                              socket->close("Session expired", 1008);
                                              return true;
                                          }
                                          if (p.sub.stream)
                                              any = true;
                                          else if (changed)
                                              socket->send_text(R"({"event":"refresh"})");
                                          return false;
                                      }),
                       clients_.end());
        if (!any) {
            latest_ = nullptr;
            lastPositions_ = nullptr;
            return;
        }
        const auto now = Clock::now();
        bool heartbeat = now - pulse_ >= std::chrono::seconds(10);
        Json frame;
        if (changed || latest_.is_null()) {
            auto next = api.snapshot();
            if (latest_.is_null())
                frame = {{"event", "snapshot"}, {"data", next}};
            else if (next["lab"]["revision"] != revision()) {
                Json patch = Json::object();
                for (auto &kv : next.items())
                    if (kv.value() != latest_[kv.key()])
                        patch[kv.key()] = kv.value();
                frame = {{"event", "patch"}, {"from", revision()}, {"data", std::move(patch)}};
            }
            latest_ = std::move(next);
        }
        const bool active = std::any_of(latest_["trips"].begin(), latest_["trips"].end(),
                                        [](const Json &t) { return t["state"] == "active"; });
        Json points = active ? api.positions() : Json::array();
        if (frame.is_null()) {
            if (points != lastPositions_)
                frame = {{"event", "motion"}};
            else if (heartbeat)
                frame = {{"event", "pulse"}};
            else
                return;
        }
        lastPositions_ = points;
        frame["positions"] = std::move(points);
        frame["revision"] = revision();
        const auto data = frame.dump();
        for (auto &p : clients_)
            if (p.sub.stream)
                if (auto socket = p.socket.lock())
                    socket->send_text(data);
        pulse_ = now;
    }
};
} // namespace strata
