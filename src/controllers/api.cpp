#include "controllers/api.hpp"
#include "middleware/validation.hpp"
#include <charconv>
namespace strata {
namespace {
int parseId(const string &s) {
    int id = 0;
    auto result = std::from_chars(s.data(), s.data() + s.size(), id);
    require(result.ec == std::errc() && result.ptr == s.data() + s.size() && id > 0, 400,
            "Invalid identifier");
    return id;
}
} // namespace
Json Api::snapshot() {
    return Json{{"bins", ops_.bins()},
                {"vehicles", ops_.vehicles()},
                {"trips", ops_.trips()},
                {"lab", ops_.lab()},
                {"campus", campus_.describe()},
                {"analytics", analytics_.report(7)},
                {"pickups", db_.rows("SELECT id,trip_id,bin_id,name,hour,litres,type,source FROM "
                                     "pickups ORDER BY id DESC LIMIT 20")},
                {"simulated", true}};
}
bool Api::tick() {
    auto settings = ops_.lab();
    if (settings["running"] == 0 || Clock::now() < next_)
        return false;
    Transaction tx(db_);
    ops_.step();
    db_.script("UPDATE lab SET revision=revision+1");
    tx.commit();
    next_ = Clock::now() + std::chrono::seconds(settings["seconds"].get<int>());
    return true;
}
Reply Api::handle(const string &method, const string &path, const Json &j, const string &token) {
    bool get = method == "GET", post = method == "POST", put = method == "PUT", del = method == "DELETE";
    if (get && path == "session") {
        return Json{{"setup", !code().empty()},
                    {"user", active(token) ? auth_.current(token) : Json(nullptr)}};
    }
    if (post && (path == "login" || path == "setup")) {
        string key;
        Reply r(auth_.login(j, path == "setup", key));
        auth_.logout(token);
        r.cookie = "strata=" + key + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800";
        return r;
    }
    auto user = auth_.current(token);
    const bool admin = user["role"] == "admin";
    int actor = user["id"];
    if (post && path == "logout") {
        auth_.logout(token);
        Reply r(Json{{"ok", true}});
        r.cookie = "strata=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0";
        r.changed = true;
        return r;
    }
    require(!path.empty() && path.size() <= 128 && path.find("//") == string::npos && path.back() != '/',
            404, "Unknown resource");
    auto slash = path.find('/');
    string group = path.substr(0, slash), rest = slash == string::npos ? "" : path.substr(slash + 1);
    auto second = rest.find('/');
    string key = rest.substr(0, second), action = second == string::npos ? "" : rest.substr(second + 1);
    if (group == "users" || group == "audit")
        require(admin, 403, "Administrator access required");
    if (get) {
        if (path == "snapshot") {
            auto state = snapshot();
            state["positions"] = positions();
            return state;
        }
        if (path == "positions")
            return positions();
        if (path == "lab")
            return ops_.lab();
        if (path == "campus")
            return campus_.describe();
        if (path == "audit")
            return db_.rows("SELECT * FROM audit ORDER BY id DESC LIMIT 100");
        if (path == "users")
            return auth_.users();
        if (group == "users" && action.empty())
            return db_.one("SELECT id,name,role,enabled FROM users WHERE id=?", {parseId(key)});
        if (group == "analytics" && action.empty())
            return analytics_.report(key.empty() ? 7 : parseId(key));
        if (group == "export" && action.empty()) {
            Reply r(nullptr);
            r.download = analytics_.csv(key);
            return r;
        }
        if (group == "bins" && action == "history")
            return analytics_.history(parseId(key));
        if (group == "bins" && action.empty())
            return ops_.bins(key.empty() ? 0 : parseId(key));
        if (group == "vehicles" && action.empty())
            return ops_.vehicles(key.empty() ? 0 : parseId(key));
        if (group == "trips" && action.empty())
            return ops_.trips(key.empty() ? 0 : parseId(key));
        throw Error(404, "Unknown resource");
    }
    if (post && path == "routes/preview")
        return ops_.preview(j);
    if (post && group == "bins" && action == "sort") {
        fields(j, {});
        return ops_.bins(parseId(key));
    }
    if (path != "password")
        require(user["role"] != "viewer", 403, "Read-only account");
    if (group == "vehicles" || (group == "bins" && action.empty()))
        require(admin, 403, "Administrator access required");
    Transaction tx(db_);
    Json result;
    int status = 200;
    if (post && path == "password") {
        auth_.changePassword(j, actor);
        result = {{"ok", true}};
    } else if (post && path == "users") {
        result = auth_.create(j);
        status = 201;
    } else if (group == "users" && (put || del) && action.empty())
        result = auth_.update(parseId(key), j, actor, del);
    else if (post && path == "bins") {
        result = ops_.saveBin(0, j);
        status = 201;
    } else if (post && path == "vehicles") {
        result = ops_.saveVehicle(0, j);
        status = 201;
    } else if (put && group == "bins" && action.empty())
        result = ops_.saveBin(parseId(key), j);
    else if (put && group == "vehicles" && action.empty())
        result = ops_.saveVehicle(parseId(key), j);
    else if (del && (group == "bins" || group == "vehicles") && action.empty()) {
        fields(j, {});
        result = ops_.remove(parseId(key), group == "bins");
    } else if (post && group == "bins" && action == "fill")
        result = ops_.fill(parseId(key), j);
    else if (put && path == "lab") {
        result = ops_.configure(j);
        next_ = Clock::now() + std::chrono::seconds(result["seconds"].get<int>());
    } else if (post && path == "lab/step") {
        fields(j, {"hours"});
        int n = integer(j, "hours", 1, 24);
        for (int i = 0; i < n; ++i)
            ops_.step();
        result = ops_.lab();
    } else if (post && path == "trips") {
        result = ops_.dispatch(j, actor);
        status = 201;
    } else if (post && group == "trips" && !action.empty())
        result = ops_.transition(parseId(key), action, j);
    else
        throw Error(404, "Unknown operation");
    db_.script("UPDATE lab SET revision=revision+1");
    if (group == "lab")
        result = ops_.lab();
    string suffix = status == 201 ? " #" + std::to_string(result.at("id").get<int>()) : "";
    db_.rows("INSERT INTO audit(actor,action,hour) SELECT ?,?,hour FROM lab",
             {user["name"], method + " /" + path + suffix});
    tx.commit();
    Reply response(std::move(result), status);
    response.changed = true;
    return response;
}
} // namespace strata
