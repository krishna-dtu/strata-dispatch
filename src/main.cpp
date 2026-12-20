#include "controllers/live.hpp"
#include <crow.h>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#ifdef _WIN32
#include <shellapi.h>
#endif
namespace fs = std::filesystem;
using namespace strata;
using Request = crow::request;
using Response = crow::response;
namespace {
string env(const char *name, const char *fallback = "") {
    const char *value = std::getenv(name);
    return value && *value ? value : fallback;
}
int parsePort(const string &value) {
    if (value.empty() || value.size() > 5 || value.find_first_not_of("0123456789") != string::npos)
        throw std::runtime_error("Invalid port");
    int port = std::stoi(value);
    if (port < 1 || port > 65535)
        throw std::runtime_error("Invalid port");
    return port;
}
bool httpsOrigin(const string &origin) {
    return origin.compare(0, 8, "https://") == 0 && origin.size() > 8 &&
           origin.substr(8).find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789.-:") == string::npos;
}
struct Options {
    int port = parsePort(env("PORT", "8080"));
    string db = env("STRATA_DB_PATH", "data/strata.db"), web = "web";
    string bind = env("STRATA_BIND", "127.0.0.1"), publicOrigin = env("STRATA_PUBLIC_URL");
    std::vector<string> origins;
    bool demo = true, open = false;
    Options(int argc, char **argv) {
        if (!publicOrigin.empty() && !httpsOrigin(publicOrigin))
            throw std::runtime_error("STRATA_PUBLIC_URL must be an HTTPS origin without a trailing slash");
        std::istringstream list(env("STRATA_ALLOWED_ORIGINS"));
        string origin;
        while (std::getline(list, origin, ',')) {
            if (!httpsOrigin(origin))
                throw std::runtime_error("STRATA_ALLOWED_ORIGINS must contain exact HTTPS origins");
            origins.push_back(origin);
        }
        if (!origins.empty() && publicOrigin.empty())
            throw std::runtime_error("STRATA_ALLOWED_ORIGINS requires STRATA_PUBLIC_URL");
        for (int i = 1; i < argc; ++i) {
            string arg = argv[i];
            auto value = [&]() -> string {
                if (++i >= argc)
                    throw std::runtime_error("Missing value for " + arg);
                return argv[i];
            };
            if (arg == "--port")
                port = parsePort(value());
            else if (arg == "--db")
                db = value();
            else if (arg == "--web")
                web = value();
            else if (arg == "--empty")
                demo = false;
            else if (arg == "--open")
                open = true;
            else
                throw std::runtime_error("Options: --port N --db PATH --web PATH --empty --open");
        }
    }
    string sameOrigin(const Request &req) const {
        const auto &host = req.get_header_value("Host");
        if (!publicOrigin.empty())
            return host == publicOrigin.substr(8) ? publicOrigin : "";
        string suffix = port == 80 ? "" : ":" + std::to_string(port);
        if (host == "127.0.0.1" + suffix || host == "localhost" + suffix)
            return "http://" + host;
        return "";
    }
    bool valid(const Request &req, bool cross = false, bool ws = false) const {
        auto same = sameOrigin(req);
        const auto &origin = req.get_header_value("Origin");
        return !same.empty() && (origin == same || (!ws && origin.empty()) ||
                                 (cross && std::find(origins.begin(), origins.end(), origin) != origins.end()));
    }
};
string cookie(const Request &req) {
    std::istringstream jar(req.get_header_value("Cookie"));
    string item;
    while (std::getline(jar, item, ';')) {
        size_t first = item.find_first_not_of(" \t");
        if (first != string::npos && item.compare(first, 7, "strata=") == 0)
            return item.substr(first + 7);
    }
    return {};
}
Response cors(const Request &req, const Options &opt, Response res) {
    res.set_header("Vary", "Origin");
    const auto &origin = req.get_header_value("Origin");
    if (!origin.empty() && opt.valid(req, true))
        res.set_header("Access-Control-Allow-Origin", origin);
    return res;
}
Response secure(Response res, const string &socket = "") {
    res.set_header("Cache-Control", "no-store");
    res.set_header("X-Content-Type-Options", "nosniff");
    res.set_header("Referrer-Policy", "no-referrer");
    res.set_header("X-Frame-Options", "DENY");
    res.set_header("Content-Security-Policy",
                   "default-src 'self'; connect-src 'self'" + socket + "; img-src "
                   "'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src "
                   "'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    return res;
}
Response jsonResponse(int code, const Json &j) {
    Response r(code, j.dump());
    r.set_header("Content-Type", "application/json; charset=utf-8");
    return secure(std::move(r));
}
Json parse(const Request &req) {
    if (req.method == crow::HTTPMethod::Get)
        return Json::object();
    require(req.get_header_value("X-Strata") == "1", 403, "Missing request header");
    require(req.body.size() <= 16384, 413, "Request too large");
    auto type = req.get_header_value("Content-Type");
    require(type.substr(0, type.find(';')) == "application/json", 415, "Send application/json");
    if (req.body.empty())
        return Json::object();
    try {
        auto j = Json::parse(req.body, [](int depth, Json::parse_event_t, Json &) {
            require(depth < 6, 400, "JSON too deeply nested");
            return true;
        });
        require(j.is_object(), 400, "Expected a JSON object");
        return j;
    } catch (const Json::exception &) {
        throw Error(400, "Malformed JSON");
    }
}
class Files {
    std::map<string, std::pair<string, string>> assets_;
    string socket_;

  public:
    explicit Files(const Options &opt) {
        auto port = ":" + std::to_string(opt.port);
        socket_ = opt.publicOrigin.empty() ? " ws://127.0.0.1" + port + " ws://localhost" + port
                                           : " wss://" + opt.publicOrigin.substr(8);
        for (const string &name :
             {"index.html", "app.js", "style.css", "mark.svg", "vendor/leaflet.js", "vendor/leaflet.css",
              "vendor/chart.umd.min.js", "vendor/inter.woff2"}) {
            auto file = fs::u8path(opt.web) / name;
            std::ifstream stream(file, std::ios::binary);
            if (!stream)
                throw std::runtime_error("Cannot open " + file.string() +
                                         ". Run from the project directory.");
            string ext = file.extension().string();
            string type = ext == ".html"    ? "text/html; charset=utf-8"
                          : ext == ".css"   ? "text/css"
                          : ext == ".js"    ? "text/javascript"
                          : ext == ".woff2" ? "font/woff2"
                                            : "image/svg+xml";
            assets_.emplace(name,
                            std::make_pair(type, string(std::istreambuf_iterator<char>(stream), {})));
        }
    }
    Response get(const string &name) const {
        auto entry = assets_.find(name);
        if (entry == assets_.end())
            return secure(Response(404));
        Response res(entry->second.second);
        res.set_header("Content-Type", entry->second.first);
        return secure(std::move(res), socket_);
    }
};
} // namespace
int main(int argc, char **argv) {
    try {
        Options opt(argc, argv);
        Files web(opt);
        auto parent = fs::u8path(opt.db).parent_path();
        if (!parent.empty())
            fs::create_directories(parent);
        Database db(opt.db);
        db.initialize(opt.demo);
        Api api(db);
        std::mutex mutex;
        Live events;
        crow::SimpleApp app;
        auto dashboard = [&](const Request &req) {
            return opt.valid(req) ? web.get("index.html") : secure(Response(403));
        };
        CROW_ROUTE(app, "/")(dashboard);
        for (const string page : {"overview", "map", "bins", "collections", "lab", "analytics",
                                  "admin", "plan", "trip"})
            app.route_dynamic("/" + page)(dashboard);
        for (const string page : {"map", "collections", "trip"})
            app.route_dynamic("/" + page + "/<path>")([&](const Request &req, string) {
                return dashboard(req);
            });
        CROW_ROUTE(app, "/health")([] {
            return jsonResponse(200, {{"status", "ok"}});
        });
        CROW_ROUTE(app, "/assets/<path>")([&](const Request &req, string name) {
            return opt.valid(req) ? web.get(name) : secure(Response(403));
        });
        CROW_ROUTE(app, "/api/<path>")
            .methods(crow::HTTPMethod::Get, crow::HTTPMethod::Post, crow::HTTPMethod::Put,
                     crow::HTTPMethod::Delete, crow::HTTPMethod::Options)([&](const Request &req, string path) {
                auto reply = [&](Response res) { return cors(req, opt, std::move(res)); };
                try {
                    require(opt.valid(req, true), 403, "Untrusted origin");
                    if (req.method == crow::HTTPMethod::Options) {
                        Response r(204);
                        r.set_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
                        r.set_header("Access-Control-Allow-Headers",
                                     "Authorization, Content-Type, X-Strata, X-Strata-Session");
                        r.set_header("Access-Control-Max-Age", "600");
                        return reply(std::move(r));
                    }
                    const auto &authorization = req.get_header_value("Authorization");
                    const auto &origin = req.get_header_value("Origin");
                    bool split = !authorization.empty() || req.get_header_value("X-Strata-Session") == "bearer" ||
                                 (!origin.empty() && origin != opt.sameOrigin(req));
                    string token = split ? "" : cookie(req);
                    if (authorization.compare(0, 7, "Bearer ") == 0)
                        token = authorization.substr(7);
                    auto payload = parse(req);
                    auto result = [&] {
                        std::lock_guard<std::mutex> guard(mutex);
                        auto r = api.handle(crow::method_name(req.method), path, payload, token);
                        if (r.changed) {
                            // A failed notification cannot undo a committed write.
                            try {
                                events.publish(api, true);
                            } catch (const std::exception &error) {
                                std::cerr << "Event error: " << error.what() << std::endl;
                            }
                        }
                        return r;
                    }();
                    if (!result.download.empty()) {
                        Response r(std::move(result.download));
                        r.set_header("Content-Type", "text/csv; charset=utf-8");
                        r.set_header("Content-Disposition",
                                     "attachment; filename=strata-" + path.substr(7) + ".csv");
                        return reply(secure(std::move(r)));
                    }
                    if (split && result.session && !result.session->empty())
                        result.data["token"] = *result.session;
                    auto r = jsonResponse(result.status, result.data);
                    if (!split && result.session)
                        r.set_header("Set-Cookie", "strata=" + *result.session +
                            "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
                            (result.session->empty() ? "0" : "28800") +
                            (opt.publicOrigin.empty() ? "" : "; Secure"));
                    return reply(std::move(r));
                } catch (const Error &e) {
                    return reply(jsonResponse(e.status, {{"error", e.what()}}));
                } catch (const std::exception &e) {
                    std::cerr << "Request error: " << e.what() << '\n';
                    return reply(jsonResponse(500, {{"error", "Internal error"}}));
                }
            });
        CROW_WEBSOCKET_ROUTE(app, "/live")
            .subprotocols({"strata.v2"})
            .onaccept([&](const Request &req, void **ptr) {
                std::lock_guard<std::mutex> guard(mutex);
                const auto &protocols = req.get_header_value("Sec-WebSocket-Protocol");
                const string prefix = "strata.v2, session.";
                bool bearer = protocols.compare(0, prefix.size(), prefix) == 0;
                auto token = bearer ? protocols.substr(prefix.size()) : cookie(req);
                if (!opt.valid(req, bearer, true) || !api.active(token) || events.full())
                    return false;
                auto mode = req.url_params.get("stream");
                *ptr = new Subscription{std::move(token), mode && string(mode) == "2"};
                return true;
            })
            .onopen([&](Socket &conn) {
                std::unique_ptr<Subscription> key(static_cast<Subscription *>(conn.userdata()));
                conn.userdata(nullptr);
                std::lock_guard<std::mutex> guard(mutex);
                try {
                    events.join(conn, std::move(*key), api);
                } catch (const std::exception &) {
                    conn.close("Snapshot unavailable", 1011);
                }
            })
            .onmessage([](Socket &conn, const string &, bool) { conn.close("Read only", 1008); })
            .onclose([](Socket &, const string &, uint16_t) {});
        app.tick(std::chrono::milliseconds(250), [&] {
            try {
                std::lock_guard<std::mutex> guard(mutex);
                events.publish(api, api.tick());
            } catch (const std::exception &e) {
                std::cerr << "Simulation error: " << e.what() << '\n';
            }
        });
        app.bindaddr(opt.bind)
            .port(static_cast<uint16_t>(opt.port))
            .concurrency(4)
            .websocket_max_payload(512)
            .loglevel(crow::LogLevel::Warning);
        string url = opt.publicOrigin.empty() ? "http://127.0.0.1:" + std::to_string(opt.port) : opt.publicOrigin;
        url += "/";
        if (!api.code().empty())
            url += "#setup=" + api.code();
        auto server = app.run_async();
        if (app.wait_for_server_start() != std::cv_status::no_timeout ||
            server.wait_for(std::chrono::milliseconds(1)) == std::future_status::ready) {
            app.stop();
            server.get();
            throw std::runtime_error("Cannot start server. Choose another --port.");
        }
        std::cout << "Strata Dispatch | " << url << std::endl;
#ifdef _WIN32
        if (opt.open)
            ShellExecuteA(nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
#endif
        server.get();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "Startup error: " << e.what() << std::endl;
        return 1;
    }
}
